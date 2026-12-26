// «Rapport» on the client page (2.24, Kundeinnsikt): the shape GET /report gives (the builder's state and
// the sheet the server composed), the words of the concept (`OMR`, `NAAR`, `STATUS`), and the concept's
// `teiknKlar` over what the screen shows — the server checks the same gate again before any PDF.
import { useQuery } from '@tanstack/react-query';
import { api, mutate } from './api.js';
import type { Level, Origin } from './innsikt-models.js';
import type { Ordsett, Visning } from './sprak.js';

/** `endring` and `uvisst` (2.41) are only offered when there is something to say (`Report.has`). */
export type Section =
  'samandrag' | 'tal' | 'endring' | 'tiltak' | 'funn' | 'bra' | 'uvisst' | 'vidare' | 'grunnlag';
export type Tone = 'kort' | 'lang';
export type Status = 'tom' | 'utkast' | 'godkjend';

/** The six areas of the concept, in its order, and «Anna» last. */
export const OMR = {
  innlogging: 'Innlogging og tilgangar',
  nett: 'Nettverk',
  einingar: 'PC-ar og einingar',
  backup: 'Backup og beredskap',
  folk: 'Vanar og opplæring',
  program: 'Programvare og lisensar',
  anna: 'Anna',
} as const;
/** One of the seven, or a name of its own (23.12). */
export type Area = string;
export const AREAS: readonly Area[] = Object.keys(OMR);
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** A name of one's own is a heading like the others, however it was typed. */
export const areaName = (a: Area): string => (OMR as Record<string, string>)[a] ?? cap(a);
/** «Nettverk» by its name is the known area; anything else is a name of its own. */
export const areaKey = (name: string): Area =>
  Object.entries(OMR).find(([, n]) => n.toLowerCase() === name.trim().toLowerCase())?.[0] ??
  cap(name.trim());
/** The areas in use as they are shown: the known ones in order, then the own names, «Anna» last. */
export function sortAreas(used: Iterable<Area>): Area[] {
  const own = new Set(used);
  return [
    ...AREAS.filter((a) => a !== 'anna' && own.has(a)),
    ...[...own].filter((a) => !AREAS.includes(a)).sort((a, b) => a.localeCompare(b, 'nb')),
    ...(own.has('anna') ? ['anna'] : []),
  ];
}
export const NAAR = {
  no: 'Så snart som mogleg',
  tre: 'Innan tre månader',
  seks: 'Innan seks månader',
} as const;
export type Due = keyof typeof NAAR;
export const DUES = Object.keys(NAAR) as Due[];

/** The chip of a card (`STATUS` of the concept); «skriv» while a draft is on its way. */
export const STATUS: Record<Status | 'skriv', [cls: string, word: string]> = {
  tom: ['warn', 'Manglar kommentar'],
  skriv: ['ai', 'Skriv …'],
  utkast: ['ai', 'Utkast'],
  godkjend: ['ok', 'Godkjend'],
};

export const SECTIONS: readonly [Section, string, string][] = [
  ['samandrag', 'Samandrag', 'Blir skrive ut frå det du har valt under.'],
  ['tal', 'Nøkkeltal', 'Sone, svar og talet på punkt å følgje opp.'],
  ['endring', 'Sidan førre rapport', 'Kva som er blitt betre, og kva som står att.'],
  ['tiltak', 'Prioriterte tiltak', ''],
  ['funn', 'Funn og kommentarar', 'Det som må følgjast opp eller bør rettast, samla per område.'],
  ['bra', 'Dette fungerer bra', 'Det som er i orden. Kunden skal sjå det òg.'],
  [
    'uvisst',
    'Ikkje kontrollert',
    'Opne spørsmål frå den tekniske gjennomgangen. Du endrar dei der.',
  ],
  ['vidare', 'Vegen vidare', 'Neste statusmøte frå tiltaksplanen, og kven kunden kan kontakte.'],
  ['grunnlag', 'Grunnlaget for rapporten', 'Kva rapporten byggjer på, og kva som ikkje er med.'],
];

