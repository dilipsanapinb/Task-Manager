import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // Local-first, LAN-trusted deployment (no public internet exposure) — any
  // origin is allowed so the app works from other devices on the same wifi
  // network (e.g. http://192.168.1.78:5173), not just localhost. Reflecting
  // the request's actual Origin (rather than "*") is required for
  // credentials: true to work at all.
  app.enableCors({
    origin: true,
    credentials: true,
  });

  app.setGlobalPrefix('api');

  const port = config.get<number>('PORT', 4000);
  await app.listen(port, '0.0.0.0');
  // eslint-disable-next-line no-console
  console.log(`TeamPulse API listening on http://0.0.0.0:${port}/api`);
}
bootstrap();
