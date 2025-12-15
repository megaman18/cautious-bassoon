# Orders Service (NestJS)

Small Orders API demonstrating idempotent creates, optimistic locking, keyset pagination, and a transactional outbox.

## Stack
- NestJS 10, TypeORM, PostgreSQL, Redis (idempotency cache), pnpm
- Jest + Supertest + Testcontainers for integration tests
- Swagger at `/api`

## Running locally
1) Start infra:
```bash
docker-compose up -d
```

2) Install deps:
```bash
pnpm install
```

3) Run migrations:
```bash
pnpm migration:run
```

4) Start the API:
```bash
pnpm start:dev
# or pnpm build && pnpm start
```

Service listens on `PORT` (default 3000) with base path `/api/v1`.

### Environment variables
- `DB_HOST` (default `localhost`)
- `DB_PORT` (default `5432`)
- `DB_USER` (default `postgres`)
- `DB_PASSWORD` (default `postgres`)
- `DB_NAME` (default `orders`)
- `REDIS_HOST` (default `localhost`)
- `REDIS_PORT` (default `6379`)
- `IDEMPOTENCY_TTL` seconds for idempotency cache (default `3600`)
- `API_PREFIX` (default `api/v1`)

### Tenancy & auth
For the exercise we use the `X-Tenant-Id` header to scope all requests. The guard rejects calls without it.

### Idempotency
`Idempotency-Key` header is required for `POST /api/v1/orders`. Responses are cached in Redis for 1 hour keyed by `(tenant, key, payload-hash)`. Reuse with the same payload replays the original response; a different payload returns `409`.

### Optimistic locking
`PATCH /api/v1/orders/:id/confirm` requires `If-Match: "<version>"`. A stale version returns `409`.

### Close + transactional outbox
`POST /api/v1/orders/:id/close` runs in a single DB transaction: updates order status/version and inserts one outbox row with `event_type="orders.closed"`. Event publishing is stubbed via `EventPublisher` (replace with Pulsar client as needed).

### Pagination
`GET /api/v1/orders?limit=10&cursor=...` uses keyset pagination ordered by `created_at DESC, id DESC`. The cursor encodes the last row `(created_at, id)` in base64 JSON.

### Tests
Integration tests use Testcontainers (Docker required):
```bash
pnpm test
```

### cURL quickstart
```bash
TENANT=acme
KEY=$(uuidgen)
curl -X POST http://localhost:3000/api/v1/orders \
  -H "X-Tenant-Id: $TENANT" \
  -H "Idempotency-Key: $KEY"

ORDER_ID=<from response>
curl -X PATCH http://localhost:3000/api/v1/orders/$ORDER_ID/confirm \
  -H "X-Tenant-Id: $TENANT" \
  -H 'If-Match: "1"' \
  -H 'Content-Type: application/json' \
  -d '{"totalCents": 1234}'

curl -X POST http://localhost:3000/api/v1/orders/$ORDER_ID/close \
  -H "X-Tenant-Id: $TENANT"
```