export interface ReportItem {
  id: string;
  highlight: string;
  kind: string;
  origin: Origin;
  level: Level;
  included: boolean;
  /** False: the source no longer gives it (hidden, gone): it cannot be in the report. */
  available: boolean;
  area: Area;
  due: Due | null;
  title: string;
  title_default: string | null;
  excerpt?: string;
  action: string;
  comment: string;
  note: string;
  status: Status;
  /** Approved, but the source says something else since: to be read and approved again. */
  stale: boolean;
  from: 'eige' | 'mal';
  length: Tone | null;
  approved: { by: string | null; at: string } | null;
}
export interface SheetBlock {
  item: string;
  title: string;
  source: string;
  level: Level;
  comment: string | null;
  draft: boolean;
}
export interface Sheet {
  title: string;
  meta: string;
  /** Vardahei's own words first (2.41). */
  intro?: string;
  samandrag: string | null;
  tal: {
    zone: number | null;
    /** «Samla vurdering i kartlegginga», or «Sone i kartlegginga» with «Farge» (2.29). */
    zone_label: string;
    zone_word: string;
    /** Under the word, as the client gets it: «59 av 100 poeng» or «37 % av svara har høg risiko». */
    zone_note: string | null;
    respondents: number | null;
    /** The same in the round before, when the client has had a report since (2.42). */
    zone_before?: { text: string; when: string };
    follow: number;
  } | null;
  /** What was looked at in the technical review the report uses, by area (2.30); absent without one. */
  kontroll?: { area: string; ok: number; avvik: number; ukjent: number; total: number }[];
  /** What became of the report before (2.41); absent in a first report. */
  endring?: {
    line: string;
    rows: {
      key: string;
      what: string;
      before: string;
      before_when: string;
      now: string;
      now_when: string;
      turn: 'betre' | 'svakare' | 'likt';
      word: string;
    }[];
    points: {
      title: string;
      became: 'betre' | 'retta' | 'att' | 'uvisst' | 'ukjent';
      now: string;
      turn?: 'betre' | 'svakare';
      /** The round or review that says so (2.42). */
      where?: string;
      word: string;
    }[];
    note: string | null;
  };
  tiltak: { item: string; due: string; area: string; action: string }[] | null;
  funn: { area: Area; title: string; blocks: SheetBlock[] }[] | null;
  bra: SheetBlock[] | null;
  /** Lines of the technical review: what is in order, and what nobody could check (2.41). */
  orden?: string[];
  uvisst?: string[];
  /** What comes next, and whom to ask (2.42). */
  vidare?: { text: string; contact: { name: string; phone: string; email: string } };
  grunnlag: string | null;
  footer: readonly [string, string];
  print: boolean;
  /** The portal's words and what the client gets, as the server composed the sheet (2.29). */
  sprak?: { ordsett: Ordsett; kunde: Visning };
}
export type ReportParts = Partial<Record<Section | 'ramme' | 'intro', number | null>>;
export interface ReportVersion {
  version: number;
  /** Which report of the client it is a version of (2.41). */
  number: number;
  /** Its sheet is kept: it can be opened and printed again. */
  kept: boolean;
  at: string;
  by: string | null;
  sent: { at: string; by: string | null } | null;
  parts: ReportParts;
}
export interface Report {
  client: { id: string; name: string };
  report: {
    id: string;
    sections: Record<Section, boolean>;
    tone: Tone;
    read: { by: string | null; at: string } | null;
    /** The fingerprint of the sheet as it would be printed now; sent back with «Eg har lese gjennom». */
    mark: string;
    version?: number | null;
    history?: ReportVersion[];
    parts?: ReportParts;
    exported: { by: string | null; at: string } | null;
    /** 2.29: marked as sent to the client by hand, after an export. */
    previous_sent_at?: string | null;
    sent?: { by: string | null; at: string } | null;
    rev: number;
    /** Which report of the client is being worked on (2.41), Vardahei's own words first on it, and which of the
     * sections that only some reports have there is something to say in. */
    number: number;
    intro: string;
    has: { endring: boolean; uvisst: boolean };
  };
  items: ReportItem[];
  sheet: Sheet;
}

export const rapportKey = (client: string) => ['innsikt', client, 'rapport'] as const;
export const useReport = (client: string, enabled = true) =>
  useQuery({
    queryKey: rapportKey(client),
    queryFn: ({ signal }) => api<Report>(`/api/admin/clients/${client}/report`, { signal }),
    enabled,
  });

/** A saved version as the client was given it. */
export interface KeptVersion {
  client: { id: string; name: string };
  version: number;
  number: number;
  exported: { by: string | null; at: string };
  sent: { by: string | null; at: string } | null;
  sheet: Sheet;
}
export const useVersion = (client: string, version: number) =>
  useQuery({
    queryKey: [...rapportKey(client), 'versjon', version],
    queryFn: () => api<KeptVersion>(`/api/admin/clients/${client}/report/versions/${version}`),
    retry: false,
  });
const period = (client: string, what: 'new' | 'back', number: number) =>
  mutate<{ number: number }>(`/api/admin/clients/${client}/report/${what}`, 'POST', { number });
/** «Start ny rapport», of the report the screen shows; and back to it while the new one is empty. */
export const startReport = (client: string, number: number) => period(client, 'new', number);
export const formerReport = (client: string, number: number) => period(client, 'back', number);
export const markVersion = (client: string, version: number, sent: boolean) =>
  mutate(`/api/admin/clients/${client}/report/versions/${version}/sent`, 'PUT', { sent });

/** An item as the screen has it now: the texts being typed, and the state they give. */
export interface Shown extends ReportItem {
  /** What the chip and the gate count: a comment typed into an empty item is a draft, an approved one
   * edited is a draft again, as soon as it is typed. */
  shown: Status;
}

/** The concept's `aktive()`: in the report and its section ticked. */
export function active(items: readonly Shown[], sections: Record<Section, boolean>) {
  return items.filter(
    (h) => h.included && h.available && (h.level === 'ok' ? sections.bra : sections.funn),
  );
}

/** The concept's `teiknKlar`: how many are in, how many lack a comment, how many drafts wait. */
export function klar(items: readonly Shown[], sections: Record<Section, boolean>) {
  const a = active(items, sections);
  const missing = a.filter((h) => !h.comment.trim()).length;
  const drafts = a.filter((h) => h.comment.trim() && h.shown !== 'godkjend').length;
  return { count: a.length, missing, drafts, ready: a.length > 0 && !missing && !drafts };
}
