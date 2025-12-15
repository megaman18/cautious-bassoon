import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException
} from '@nestjs/common';

@Injectable()
export class TenantGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const tenantId =
      (request.headers['x-tenant-id'] as string) ||
      (request.user && request.user.tenantId);

    if (!tenantId) {
      throw new UnauthorizedException({
        code: 'TENANT_REQUIRED',
        message: 'Tenant identifier is required'
      });
    }
    request.tenantId = tenantId;
    return true;
  }
}

