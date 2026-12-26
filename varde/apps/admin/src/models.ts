import { shortDate } from './norsk.js';

export interface Client {
  id: string;
  name: string;
  slug: string;
  /** Free tags («IT», «BIO»): the lists filter by them and a pick of clients can take one whole. */
  tags: string[];
  /** Archived (wave B): kept with everything it has, but out of the lists and the pickers. */
  archived_at: string | null;
}
export interface RoundClient {
  id: string;
  client_id: string;
  client: { name: string };
  status: string;
  deadline: string | null;
  /** Released round_client snapshots exist (5.1: a client report can be made). */
  released?: boolean;
  /** The release contains a publishable client total, even if some metrics are suppressed. */
  report_has_results?: boolean;
  /** Marked as sent by hand (2.18): the invitation, the last reminder, the report. */
  invitation_sent_at?: string | null;
  reminder_sent_at?: string | null;
  report_sent_at?: string | null;
}
export interface Round {
  id: string;
  name: string;
  /** regular, post_seminar (3.8: the survey after a seminar) or external_import. */
  type?: string;
  status: string;
  template_version_id: string | null;
  /** At least one answer in the round. */
  has_data?: boolean;
  /** When the round was made, opened and closed (2.17). */
  created_at?: string;
  opened_at?: string | null;
  closed_at?: string | null;
  round_clients: RoundClient[];
}
/**
 * Reports of a closed round run in Varde that have results and are not marked as sent (2.18).
 * «I dag» names them for a month; the list of rounds keeps saying so after that (09.12).
 */
export const unsentReports = (r: Round): RoundClient[] =>
  ['closed', 'archived'].includes(r.status) && r.opened_at && r.closed_at
    ? r.round_clients.filter((rc) => rc.released && !rc.report_sent_at && rc.report_has_results)
    : [];
/** Nothing says the client has got the invitation: no answers (`answers`), no mark, no reminder. */
export const uninvited = (rc: RoundClient, answers: number | undefined) =>
  rc.status === 'open' && answers === 0 && !rc.invitation_sent_at && !rc.reminder_sent_at;
export interface Version {
  id: string;
  label: string;
  /** The number «Skjema» shows («v2»); the label is a name from before Varde or from the editor. */
  version_no?: number;
  /** `external_import`: answers from before Varde were read in on it (runde 1 from Forms). */
  origin?: string;
  template: { key: string };
  /** The survey's title in Nynorsk (2.17). */
  title?: string | null;
  published_at?: string | null;
  question_count?: number;
}

/** The name people read: the title given in Varde, else the product name of the two first surveys. */
export const versionTitle = (v: Version): string =>
  v.title ??
  (v.template.key === 'tryggleik'
    ? 'IT-tryggleik'
    : v.template.key === 'ki'
      ? 'KI i kvardagen'
      : v.template.key);
/** «v2», as «Skjema» names it (09.12); the label only where the API sends no number. */
export const versionNo = (v: Version): string =>
  v.version_no === undefined ? v.label : `v${v.version_no}`;
/**
 * «IT-tryggleik · v2 (16 spørsmål, publisert 13.10.2026)», so the choice shows what it is. With the
 * other versions at hand, one that a newer version of the same survey has replaced says so, and
 * so does the form the answers from before Varde were imported on (its number says nothing about
 * its age: the import may have come after the form made in Varde).
 */
export function versionText(v: Version, all: Version[] = []): string {
  const imported = v.origin === 'external_import';
  const older = all.some(
    (o) =>
      o.template.key === v.template.key &&
      o.origin !== 'external_import' &&
      o.version_no !== undefined &&
      v.version_no !== undefined &&
      o.version_no > v.version_no,
  );
  const mark = imported ? ' · importert historikk' : older ? ' · eldre versjon' : '';
  const parts = [`${versionTitle(v)} · ${versionNo(v)}${mark}`];
  const facts = [
    v.question_count ? `${v.question_count} spørsmål` : '',
    v.published_at ? `publisert ${shortDate(v.published_at)}` : '',
  ].filter(Boolean);
  if (facts.length) parts.push(`(${facts.join(', ')})`);
  return parts.join(' ');
}
export interface Audit {
  who: string;
  /** The name the person signed in with; «Varde» for seeds and jobs (2.17). */
  who_name?: string;
  what: string;
  at: string;
  target: string | null;
  /** What it is about, when the server knows it by name: a conversation, a survey, a seminar. */
  target_name?: string;
}
export interface Invitation {
  languages?: string[];
  lang: string;
  text: string;
  link: string;
}
export type Cell = { suppressed: true } | { suppressed: false; value: number };
export interface Progress {
  round_client_id: string;
  responses_total: number;
  last_response_day: string | null;
  in_progress: Cell;
  abandoned: Cell;
  started: Cell;
  median_duration_s: Cell;
  stopped: Record<string, Cell>;
}
