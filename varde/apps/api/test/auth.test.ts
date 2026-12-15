// Task 0.7: Entra OIDC against the mock issuer (signed client assertion), server-side sessions.
import { createHash, randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NOT_MEMBER_TEXT } from '../src/modules/auth/auth.controller.js';
import {
  cookieHeader,
  rawSetCookie,
  setCookie,
  startApp,
  type TestApp,
} from './support/auth-app.js';
import { clientCertificate, MockOidc, type Scenario } from './support/mock-oidc.js';

const GROUP = '00000000-0000-4000-8000-00000000a0a0';
const cert = clientCertificate();
const mock = new MockOidc(cert.certFile);
const saved = { ...process.env };
const SECRET = randomBytes(32).toString('hex');
let t: TestApp;

function entraEnv(): Record<string, string> {
  return {
    ENTRA_TENANT_ID: mock.tenant,
    ENTRA_CLIENT_ID: mock.clientId,
    ENTRA_CLIENT_KEY_FILE: cert.keyFile,
    ENTRA_CLIENT_CERT_FILE: cert.certFile,
    VARDE_ADMIN_GROUP_ID: GROUP,
    SESSION_SECRET: SECRET,
    SESSION_TTL_SECONDS: '28800',
    PUBLIC_URL: 'https://varde.test',
    VARDE_OIDC_ISSUER: mock.issuer,
  };
}

beforeAll(async () => {
  await mock.start();
  t = await startApp(entraEnv());
});

afterAll(async () => {
  await t.app.close();
  await mock.stop();
  process.env = { ...saved };
  rmSync(cert.dir, { recursive: true, force: true });
});

afterEach(() => {
  vi.useRealTimers();
});

/** /auth/login → mock /authorize → callback path; returns what the callback needs. */
async function startLogin(
  scenario: Scenario,
  url = '/auth/login',
): Promise<{ oidc: Record<string, string>; callback: string }> {
  mock.scenario = scenario;
  const login = await t.get(url);
  expect(login.statusCode).toBe(302);
  const name = /varde_oidc_[\w-]+/.exec(String(login.headers['set-cookie']))![0];
  const oidc = { [name]: setCookie(login, name) ?? '' };
  const auth = await fetch(String(login.headers.location), { redirect: 'manual' });
  const back = new URL(auth.headers.get('location') ?? '');
  return { oidc, callback: `${back.pathname}${back.search}` };
}

async function login(scenario: Scenario, url?: string) {
  const { oidc, callback } = await startLogin(scenario, url);
  return t.get(callback, oidc);
}

async function memberSession(): Promise<string> {
  const res = await login({ groups: [GROUP] });
  expect(res.statusCode).toBe(302);
  return setCookie(res, '__Host-varde_session') ?? '';
}

describe('back to where you were after signing in (concept of Samtalar)', () => {
  const via = (to: string) => `/auth/login?return_to=${encodeURIComponent(to)}`;
  it('a page of the admin: straight back to it, question and all', async () => {
    const page = '/admin/samtalar/8c41e2d0-1111-4222-8333-123456789abc?q=N26';
    const res = await login({ groups: [GROUP] }, via(page));
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe(page);
    expect(setCookie(res, '__Host-varde_session')).toBeTruthy();
  });
  it.each([
    '//evil.example/admin',
    'https://evil.example/',
    '/admin/../r',
    '/admin/\\evil.example',
  ])('anything else counts for nothing: %s goes to the front page', async (to) => {
    const res = await login({ groups: [GROUP] }, via(to));
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/');
  });
  it('even a signed login cookie cannot send anyone elsewhere: checked again at the callback', async () => {
    const { oidc, callback } = await startLogin({ groups: [GROUP] }, via('/admin/rounds'));
    const fastify = t.app.getHttpAdapter().getInstance();
    const [name, value] = Object.entries(oidc)[0]!;
    const inner = JSON.parse(fastify.unsignCookie(value).value!) as Record<string, unknown>;
    expect(inner.back).toBe('/admin/rounds');
    const evil = fastify.signCookie(JSON.stringify({ ...inner, back: 'https://evil.example/' }));
    const res = await t.get(callback, { [name]: evil });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/');
  });
  it('a list of pages is not a page; someone who is no member gets no way in', async () => {
    const twice = '/auth/login?return_to=/admin&return_to=/admin/rounds';
    expect((await login({ groups: [GROUP] }, twice)).headers.location).toBe('/');
    const refused = await login({ groups: [] }, via('/admin/rounds'));
    expect(refused.statusCode).toBe(403);
    expect(refused.headers.location).toBeUndefined();
  });
});

