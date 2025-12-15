import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis, { Redis as RedisClient } from 'ioredis';

export const REDIS_CLIENT = 'REDIS_CLIENT';

@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): RedisClient => {
        const config = configService.get('redis');
        return new Redis({
          host: config.host,
          port: config.port
        });
      }
    }
  ],
  exports: [REDIS_CLIENT]
})
export class RedisModule {}

