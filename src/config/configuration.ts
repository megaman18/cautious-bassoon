export default () => ({
  app: {
    port: parseInt(process.env.PORT || '3000', 10),
    apiPrefix: process.env.API_PREFIX || 'api/v1'
  },
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    name: process.env.DB_NAME || 'orders',
    ssl: process.env.DB_SSL === 'true'
  },
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    ttlSeconds: parseInt(process.env.IDEMPOTENCY_TTL || '3600', 10)
  },
  events: {
    pulsarServiceUrl: process.env.PULSAR_URL || '',
    enabled: process.env.PUBLISH_EVENTS !== 'false'
  }
});

