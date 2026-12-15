// Guard of every admin route (0.7; used from 0.15 on): a valid server-side session of this
// listener, otherwise 401.
import { createHash, createHmac, randomBytes } from 'node:crypto';
import {
  ForbiddenException,
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { sessionSecret } from '../../config/auth-config.js';
import { SessionService } from './session.service.js';
import type { StoredSession } from './session.store.js';

export type AdminRequest = FastifyRequest & { adminSession?: StoredSession };
const fallbackKey = randomBytes(32);
/**
 * A label of the person, the same in every session of theirs (14.12): a tab left open goes on after a new sign-in and
 * finds its unsent text again, while what one person typed is never sent or shown under the sign-in of another. It
 * gives no access. The emergency sign-in has no person, so its label is of the session.
 */
export const draftOwner = (session: StoredSession) =>
  createHmac('sha256', sessionSecret() ?? fallbackKey)
    .update(
      session.via === 'entra' && session.oid ? `person:${session.oid}` : `session:${session.sid}`,
    )
    .digest('hex')
    .slice(0, 32);
/**
 * A label of this one session. Pages from before 14.12 know only this one, and they stay open over a release: given
 * another value, such a page takes it for a new sign-in and deletes what is written in it.
 */
export const draftScope = (session: StoredSession) =>
  createHash('sha256').update(`form-draft:${session.sid}`).digest('hex').slice(0, 32);

@Injectable()
export class AdminSessionGuard implements CanActivate {
  constructor(private readonly sessions: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AdminRequest>();
    // What a tab asks for by itself is no use of Varde: a page nobody has touched for a while (`api.ts` of the
    // admin says so), and the event stream, which connects again at least once an hour. Otherwise an open tab
    // keeps its session alive all day.
    const unattended =
      request.headers['x-varde-away'] !== undefined ||
      request.headers.accept === 'text/event-stream';
    const session = await this.sessions.resolve(request, !unattended);
    if (session === null) throw new UnauthorizedException();
    // Session cookies are shared across tabs. Never apply one person's work to the sign-in of another.
    const expected = request.headers['x-varde-scope'];
    if (
      expected !== undefined &&
      expected !== draftOwner(session) &&
      expected !== draftScope(session)
    )
      throw new ForbiddenException({
        statusCode: 403,
        message: 'Innlogginga er endra. Opne sida på nytt.',
        reason: 'scope',
      });
    request.adminSession = session;
    return true;
  }
}
