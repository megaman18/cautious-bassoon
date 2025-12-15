import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { OrderEntity, OrderStatus } from './order.entity';
import { OutboxEntity } from './outbox.entity';
import { ConfirmOrderDto, CreateOrderDto, OrderResponse, PaginatedOrders } from './dto';
import { Inject } from '@nestjs/common';
import { REDIS_CLIENT } from '@config/redis.module';
import { Redis } from 'ioredis';
import { EventPublisher } from '@events/event-publisher.service';
import { ConfigService } from '@nestjs/config';

interface CachedIdempotentResponse {
  bodyHash: string;
  response: OrderResponse;
}

@Injectable()
export class OrdersService {
  private readonly idempotencyTtl: number;

  constructor(
    @InjectRepository(OrderEntity)
    private readonly ordersRepo: Repository<OrderEntity>,
    private readonly dataSource: DataSource,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly events: EventPublisher,
    configService: ConfigService
  ) {
    const redisCfg = configService.get('redis');
    this.idempotencyTtl = redisCfg?.ttlSeconds ?? 3600;
  }

  private stableStringify(input: any): string {
    const sort = (value: any): any => {
      if (Array.isArray(value)) return value.map(sort);
      if (value && typeof value === 'object') {
        return Object.keys(value)
          .sort()
          .reduce((acc, key) => {
            acc[key] = sort(value[key]);
            return acc;
          }, {} as any);
      }
      return value;
    };
    return JSON.stringify(sort(input ?? {}));
  }

  private toResponse(order: OrderEntity): OrderResponse {
    return {
      id: order.id,
      tenantId: order.tenantId,
      status: order.status,
      version: order.version,
      totalCents: order.totalCents,
      createdAt: order.createdAt?.toISOString()
    };
  }

  async createDraft(
    tenantId: string,
    idempotencyKey: string,
    dto: CreateOrderDto,
    traceId?: string
  ): Promise<OrderResponse> {
    const cacheKey = `idempotency:${tenantId}:${idempotencyKey}`;
    const bodyHash = this.stableStringify(dto);
    const cached = await this.redis.get(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached) as CachedIdempotentResponse;
      if (parsed.bodyHash !== bodyHash) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_BODY_MISMATCH',
          message: 'Idempotency-Key reused with different payload',
          details: { idempotencyKey }
        });
      }
      return parsed.response;
    }

    const order = this.ordersRepo.create({
      tenantId,
      status: OrderStatus.DRAFT,
      totalCents: null
    });
    const saved = await this.ordersRepo.save(order);
    const response = this.toResponse(saved);

    await this.redis.set(cacheKey, JSON.stringify({ bodyHash, response }), 'EX', this.idempotencyTtl);

    await this.events.publish(
      'orders.created',
      tenantId,
      { orderId: saved.id, version: saved.version, status: saved.status },
      traceId
    );

    return response;
  }

  async confirmOrder(
    tenantId: string,
    orderId: string,
    expectedVersion: number,
    dto: ConfirmOrderDto,
    traceId?: string
  ): Promise<OrderResponse> {
    const order = await this.ordersRepo.findOne({ where: { id: orderId, tenantId } });
    if (!order) {
      throw new NotFoundException({
        code: 'ORDER_NOT_FOUND',
        message: `Order ${orderId} not found`,
        details: { orderId }
      });
    }

    if (order.version !== expectedVersion) {
      throw new ConflictException({
        code: 'STALE_VERSION',
        message: 'Order version is stale',
        details: { expectedVersion, currentVersion: order.version }
      });
    }

    if (order.status !== OrderStatus.DRAFT) {
      throw new BadRequestException({
        code: 'INVALID_TRANSITION',
        message: 'Order can only be confirmed from draft',
        details: { status: order.status }
      });
    }

    order.totalCents = dto.totalCents;
    order.status = OrderStatus.CONFIRMED;

    const saved = await this.ordersRepo.save(order);

    await this.events.publish(
      'orders.confirmed',
      tenantId,
      { orderId: saved.id, version: saved.version, totalCents: saved.totalCents },
      traceId
    );

    return this.toResponse(saved);
  }

  async closeOrder(
    tenantId: string,
    orderId: string,
    traceId?: string
  ): Promise<OrderResponse> {
    const closed = await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(OrderEntity);
      const order = await repo.findOne({
        where: { id: orderId, tenantId },
        lock: { mode: 'pessimistic_write' }
      });
      if (!order) {
        throw new NotFoundException({
          code: 'ORDER_NOT_FOUND',
          message: `Order ${orderId} not found`,
          details: { orderId }
        });
      }
      if (order.status !== OrderStatus.CONFIRMED) {
        throw new BadRequestException({
          code: 'INVALID_TRANSITION',
          message: 'Order must be confirmed before closing',
          details: { status: order.status }
        });
      }

      const closedAt = new Date();
      order.status = OrderStatus.CLOSED;

      const saved = await repo.save(order);

      const outbox = manager.getRepository(OutboxEntity).create({
        eventType: 'orders.closed',
        orderId: saved.id,
        tenantId,
        payload: {
          orderId: saved.id,
          tenantId,
          totalCents: saved.totalCents,
          closedAt: closedAt.toISOString()
        },
        publishedAt: null
      });
      await manager.getRepository(OutboxEntity).save(outbox);

      return saved;
    });

    await this.events.publish(
      'orders.closed',
      tenantId,
      { orderId: closed.id, version: closed.version, totalCents: closed.totalCents },
      traceId
    );

    return this.toResponse(closed);
  }

  async listOrders(
    tenantId: string,
    limit?: number,
    cursor?: string
  ): Promise<PaginatedOrders> {
    const safeLimit = Math.min(Math.max(limit || 20, 1), 100);

    let createdCursor: string | undefined;
    let idCursor: string | undefined;

    if (cursor) {
      try {
        const decoded = JSON.parse(Buffer.from(cursor, 'base64').toString('utf8'));
        createdCursor = decoded.createdAt;
        idCursor = decoded.id;
      } catch {
        throw new BadRequestException({
          code: 'INVALID_CURSOR',
          message: 'Cursor is malformed'
        });
      }
    }

    const qb = this.ordersRepo
      .createQueryBuilder('o')
      .where('o.tenant_id = :tenantId', { tenantId })
      .orderBy('o.created_at', 'DESC')
      .addOrderBy('o.id', 'DESC')
      .limit(safeLimit);

    if (createdCursor && idCursor) {
      qb.andWhere('(o.created_at, o.id) < (:createdAt, :id)', {
        createdAt: createdCursor,
        id: idCursor
      });
    }

    const items = await qb.getMany();
    const nextCursor =
      items.length === safeLimit
        ? Buffer.from(
            JSON.stringify({
              createdAt: items[items.length - 1].createdAt,
              id: items[items.length - 1].id
            }),
            'utf8'
          ).toString('base64')
        : null;

    return {
      items: items.map((i) => this.toResponse(i)),
      nextCursor
    };
  }
}

