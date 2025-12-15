import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Body,
  UseGuards,
  HttpCode
} from '@nestjs/common';
import { OrdersService } from './orders.service';
import { ConfirmOrderDto, CreateOrderDto } from './dto';
import { TenantId } from '@tenant/tenant.decorator';
import { TenantGuard } from '@tenant/tenant.guard';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { ParseUUIDPipe } from '@nestjs/common';

@ApiTags('orders')
@UseGuards(TenantGuard)
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @HttpCode(200)
  async create(
    @TenantId() tenantId: string,
    @Headers('idempotency-key') idempotencyKey: string,
    @Headers('x-request-id') requestId: string,
    @Body() dto: CreateOrderDto
  ) {
    if (!idempotencyKey) {
      throw new BadRequestException({
        code: 'IDEMPOTENCY_KEY_REQUIRED',
        message: 'Idempotency-Key header is required'
      });
    }

    return this.ordersService.createDraft(tenantId, idempotencyKey, dto, requestId);
  }

  @Patch(':id/confirm')
  @ApiHeader({ name: 'If-Match', required: true })
  async confirm(
    @TenantId() tenantId: string,
    @Param('id', new ParseUUIDPipe()) orderId: string,
    @Headers('if-match') ifMatch: string,
    @Headers('x-request-id') requestId: string,
    @Body() dto: ConfirmOrderDto
  ) {
    if (!ifMatch) {
      throw new BadRequestException({
        code: 'IF_MATCH_REQUIRED',
        message: 'If-Match header is required'
      });
    }

    const expectedVersion = parseInt(ifMatch.replace(/"/g, ''), 10);
    if (Number.isNaN(expectedVersion)) {
      throw new BadRequestException({
        code: 'INVALID_VERSION',
        message: 'If-Match must be a number'
      });
    }

    return this.ordersService.confirmOrder(
      tenantId,
      orderId,
      expectedVersion,
      dto,
      requestId
    );
  }

  @Post(':id/close')
  async close(
    @TenantId() tenantId: string,
    @Param('id', new ParseUUIDPipe()) orderId: string,
    @Headers('x-request-id') requestId: string
  ) {
    return this.ordersService.closeOrder(tenantId, orderId, requestId);
  }

  @Get()
  async list(
    @TenantId() tenantId: string,
    @Query('limit') limit?: number,
    @Query('cursor') cursor?: string
  ) {
    return this.ordersService.listOrders(
      tenantId,
      limit ? Number(limit) : undefined,
      cursor
    );
  }
}

