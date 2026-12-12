import { prepareRecovery, sessionHeader, sessionSignal } from './draft-session.js';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The sign-in that comes back to this page; the server takes only pages of the admin (return-to.ts). */
export const loginUrl = () =>
  `/auth/login?return_to=${encodeURIComponent(window.location.pathname + window.location.search)}`;

// A late 401 from an in-flight request must not start a new sign-in
// while the browser is leaving the signed-out workspace.
let signingOut = false;
export async function endSession(): Promise<boolean> {
  if (signingOut) return false;
  signingOut = true;
  try {
    const result = await fetch('/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      redirect: 'manual',
    });
    if (result.type === 'opaqueredirect' || result.ok || result.status === 401) return true;
    throw new Error('Logout failed');
  } catch (error) {
    signingOut = false;
    throw error;
  }
}

export function reauthenticate() {
  if (signingOut) return;
  prepareRecovery();
  window.location.assign(loginUrl());
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const session = sessionSignal();
  const response = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    headers: {
      ...(path !== '/auth/me' ? sessionHeader() : {}),
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  if (response.status === 401 && !session.aborted) reauthenticate();
  if (response.status === 403 && !session.aborted)
    window.dispatchEvent(new Event('varde:forbidden'));
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: unknown } | null;
    throw new ApiError(
      response.status,
      typeof body?.message === 'string' ? body.message : 'Noko gjekk gale. Prøv igjen.',
    );
  }
  return (await response.json()) as T;
}

export const mutate = <T>(path: string, method = 'POST', body?: object) =>
  api<T>(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