describe('Entra login (0.7)', () => {
  it('member → 302 to /, session cookie HttpOnly; Secure; SameSite=Lax; signed assertion with x5t#S256', async () => {
    const before = mock.assertions.length;
    const res = await login({ groups: ['other', GROUP] });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe('/');
    const cookie = rawSetCookie(res, '__Host-varde_session');
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Path=\//);
    const a = mock.assertions.at(-1);
    expect(mock.assertions.length).toBe(before + 1);
    expect(a?.header.alg).toBe('RS256');
    expect(typeof a?.header['x5t#S256']).toBe('string');
    expect(a?.payload.aud).toBe(mock.tokenEndpoint);
    const me = await t.get('/auth/me', {
      '__Host-varde_session': setCookie(res, '__Host-varde_session') ?? '',
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ name: 'Test Admin', via: 'entra' });
    const { draftOwner, draftScope } = me.json<{ draftOwner: string; draftScope: string }>();
    expect(draftOwner).toMatch(/^[a-f0-9]{32}$/);
    function withScope(scope: string) {
      return t.app
        .getHttpAdapter()
        .getInstance()
        .inject({
          method: 'GET',
          url: '/auth/me',
          headers: { 'x-varde-scope': scope, cookie: cookie.split(';')[0]! },
        });
    }
    expect((await withScope(draftOwner)).statusCode).toBe(200);
    expect((await withScope(draftScope)).statusCode).toBe(200);
    expect((await withScope('a different login')).statusCode).toBe(403);
  });

  it('unsent text belongs to the person: one label in every session, another for a namesake', async () => {
    const signedIn = async (oid: string) => {
      const res = await login({ groups: [GROUP], oid });
      const cookie = { '__Host-varde_session': setCookie(res, '__Host-varde_session') ?? '' };
      const { draftOwner, draftScope, name } = (await t.get('/auth/me', cookie)).json<{
        draftOwner: string;
        draftScope: string;
        name: string;
      }>();
      const call = (scope: string) =>
        t.app
          .getHttpAdapter()
          .getInstance()
          .inject({
            method: 'GET',
            url: '/auth/me',
            headers: { cookie: cookieHeader(cookie), 'x-varde-scope': scope },
          });
      const sid = cookie['__Host-varde_session'].split('.')[0]!;
      return { draftOwner, draftScope, name, call, sid };
    };
    const first = await signedIn('one');
    const again = await signedIn('one');
    const other = await signedIn('two');
    expect(again.draftOwner).toBe(first.draftOwner);
    expect(other.name).toBe(first.name);
    expect(other.draftOwner).not.toBe(first.draftOwner);
    // A tab open since the earlier sign-in goes on; the work of another person does not.
    expect((await again.call(first.draftOwner)).statusCode).toBe(200);
    const refused = await other.call(first.draftOwner);
    expect(refused.statusCode).toBe(403);
    expect(refused.json()).toMatchObject({ reason: 'scope' });
    // A page from before this release stays open over it. It knows only the label of its session: with
    // another value under that name it would take itself for a new sign-in and delete what is written.
    const former = (sid: string) =>
      createHash('sha256').update(`form-draft:${sid}`).digest('hex').slice(0, 32);
    expect(first.draftScope).toBe(former(first.sid));
    expect((await first.call(first.draftScope)).statusCode).toBe(200);
    expect((await again.call(first.draftScope)).statusCode).toBe(403);
  });

  it('two tabs that sign in at the same time both get in', async () => {
    const one = await startLogin({ groups: [GROUP] }, '/auth/login?return_to=/admin/rounds');
    const two = await startLogin({ groups: [GROUP] }, '/auth/login?return_to=/admin/clients');
    const cookies = { ...one.oidc, ...two.oidc };
    expect(Object.keys(cookies)).toHaveLength(2);
    expect((await t.get(one.callback, cookies)).headers.location).toBe('/admin/rounds');
    expect((await t.get(two.callback, cookies)).headers.location).toBe('/admin/clients');
  });

  it('Microsoft asks which account only when the person wants to choose', async () => {
    const asks = async (url: string) =>
      new URL(String((await t.get(url)).headers.location)).searchParams.get('prompt');
    expect(await asks('/auth/login?return_to=/admin')).toBeNull();
    expect(await asks('/auth/login?return_to=/admin&konto=vel')).toBe('select_account');
    expect(await asks('/auth/login?konto=login')).toBeNull();
  });

  it('a sign-in that is over: a page with a way on, or the admin for someone signed in', async () => {
    const { oidc, callback } = await startLogin({ groups: [GROUP] });
    const done = await t.get(callback, oidc);
    const session = { '__Host-varde_session': setCookie(done, '__Host-varde_session') ?? '' };
    const over = await t.get(callback, oidc);
    expect(over.statusCode).toBe(400);
    expect(over.headers['content-type']).toContain('text/html');
    expect(over.headers['cache-control']).toBe('no-store');
    expect(over.body).toContain('Innlogginga gjekk ut');
    expect(over.body).toContain('href="/admin"');
    const back = await t.get(callback, { ...oidc, ...session });
    expect(back.statusCode).toBe(302);
    expect(back.headers.location).toBe('/admin');
    for (const state of ['', 'x', 'a;b=c'.repeat(8), '%0d%0a'.repeat(8)])
      expect((await t.get(`/auth/callback?code=x&state=${state}`)).statusCode).toBe(400);
  });

  it('sign-ins nobody finished do not pile up in the browser, and no browser keeps the redirect', async () => {
    const many = Object.fromEntries(
      Array.from({ length: 6 }, (_, i) => [`varde_oidc_${i}`.padEnd(27, 'x'), 'x']),
    );
    const res = await t.get('/auth/login', many);
    expect(res.headers['cache-control']).toBe('no-store');
    const set = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    expect(set.filter((c) => /^varde_oidc_\dx+=;/.test(c))).toHaveLength(6);
    expect(set.filter((c) => /^varde_oidc_[^=]+=%7B/.test(c))).toHaveLength(1);
  });

  it('not a member → 403 with a short Nynorsk text and a way to another account', async () => {
    const res = await login({ groups: ['someone-else'] });
    expect(res.statusCode).toBe(403);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.body).toContain(`<h1>${NOT_MEMBER_TEXT}</h1>`);
    expect(res.body).toContain('href="/auth/login?konto=vel"');
    expect(setCookie(res, '__Host-varde_session')).toBeUndefined();
  });

  it('token without groups (overage, _claim_names) → 403', async () => {
    const res = await login({ claimNames: true });
    expect(res.statusCode).toBe(403);
  });

  it('callback with a foreign state → 400, no session', async () => {
    const sessions = t.store.sessions.size;
    const { oidc, callback } = await startLogin({ groups: [GROUP] });
    const [name, value] = Object.entries(oidc)[0]!;
    const forged = name.slice('varde_oidc_'.length).padEnd(43, 'x');
    for (const state of [forged, 'forged']) {
      const res = await t.get(callback.replace(/state=[^&]+/, `state=${state}`), { [name]: value });
      expect(res.statusCode).toBe(400);
    }
    expect(t.store.sessions.size).toBe(sessions);
  });

  it.each([
    ['a wrong nonce', { nonce: 'other-nonce' }],
    ['a wrong aud', { aud: 'other-client' }],
    ['a wrong iss', { iss: 'https://login.microsoftonline.com/evil/v2.0' }],
    ['an expired ID token', { expired: true }],
    ['a signature by a key outside the JWKS', { foreignKey: true }],
  ])('%s → 401', async (_label, scenario: Scenario) => {
    const res = await login({ groups: [GROUP], ...scenario });
    expect(res.statusCode).toBe(401);
    expect(setCookie(res, '__Host-varde_session')).toBeUndefined();
  });

  it('protected route without cookie → 401', async () => {
    expect((await t.get('/auth/me')).statusCode).toBe(401);
  });

  it('the saved cookie after logout → 401 (same value replayed)', async () => {
    const cookie = await memberSession();
    expect((await t.get('/auth/me', { '__Host-varde_session': cookie })).statusCode).toBe(200);
    const out = await t.post('/auth/logout', { '__Host-varde_session': cookie });
    expect(out.statusCode).toBe(302);
    expect(String(out.headers.location)).toContain('/oauth2/v2.0/logout');
    expect(rawSetCookie(out, '__Host-varde_session')).toMatch(/__Host-varde_session=;/);
    expect((await t.get('/auth/me', { '__Host-varde_session': cookie })).statusCode).toBe(401);
  });

  it('a tampered cookie signature → 401', async () => {
    const cookie = await memberSession();
    const [sid] = cookie.split('.');
    expect((await t.get('/auth/me', { '__Host-varde_session': `${sid}.forged` })).statusCode).toBe(
      401,
    );
    expect((await t.get('/auth/me', { '__Host-varde_session': sid ?? '' })).statusCode).toBe(401);
  });

  it('session expires after 8 h (fake clock) → 401', async () => {
    const cookie = await memberSession();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 8 * 3600 * 1000 + 1000);
    expect((await t.get('/auth/me', { '__Host-varde_session': cookie })).statusCode).toBe(401);
  });

  it('reusing the login cookie → 400', async () => {
    const { oidc, callback } = await startLogin({ groups: [GROUP] });
    expect((await t.get(callback, oidc)).statusCode).toBe(302);
    expect((await t.get(callback, oidc)).statusCode).toBe(400);
  });
});

describe('start without Entra', () => {
  it('empty ENTRA_* → the app starts, /auth/login 503, /health answers', async () => {
    const empty = Object.fromEntries(Object.keys(entraEnv()).map((k) => [k, '']));
    const bare = await startApp({ ...empty, DATABASE_URL: undefined });
    try {
      const res = await bare.get('/auth/login');
      expect(res.statusCode).toBe(503);
      expect(res.json()).toMatchObject({ message: 'auth not configured' });
      expect((await bare.get('/auth/callback?code=x&state=y')).statusCode).toBe(503);
      // «Logg ut» has no page of Microsoft to go to: the start page, not an empty answer.
      const out = await bare.post('/auth/logout', {});
      expect([out.statusCode, out.headers.location]).toEqual([302, '/']);
      expect([200, 503]).toContain((await bare.get('/health')).statusCode);
    } finally {
      await bare.app.close();
      process.env = { ...saved, ...entraEnv() };
    }
  });
});
