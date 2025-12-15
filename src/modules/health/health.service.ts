import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { REDIS_CLIENT } from '@config/redis.module';
import { Inject } from '@nestjs/common';
import { Redis } from 'ioredis';

@Injectable()
export class HealthService {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(REDIS_CLIENT) private readonly redis: Redis
  ) {}

  async readiness() {
    const checks: Record<string, 'up' | 'down'> = {
      database: 'down',
      redis: 'down'
    };

    try {
      await this.dataSource.query('SELECT 1');
      checks.database = 'up';
    } catch {
      // ignore
    }

    try {
      await this.redis.ping();
      checks.redis = 'up';
    } catch {
      // ignore
    }

    const allUp = Object.values(checks).every((v) => v === 'up');
    return {
      status: allUp ? 'ready' : 'not_ready',
      checks
    };
  }
}

