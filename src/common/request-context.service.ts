import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';

export interface RequestContextState {
  correlationId: string;
  tenantId?: string;
}

@Injectable()
export class RequestContextService {
  private readonly storage = new AsyncLocalStorage<RequestContextState>();

  run<T>(state: RequestContextState, callback: () => T): T {
    return this.storage.run(state, callback);
  }

  get<T extends keyof RequestContextState>(key: T): RequestContextState[T] | undefined {
    const store = this.storage.getStore();
    return store ? store[key] : undefined;
  }
}

