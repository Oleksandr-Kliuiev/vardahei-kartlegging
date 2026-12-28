// e2e stack: mock Entra and a built API in a child CommonJS process (Node 22) on
// Postgres from DATABASE_URL (migrated), with a client certificate generated for this run. With
// VARDE_E2E_APP_DATABASE_URL the server signs in with that one: varde_app, as in production (infra/sql/test/role-db.sh).
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createServer, request } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import type { FullConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { clientCertificate, MockOidc } from '../../api/test/support/mock-oidc.js';

/** Another port, with a database of its own, lets parts of the suite run side by side. */
export const API_PORT = Number(process.env.VARDE_E2E_PORT ?? 3100);
export const ORIGIN = `http://127.0.0.1:${API_PORT}`;
export const ADMIN_GROUP = '00000000-0000-4000-8000-00000000e2e0';
const API_MAIN = fileURLToPath(new URL('./server.cjs', import.meta.url));

async function waitForHealth(url: string, api: ChildProcess): Promise<void> {
  for (let i = 0; i < 180; i += 1) {
    if (api.exitCode !== null) throw new Error(`api exited with ${api.exitCode}`);
    try {
      if ((await fetch(url)).status === 200) return;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  // No teardown runs after a failed setup: the server would stay on the port and hold this run open.
  api.kill('SIGKILL');
  throw new Error(`api did not become healthy: ${url}`);
}

// WebKit needs HTTPS for the Secure session cookie. Keep the regular API and
// mock issuer, terminating TLS only on loopback with a fresh test certificate.
async function localHttps(port: number) {
  const cert = clientCertificate();
  const tls = createHttpsServer(
    { key: readFileSync(cert.keyFile), cert: readFileSync(cert.certFile) },
    (req, res) => {
      const upstream = request(
        {
          hostname: '127.0.0.1',
          port: API_PORT,
          method: req.method,
          path: req.url,
          headers: req.headers,
        },
        (reply) => {
          res.writeHead(reply.statusCode ?? 502, reply.headers);
          reply.pipe(res);
        },
      );
      upstream.on('error', () => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      });
      res.on('close', () => upstream.destroy());
      req.pipe(upstream);
    },
  );
  rmSync(cert.dir, { recursive: true, force: true });
  await new Promise<void>((done, reject) => {
    tls.once('error', reject);
    tls.listen(port, '127.0.0.1', done);
  });
  return tls;
}

export default async function globalSetup(config: FullConfig): Promise<() => Promise<void>> {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL (migrated) is required for e2e');
  const workspace = fileURLToPath(new URL('../../..', import.meta.url));
  // Parts of the suite that run side by side share one build, made before them.
  const built = process.env.VARDE_E2E_BUILT === '1';
  for (const args of [
    ['--filter', '@varde/api', 'db:migrate'],
    ['--filter', '@varde/api...', 'build'],
    ['--filter', '@varde/runner', 'build'],
    ['--filter', '@varde/admin', 'build'],
  ])
    if (!built || args.includes('db:migrate'))
      execFileSync('pnpm', args, { cwd: workspace, stdio: 'pipe' });
  const dir = mkdtempSync(resolve(tmpdir(), 'varde-admin-e2e-'));
  const cert = clientCertificate();
  const mock = new MockOidc(cert.certFile);
  await mock.start();
  const apiUrl = ORIGIN;
  const publicUrl = config.projects[0]?.use.baseURL ?? apiUrl;
  const origin = new URL(publicUrl);
  const tls = origin.protocol === 'https:' ? await localHttps(Number(origin.port)) : null;
  const health = `${apiUrl}/health`;
  const sessionSecret = randomBytes(32).toString('hex');
  const start = () =>
    spawn(process.execPath, [API_MAIN], {
      stdio: ['ignore', 'inherit', 'inherit'],
      env: {
        ...process.env,
        DATABASE_URL: process.env.VARDE_E2E_APP_DATABASE_URL ?? process.env.DATABASE_URL,
        PORT: String(API_PORT),
        ENTRA_TENANT_ID: mock.tenant,
        ENTRA_CLIENT_ID: mock.clientId,
        ENTRA_CLIENT_KEY_FILE: cert.keyFile,
        ENTRA_CLIENT_CERT_FILE: cert.certFile,
        VARDE_ADMIN_GROUP_ID: ADMIN_GROUP,
        SESSION_SECRET: sessionSecret,
        PUBLIC_URL: publicUrl,
        VARDE_OIDC_ISSUER: mock.issuer,
        ADMIN_E2E_STATE_FILE: resolve(dir, 'state.json'),
      },
    });
  let api = start();
  await waitForHealth(health, api);
  process.env.MOCK_OIDC_ORIGIN = mock.origin;
  // Restart the child abruptly to exercise real EventSource reconnection and preserve fixtures.
  const control = createServer((request, response) => {
    if (request.method !== 'POST' || request.url !== '/restart') {
      response.writeHead(404).end();
      return;
    }
    void (async () => {
      const exited = new Promise<void>((done) =>
        api.once('exit', () => {
          done();
        }),
      );
      api.kill('SIGKILL');
      await exited;
      api = start();
      await waitForHealth(health, api);
      response.writeHead(204).end();
    })().catch(() => {
      response.writeHead(500).end();
    });
  });
  await new Promise<void>((done) => control.listen(API_PORT + 1, '127.0.0.1', done));
  return async () => {
    tls?.close();
    tls?.closeAllConnections();
    await new Promise<void>((done) =>
      control.close(() => {
        done();
      }),
    );
    const exited = new Promise<void>((done) =>
      api.once('exit', () => {
        done();
      }),
    );
    api.kill('SIGTERM');
    await exited;
    await mock.stop();
    rmSync(cert.dir, { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  };
}
