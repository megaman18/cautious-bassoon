import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { CorrelationIdInterceptor } from './common/interceptors/correlation-id.interceptor';
import { RequestContextService } from './common/request-context.service';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  app.setGlobalPrefix('api/v1', {
    exclude: ['health/liveness', 'health/readiness']
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidUnknownValues: true,
      transform: true
    })
  );
  app.useGlobalFilters(new HttpExceptionFilter());

  const contextService = app.get(RequestContextService);
  app.useGlobalInterceptors(new CorrelationIdInterceptor(contextService));

  const config = new DocumentBuilder()
    .setTitle('Orders Service')
    .setDescription('Orders API with idempotency and optimistic locking')
    .setVersion('1.0')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document);

  const port = process.env.PORT || 3000;
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`Orders service listening on port ${port}`);
}

bootstrap();

