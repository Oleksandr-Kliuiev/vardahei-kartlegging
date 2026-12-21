import type { DeleteScope, PrivacySession } from '../../src/modules/privacy/privacy.service.js';
import type { ForgetService } from '../../src/modules/retention/forget.service.js';
import type { SeminarApp } from './seminars.js';

export async function confirmForget(
  service: ForgetService,
  scope: DeleteScope,
  reason: string,
  session: PrivacySession,
) {
  const preview = await service.forget(scope, reason, session, true);
  return service.forget(scope, reason, session, false, preview.preview_id);
}

export async function previewId(call: SeminarApp['call'], input: object) {
  const response = await call('POST', '/api/admin/retention/forget', { ...input, dry_run: true });
  if (response.statusCode !== 201) throw new Error('Missing deletion preview');
  return response.json<{ preview_id: string }>().preview_id;
}
