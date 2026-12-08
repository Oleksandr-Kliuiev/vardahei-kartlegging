// «Innsikt» tests (2.23): an admin call with any method and cookie, a published conversation guide from
// «Nytt skjema → Samtale», and a conversation of one client with some questions rated, finished or not.
import { expect } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { cookieHeader } from '../support/auth-app.js';

export type Call = (
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  url: string,
  payload?: unknown,
  cookie?: Record<string, string>,
) => Promise<LightMyRequestResponse>;

export function caller(app: NestFastifyApplication, cookie: Record<string, string>): Call {
  return (method, url, payload, other) =>
    app
      .getHttpAdapter()
      .getInstance()
      .inject({
        method,
        url,
        ...(payload === undefined ? {} : { payload: payload as object }),
        headers: { cookie: cookieHeader(other ?? cookie) },
      });
}

const json = <T>(r: LightMyRequestResponse) => r.json<T>();

export async function publishGuide(call: Call, title: string): Promise<string> {
  const created = await call('POST', '/api/admin/surveys', {
    title,
    audience: 'interview',
    identification: 'none',
    required_languages: ['nn'],
  });
  expect(created.statusCode, created.body).toBe(201);
  const id = json<{ id: string }>(created).id;
  const path = `/api/admin/surveys/versions/${id}`;
  const hash = async () => json<{ content_hash: string }>(await call('GET', path)).content_hash;
  const accepted = await call('POST', `${path}/accept`, { content_hash: await hash(), lang: 'nn' });
  expect(accepted.statusCode, accepted.body).toBe(201);
  const published = await call('POST', `${path}/publish`, {
    content_hash: await hash(),
    confirmed: true,
  });
  expect(published.statusCode, published.body).toBe(201);
  return id;
}

/** A round of the guide with one client, the conversation started on `held_on` and the given ratings
 * saved; finished when `done`. Returns the conversation and its round. */
export async function conversation(
  call: Call,
  input: {
    guide: string;
    client: string;
    name: string;
    held_on: string;
    ratings: Record<string, 'manglar' | 'forbetring' | 'ivaretatt' | 'ikkje_aktuelt'>;
    done: boolean;
  },
) {
  const made = await call('POST', '/api/admin/interview-rounds', {
    name: input.name,
    template_version_id: input.guide,
    clients: [input.client],
  });
  expect(made.statusCode, made.body).toBe(201);
  const round = json<{ id: string }>(made).id;
  const view = json<{ interviews: { id: string }[] }>(
    await call('GET', `/api/admin/interview-rounds/${round}`),
  );
  const id = view.interviews[0]!.id;
  const started = await call('POST', `/api/admin/interviews/${id}/start`, {
    held_on: input.held_on,
    interviewees: [{ role: 'dagleg leiar', name: 'Kari Syntetisk' }],
    interviewers: ['Syntetisk'],
  });
  expect(started.statusCode, started.body).toBe(201);
  for (const [q, value] of Object.entries(input.ratings)) {
    const r = await call('PUT', `/api/admin/interviews/${id}/answers/${q}`, {
      field: 'rating',
      value,
      expect: null,
    });
    expect(r.statusCode, r.body).toBe(200);
  }
  await call('PUT', `/api/admin/interviews/${id}/answers/N2`, {
    field: 'answer',
    value: 'ZZSVARTEKST som kunden sa',
    expect: '',
  });
  if (input.done)
    expect((await call('POST', `/api/admin/interviews/${id}/done`)).statusCode).toBe(201);
  return { id, round };
}
