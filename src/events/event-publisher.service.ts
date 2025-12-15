import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';

export interface EventEnvelope<T = any> {
  id: string;
  type: string;
  source: string;
  tenantId: string;
  time: string;
  schemaVersion: string;
  traceId?: string;
  data: T;
}

@Injectable()
export class EventPublisher {
  private readonly logger = new Logger(EventPublisher.name);

  async publish<T>(
    type: string,
    tenantId: string,
    data: T,
    traceId?: string
  ): Promise<void> {
    const envelope: EventEnvelope<T> = {
      id: randomUUID(),
      type,
      source: 'orders-service',
      tenantId,
      time: new Date().toISOString(),
      schemaVersion: '1',
      traceId,
      data
    };

    // Stub publisher; in real deployment push to Pulsar.
    this.logger.log(`Publishing event ${type}`, envelope as any);
  }
}

