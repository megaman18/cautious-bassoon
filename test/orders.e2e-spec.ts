import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { GenericContainer, StartedTestContainer } from 'testcontainers';
import { DataSource } from 'typeorm';
import { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../src/config/redis.module';
import { OrderEntity } from '../src/modules/orders/order.entity';
import { OutboxEntity } from '../src/modules/orders/outbox.entity';

describe('Orders API (e2e)', () => {
  let app: INestApplication;
  let moduleRef: TestingModule;
  let pg: StartedPostgreSqlContainer;
  let redis: StartedTestContainer;
  let dataSource: DataSource;
  let redisClient: Redis;

  beforeAll(async () => {
    pg = await new PostgreSqlContainer('postgres:15')
      .withDatabase('orders')
      .withUsername('postgres')
      .withPassword('postgres')
      .start();

    redis = await new GenericContainer('redis:7').withExposedPorts(6379).start();

    process.env.DB_HOST = pg.getHost();
    process.env.DB_PORT = pg.getMappedPort(5432).toString();
    process.env.DB_USER = pg.getUsername();
    process.env.DB_PASSWORD = pg.getPassword();
    process.env.DB_NAME = pg.getDatabase();
    process.env.REDIS_HOST = redis.getHost();
    process.env.REDIS_PORT = redis.getMappedPort(6379).toString();

    moduleRef = await Test.createTestingModule({
      imports: [AppModule]
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();

    dataSource = app.get(DataSource);
    await dataSource.runMigrations();
    redisClient = app.get(REDIS_CLIENT);
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
    await redis?.stop();
  });

  const tenantHeader = { 'x-tenant-id': 'tenant-A' };

  it('replays idempotent create with same body', async () => {
    const key = 'idem-1';
    const body = { clientToken: 'abc' };
    const first = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Idempotency-Key', key)
      .set(tenantHeader)
      .send(body)
      .expect(200);

    const second = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Idempotency-Key', key)
      .set(tenantHeader)
      .send(body)
      .expect(200);

    expect(second.body.id).toEqual(first.body.id);
  });

  it('rejects idempotency reuse with different body', async () => {
    const key = 'idem-2';
    await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Idempotency-Key', key)
      .set(tenantHeader)
      .send({ clientToken: 'foo' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Idempotency-Key', key)
      .set(tenantHeader)
      .send({ clientToken: 'bar' })
      .expect(409);
  });

  it('confirms with optimistic locking and rejects stale version', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Idempotency-Key', 'idem-3')
      .set(tenantHeader)
      .send({})
      .expect(200);

    const orderId = createRes.body.id;

    const confirm = await request(app.getHttpServer())
      .patch(`/api/v1/orders/${orderId}/confirm`)
      .set(tenantHeader)
      .set('If-Match', '"1"')
      .send({ totalCents: 1234 })
      .expect(200);

    expect(confirm.body.status).toBe('confirmed');
    expect(confirm.body.version).toBe(2);

    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${orderId}/confirm`)
      .set(tenantHeader)
      .set('If-Match', '"1"')
      .send({ totalCents: 1500 })
      .expect(409);
  });

  it('closes and writes outbox row transactionally', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set('Idempotency-Key', 'idem-4')
      .set(tenantHeader)
      .send({})
      .expect(200);
    const orderId = createRes.body.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/orders/${orderId}/confirm`)
      .set(tenantHeader)
      .set('If-Match', '"1"')
      .send({ totalCents: 5000 })
      .expect(200);

    const closeRes = await request(app.getHttpServer())
      .post(`/api/v1/orders/${orderId}/close`)
      .set(tenantHeader)
      .expect(200);

    expect(closeRes.body.status).toBe('closed');
    expect(closeRes.body.version).toBeGreaterThan(1);

    const outboxRepo = dataSource.getRepository(OutboxEntity);
    const outboxes = await outboxRepo.find({ where: { orderId } });
    expect(outboxes).toHaveLength(1);
  });

  it('supports keyset pagination without duplicates', async () => {
    const repo = dataSource.getRepository(OrderEntity);
    await repo.clear();
    await (redisClient as any).flushall();

    const ordersToCreate = 15;
    for (let i = 0; i < ordersToCreate; i++) {
      await request(app.getHttpServer())
        .post('/api/v1/orders')
        .set('Idempotency-Key', `page-${i}`)
        .set(tenantHeader)
        .send({})
        .expect(200);
    }

    const firstPage = await request(app.getHttpServer())
      .get('/api/v1/orders?limit=10')
      .set(tenantHeader)
      .expect(200);
    expect(firstPage.body.items).toHaveLength(10);
    expect(firstPage.body.nextCursor).toBeDefined();

    const secondPage = await request(app.getHttpServer())
      .get(`/api/v1/orders?limit=10&cursor=${encodeURIComponent(firstPage.body.nextCursor)}`)
      .set(tenantHeader)
      .expect(200);

    expect(secondPage.body.items).toHaveLength(5);

    const ids = new Set([
      ...firstPage.body.items.map((i: any) => i.id),
      ...secondPage.body.items.map((i: any) => i.id)
    ]);
    expect(ids.size).toBe(15);
  });
});

