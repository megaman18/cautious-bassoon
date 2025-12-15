import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { DataSource, DataSourceOptions } from 'typeorm';
import { OrderEntity } from '@orders/order.entity';
import { OutboxEntity } from '@orders/outbox.entity';
import configuration from './configuration';

export const typeOrmModuleFactory = async (
  configService: ConfigService
): Promise<TypeOrmModuleOptions> => {
  const config = configService.get('db');
  return {
    type: 'postgres',
    host: config.host,
    port: config.port,
    username: config.user,
    password: config.password,
    database: config.name,
    ssl: config.ssl,
    entities: [OrderEntity, OutboxEntity],
    synchronize: false,
    logging: false,
    migrations: [__dirname + '/../migrations/*.{ts,js}']
  };
};

export const dataSourceOptions: DataSourceOptions = (() => {
  const cfg = configuration().db;
  return {
    type: 'postgres',
    host: cfg.host,
    port: cfg.port,
    username: cfg.user,
    password: cfg.password,
    database: cfg.name,
    entities: [OrderEntity, OutboxEntity],
    synchronize: false,
    migrations: [__dirname + '/../migrations/*.{ts,js}']
  };
})();

const dataSource = new DataSource(dataSourceOptions);
export default dataSource;

