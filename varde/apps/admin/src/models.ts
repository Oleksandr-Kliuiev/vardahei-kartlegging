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
export interface Version {
  id: string;
  label: string;
  template: { key: string };
  /** The survey's title in Nynorsk (2.17). */
  title?: string | null;
  published_at?: string | null;
  question_count?: number;
}

/** «tryggleik · 2026-10-13 · 16 spørsmål, publisert 13.10.2026», so the choice shows what it is. */
export function versionText(v: Version): string {
  const name =
    v.title ??
    (v.template.key === 'tryggleik'
      ? 'IT-tryggleik'
      : v.template.key === 'ki'
        ? 'KI i kvardagen'
        : v.template.key);
  const parts = [`${name} · ${v.label}`];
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
