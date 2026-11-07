import { Logger, RequestMethod, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { IoAdapter } from '@nestjs/platform-socket.io';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { enablePostgresQuestionMarkAdapter } from './common/database/pg-placeholder-adapter';
import { AllExceptionsFilter } from './common/filters';
import { I18nService, buildValidationPipeOptions } from './common/i18n';
import { Reflector } from '@nestjs/core';
import {
  EtagInterceptor,
  LoggingInterceptor,
  ResponseInterceptor,
  TelemetryContextInterceptor,
} from './common/interceptors';
import { setupSwagger } from './config/swagger.config';
import { bootstrapSecrets } from './config/bootstrap-secrets';

const logger = new Logger('Bootstrap');

/** Relay/SDK có thể gửi sự kiện trễ sau disconnect — SignClient ném lỗi này ngoài promise của app. */
function isBenignWalletConnectRelayRejection(reason: unknown): boolean {
  const msg = reason instanceof Error ? reason.message : String(reason);
  const m = msg.toLowerCase();
  return (
    (m.includes('no matching key') && m.includes('session topic')) ||
    m.includes("session topic doesn't exist")
  );
}

function setupProcessErrorHandlers(): void {
  process.on('unhandledRejection', (reason: unknown, _promise: Promise<unknown>) => {
    if (isBenignWalletConnectRelayRejection(reason)) {
      logger.warn(
        'Unhandled Rejection (WalletConnect relay/SDK — process continues; see docs/WALLETCONNECT.md)',
        reason instanceof Error ? reason.message : String(reason),
      );
      return;
    }
    logger.error('Unhandled Rejection', reason instanceof Error ? reason.stack : String(reason));
    process.exit(1);
  });

  process.on('uncaughtException', (err: Error) => {
    logger.error('Uncaught Exception', err.stack ?? err.message);
    process.exit(1);
  });
}

async function bootstrap() {
  setupProcessErrorHandlers();
  enablePostgresQuestionMarkAdapter();

  // Populate process.env from GCP Secret Manager BEFORE NestFactory.create so
  // ConfigModule.forRoot({ validate }) sees the resolved values.
  await bootstrapSecrets();

  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Enable WebSocket with Socket.io
  app.useWebSocketAdapter(new IoAdapter(app));

  // Trust the loopback proxy (cloudflared daemon runs on localhost). Required
  // so rate-limit + audit logs see the real client IP from CF-Connecting-IP
  // when deploying behind Cloudflare Tunnel.
  // `set('trust proxy', ...)` is an Express setting — cast to NestExpressApplication.
  (app as unknown as NestExpressApplication).set('trust proxy', 'loopback');

  // Set global prefix for all routes (exclude PayOS redirect pages)
  app.setGlobalPrefix('api/v1', {
    exclude: [
      { path: 'success', method: RequestMethod.GET },
      { path: 'cancel', method: RequestMethod.GET },
    ],
  });

  // Security: helmet adds standard HTTP security headers (X-Frame-Options,
  // X-Content-Type-Options, Strict-Transport-Security, etc.). CSP disabled
  // because Swagger UI + Socket.IO need inline scripts/styles.
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      // Allow Cloudflare Access + Cloudflare Tunnel to set headers via proxies
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );

  // Trust the loopback proxy (cloudflared daemon runs on localhost). Required
  // so rate-limit + audit logs see the real client IP from CF-Connecting-IP
  // when deploying behind Cloudflare Tunnel.
  app.set('trust proxy', 'loopback');

  // Enable CORS — restrict origin via CORS_ORIGIN env (comma-separated).
  // KHONG dung `*` khi deploy production-like — set domain that qua Cloudflare.
  const rawOrigins = process.env.CORS_ORIGIN || 'http://localhost:3000';
  const allowedOrigins = rawOrigins
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.enableCors({
    origin: allowedOrigins,
    credentials: process.env.CORS_CREDENTIALS !== 'false',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Accept',
      'X-Requested-With',
      'X-Request-Id',
      'Idempotency-Key',
    ],
    exposedHeaders: ['X-Request-Id', 'X-RateLimit-Remaining'],
    maxAge: 86400,
  });

  // Resolve i18n service and validate the catalog at boot so missing
  // translations fail fast instead of rendering English-only at runtime.
  const i18nService = app.get(I18nService);
  i18nService.validateCatalog();
  // Attach `req.locale` based on `?lang=` / `Accept-Language` before any
  // controller runs. The exception filter + ValidationPipe use it.
  app.use(i18nService.localeMiddleware());

  // Global Pipes — exceptionFactory translates class-validator constraints
  // through I18nService using the locale resolved by `localeMiddleware()`.
  app.useGlobalPipes(new ValidationPipe(buildValidationPipeOptions(i18nService)));

  // Global Filters
  app.useGlobalFilters(new AllExceptionsFilter(i18nService));

  // Global Interceptors
  const reflector = app.get(Reflector);
  app.useGlobalInterceptors(
    new TelemetryContextInterceptor(),
    new LoggingInterceptor(),
    new EtagInterceptor(reflector),
    new ResponseInterceptor(),
  );

  // Setup Swagger Documentation — disabled in production-like runtimes.
  if (!['production', 'staging'].includes(process.env.NODE_ENV ?? '')) {
    setupSwagger(app);
    logger.log('📚 Swagger documentation available at http://localhost:3000/api/docs');
  }

  const port = process.env.PORT || 3000;
  const host = process.env.HOST || '0.0.0.0';
  await app.listen(port, host);
  const base = `http://127.0.0.1:${port}`;
  logger.log(`🚀 Server running on ${base} (API: ${base}/api/v1, health: ${base}/api/v1/health)`);
}

bootstrap();
