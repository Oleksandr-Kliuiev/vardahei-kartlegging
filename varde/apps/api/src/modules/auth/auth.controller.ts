// /auth/login, /auth/callback, /auth/logout, /auth/me (task 0.7, ADR-008).
import { Controller, Get, Inject, Logger, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { EntraSettings } from '../../config/auth-config.js';
import { sessionTtlSeconds } from '../../config/auth-config.js';
import { homeCsp, type Notice, renderNotice } from '../../home/home-page.js';
import {
  type AdminRequest,
  AdminSessionGuard,
  draftOwner,
  draftScope,
} from './admin-session.guard.js';
import { ENTRA_SETTINGS, OIDC_CLIENT } from './auth.tokens.js';
import { OIDC_COOKIE, oidcCookie, oidcCookieName } from './cookies.js';
import { type IdClaims, isAdmin, type OidcClient } from './oidc.client.js';
import { ConsumedTransactions, newTransaction, parseTransaction } from './oidc-transaction.js';
import { returnTo } from './return-to.js';
import { SessionService } from './session.service.js';

export const NOT_MEMBER_TEXT = 'Du har ikkje tilgang til Varde';

const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

@Controller('auth')
export class AuthController {
  private readonly logger = new Logger('auth');
  private readonly consumed = new ConsumedTransactions();

  constructor(
    @Inject(ENTRA_SETTINGS) private readonly settings: EntraSettings | null,
    @Inject(OIDC_CLIENT) private readonly oidc: OidcClient | null,
    private readonly sessions: SessionService,
  ) {}

  /** A person is looking at this answer, so it is a page with a way on and never raw JSON (14.12). */
  private notice(
    reply: FastifyReply,
    status: number,
    notice: Pick<Notice, 'title' | 'text'> & Partial<Notice>,
    back?: string,
  ): void {
    void reply
      .status(status)
      .type('text/html; charset=utf-8')
      .header('content-security-policy', homeCsp([]))
      .header('x-content-type-options', 'nosniff')
      .header('x-frame-options', 'DENY')
      .header('referrer-policy', 'no-referrer')
      .send(renderNotice({ href: returnTo(back) ?? '/admin', label: 'Prøv på nytt', ...notice }));
  }

  private notConfigured(reply: FastifyReply): boolean {
    if (this.settings !== null && this.oidc !== null) return false;
    void reply.status(503).send({ statusCode: 503, message: 'auth not configured' });
    return true;
  }

  @Get('login')
  async login(@Req() request: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    if (this.notConfigured(reply) || this.oidc === null) return;
    const t = newTransaction();
    const query = request.query as Record<string, unknown>;
    const back = returnTo(query.return_to);
    if (back !== null) t.back = back;
    let url: URL;
    try {
      url = await this.oidc.loginUrl(t, query.konto === 'vel');
    } catch (error) {
      this.logger.error(`discovery failed: ${(error as Error).message}`);
      const text = 'Varde får ikkje kontakt med Microsoft no. Prøv igjen om litt.';
      return this.notice(reply, 503, { title: 'Innlogginga er ikkje tilgjengeleg', text }, t.back);
    }
    // Sign-ins nobody finished end by themselves after ten minutes; many at once would fill the header.
    const open = Object.keys(request.cookies).filter((name) => name.startsWith(OIDC_COOKIE));
    if (open.length > 5) for (const name of open) void reply.clearCookie(name, { path: '/auth' });
    void reply.setCookie(oidcCookieName(t.state), JSON.stringify(t), oidcCookie());
    void reply.redirect(url.href, 302);
  }

  @Get('callback')
  async callback(@Req() request: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    if (this.notConfigured(reply) || this.oidc === null || this.settings === null) return;
    // A sign-in that is over: its address opened again, or a tab the browser restored.
    const bad = async (): Promise<void> => {
      if ((await this.sessions.resolve(request)) !== null)
        return void reply.redirect('/admin', 302);
      this.notice(reply, 400, {
        title: 'Innlogginga gjekk ut',
        text: 'Denne innlogginga er brukt opp eller for gammal.',
      });
    };
    const { state } = request.query as Record<string, unknown>;
    if (typeof state !== 'string' || !/^[\w-]{16,128}$/.test(state)) return bad();
    const name = oidcCookieName(state);
    const raw = request.cookies[name];
    void reply.clearCookie(name, { path: '/auth' });
    const unsigned = raw === undefined ? null : request.unsignCookie(raw);
    const t = unsigned?.valid && unsigned.value !== null ? parseTransaction(unsigned.value) : null;
    if (t === null || !this.consumed.consume(t)) return bad();
    if (state !== t.state) return bad();

    let claims: IdClaims;
    try {
      claims = await this.oidc.exchange(request.url, t);
    } catch (error) {
      this.logger.warn(`login rejected: ${(error as Error).name}`);
      const text = 'Microsoft stadfesta ikkje innlogginga.';
      return this.notice(reply, 401, { title: 'Innlogginga vart ikkje fullført', text }, t.back);
    }
    if (!isAdmin(claims, this.settings.adminGroupId)) {
      const on = returnTo(t.back);
      const href = `/auth/login?konto=vel${on === null ? '' : `&return_to=${encodeURIComponent(on)}`}`;
      const text = 'Logg inn med ein annan konto, eller kontakt Vardahei IT om du treng tilgang.';
      return this.notice(reply, 403, {
        title: NOT_MEMBER_TEXT,
        text,
        href,
        label: 'Vel ein annan konto',
      });
    }
    await this.sessions.issue(reply, {
      oid: str(claims.oid) ?? str(claims.sub),
      name: str(claims.name),
      via: 'entra',
      expiresAt: new Date(Date.now() + sessionTtlSeconds() * 1000),
    });
    // Checked again: the cookie is signed, but the rule of where one may go lives in one place.
    void reply.redirect(returnTo(t.back) ?? '/', 302);
  }

  @Post('logout')
  async logout(@Req() request: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    await this.sessions.revoke(request, reply);
    const url = this.oidc === null ? null : await this.oidc.logoutUrl().catch(() => null);
    // Without Microsoft's own sign-out page: the start page, which then offers the sign-in. An empty answer left
    // «Du er logga inn» on the screen.
    void reply.redirect(url?.href ?? '/', 302);
  }

  @Get('me')
  @UseGuards(AdminSessionGuard)
  me(@Req() request: AdminRequest): {
    name: string | null;
    via: string;
    expiresAt: string;
    draftOwner: string;
    draftScope: string;
  } {
    const s = request.adminSession;
    if (s === undefined) throw new Error('guard did not attach a session');
    return {
      name: s.name,
      via: s.via,
      expiresAt: s.expiresAt.toISOString(),
      draftOwner: draftOwner(s),
      draftScope: draftScope(s),
    };
  }
}
