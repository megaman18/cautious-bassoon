import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { RequestContextService } from '../request-context.service';

@Injectable()
export class CorrelationIdInterceptor implements NestInterceptor {
  constructor(private readonly context: RequestContextService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const ctx = context.switchToHttp();
    const req = ctx.getRequest();
    const res = ctx.getResponse();

    const incoming = (req.headers['x-request-id'] as string) || randomUUID();
    const tenantId = (req as any).tenantId;
    req.headers['x-request-id'] = incoming;

    res.setHeader('X-Request-ID', incoming);

    return this.context.run(
      { correlationId: incoming, tenantId },
      () => next.handle().pipe(tap(() => res.setHeader('X-Request-ID', incoming)))
    );
  }
}

