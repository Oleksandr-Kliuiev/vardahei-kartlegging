import { Logger } from '@nestjs/common';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Called only after commit. systemd watches close-after-write, even when the file already exists.
 * No identifiers, deletion data or credentials cross this boundary. The scheduled export is a retry
 * path if signalling fails or a process stops between commit and notification. */
export async function requestLedgerExport() {
  const dir = process.env.VARDE_LEDGER_SIGNAL_DIR;
  if (!dir) return;
  try {
    await writeFile(join(dir, 'changed'), '', { mode: 0o600 });
  } catch {
    // Returning an error for a committed deletion would falsely invite another attempt.
    Logger.error('Ledger export notification failed. Check the scheduled export.', 'retention');
  }
}
