// Guard of every admin route (0.7; used from 0.15 on): a valid server-side session of this
// listener, otherwise 401.
import { createHash } from 'node:crypto';
import {
  ForbiddenException,
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { SessionService } from './session.service.js';
import type { StoredSession } from './session.store.js';

export type AdminRequest = FastifyRequest & { adminSession?: StoredSession };
export const draftScope = (session: StoredSession) =>
  createHash('sha256').update('form-draft:' + session.sid).digest('hex').slice(0, 32);

@Injectable()
export class AdminSessionGuard implements CanActivate {
  constructor(private readonly sessions: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AdminRequest>();
    const session = await this.sessions.resolve(request);
    if (session === null) throw new UnauthorizedException();
    // Session cookies are shared across tabs. Never apply a stale tab's work to a new login.
    const expected = request.headers['x-varde-scope'];
    if (expected !== undefined && expected !== draftScope(session))
      throw new ForbiddenException('Innlogginga er endra. Opne sida på nytt.');
    request.adminSession = session;
    return true;
  }
}
