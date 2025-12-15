import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import configuration from './config/configuration';
import { TypeOrmModule } from '@nestjs/typeorm';
import { typeOrmModuleFactory } from './config/database.config';
import { OrdersModule } from './modules/orders/orders.module';
import { RedisModule } from './config/redis.module';
import { EventsModule } from './events/events.module';
import { TenantModule } from './tenant/tenant.module';
import { HealthModule } from './modules/health/health.module';
import { RequestContextService } from './common/request-context.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration]
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: typeOrmModuleFactory
    }),
    RedisModule,
    EventsModule,
    TenantModule,
    OrdersModule,
    HealthModule
  ],
  providers: [RequestContextService]
})
export class AppModule {}

