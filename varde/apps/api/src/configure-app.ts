import { randomBytes } from 'node:crypto';
import fastifyCookie from '@fastify/cookie';
import { UnsupportedMediaTypeException } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { registerAdminStatic } from './admin/static.js';
import { registerRunnerStatic } from './runner/static.js';
import { sessionSecret } from './config/auth-config.js';
import { QuerySafeExceptionFilter } from './logging/query-safe-exception.filter.js';
import { registerRequestLog } from './logging/request-log.js';
import { registerOriginGuard } from './modules/auth/origin-guard.js';

/**
 * Every listener: request log without query (0.6), query-safe exception filter, signed cookies
 * (0.7; without SESSION_SECRET a random per-process key — auth is then not configured anyway).
 */
/** One random key per process when SESSION_SECRET is unset (both listeners must agree). */
const fallbackSecret = randomBytes(32).toString('hex');

export async function configureApp<T extends NestFastifyApplication>(app: T): Promise<T> {
  registerRequestLog(app.getHttpAdapter().getInstance());
  const http = app.getHttpAdapter().getInstance();
  registerOriginGuard(http);
  // Stream the two upload routes only. The guard runs before any file is
  // buffered, and ordinary JSON endpoints keep Fastify's usual body limit.
  http.addContentTypeParser('application/vnd.varde.document', (req, stream, done) => {
    const upload = /^\/api\/admin\/clients\/[\da-f-]+\/(?:documents|report\/images)$/i;
    if (req.method !== 'POST' || !upload.test(req.url))
      return done(new UnsupportedMediaTypeException('Ugyldig filtype.'));
    done(null, stream);
  });
  app.useGlobalFilters(new QuerySafeExceptionFilter());
  await app.register(fastifyCookie, {
    secret: sessionSecret() ?? fallbackSecret,
  });
  await registerRunnerStatic(app);
  await registerAdminStatic(app);
  return app;
}
