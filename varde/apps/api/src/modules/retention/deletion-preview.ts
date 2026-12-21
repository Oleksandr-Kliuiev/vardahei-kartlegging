import { ConflictException } from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// A restart invalidates outstanding previews. Only the opaque signature leaves the server.
const signingKey = randomBytes(32);
const duration = 10 * 60_000;

export function stalePreview() {
  return new ConflictException('Førehandsvisinga gjeld ikkje lenger. Vis utvalet på nytt.');
}

/** Each store feeds only the identities and revisions it selected, in stable order. */
export class DeletionPreview {
  private readonly mac = createHmac('sha256', signingKey);

  constructor(session: string, scope: object, reason: string) {
    this.include([session, scope, reason]);
  }

  include(records: readonly unknown[]) {
    this.mac.update(JSON.stringify(records)).update('\n');
  }

  private token(expires: number) {
    return expires + '.' + this.mac.update(String(expires)).digest('base64url');
  }

  issue() {
    return this.token(Date.now() + duration);
  }

  verify(token?: string) {
    const expires = Number(token?.split('.')[0]);
    if (!token || !Number.isSafeInteger(expires) || expires <= Date.now()) throw stalePreview();
    const expected = Buffer.from(this.token(expires));
    const actual = Buffer.from(token);
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
      throw stalePreview();
  }
}
