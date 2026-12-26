// «Rapport» on the client page (2.24, Kundeinnsikt; a document since 2.43): the shape GET /report gives, the words of
// the concept (`OMR`, `NAAR`), and what somebody should look at before the report is sent.
import { useQuery } from '@tanstack/react-query';
import type { DocNode } from '@varde/schema/report-doc';
import { api, mutate } from './api.js';
import type { Level, Origin } from './innsikt-models.js';
import type { Dokument } from './rapport-dok-lagring.js';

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

export const SECTIONS: readonly [Section, string, string][] = [
  ['samandrag', 'Samandrag', 'Kor mange punkt det er, og det viktigaste først.'],
  ['tal', 'Nøkkeltal', 'Vurderinga, talet på svar og punkt å følgje opp.'],
  ['tiltak', 'Prioriterte tiltak', 'Kva som bør gjerast, etter kor mykje det hastar.'],
  ['endring', 'Sidan førre rapport', 'Kva som er blitt betre, og kva som står att.'],
  ['funn', 'Funn og kommentarar', 'Det som må følgjast opp eller bør rettast, per område.'],
  ['bra', 'Dette fungerer bra', 'Det som er i orden. Kunden skal sjå det òg.'],
  ['uvisst', 'Ikkje kontrollert', 'Opne spørsmål frå den tekniske gjennomgangen.'],
  ['vidare', 'Vegen vidare', 'Neste statusmøte, og kven kunden kan kontakte.'],
  ['grunnlag', 'Grunnlaget for rapporten', 'Kva rapporten byggjer på.'],
];

export interface ReportItem {
  id: string;
  highlight: string;
  kind: string;
  /** What it is about: two with the same say the same thing twice (2.43). */
  about: string | null;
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
/** A report as it is printed or kept. The server keeps what it was composed of beside it. */
export interface Sheet {
  doc: DocNode;
}
/** `eige`: what somebody has written between the parts; `rekkje`: the order of them. */
export type ReportParts = Partial<Record<Section | 'ramme' | 'eige' | 'rekkje', number | null>>;
export interface ReportVersion {
  version: number;
  /** Which report of the client it is a version of (2.41). */
  number: number;
  /** Its sheet is kept: it can be opened and printed again. */
  kept: boolean;
  at: string;
  by: string | null;
  sent: { at: string; by: string | null } | null;
  /** Null: from before 24.12, counted in another way. */
  parts: ReportParts | null;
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
    /** Which report of the client is being worked on (2.41), and which of the sections that only some reports have
     * there is something to say in. */
    number: number;
    has: { endring: boolean; uvisst: boolean };
  };
  items: ReportItem[];
  document: Dokument;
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

/** What is worth a look before the report is sent (2.43). None of it stops anybody: whoever sends it decides. */
export interface Merknad {
  key: string;
  text: string;
  /** The findings it is about: the first is shown on the sheet. */
  items: string[];
}
const many = (n: number, one: string, more: string) => (n === 1 ? one : `${n} ${more}`);
export function sjekk(
  items: readonly ReportItem[],
  /** What the portal calls a level. */
  ord: (level: Level) => string,
): Merknad[] {
  const on = items.filter((i) => i.included && i.available);
  const out: Merknad[] = [];
  const say = (key: string, list: readonly ReportItem[], text: (n: number) => string) => {
    if (list.length) out.push({ key, text: text(list.length), items: list.map((i) => i.id) });
  };
  say(
    'borte',
    items.filter((i) => i.included && !i.available),
    (n) => `${many(n, 'Eitt funn', 'funn')} er ikkje med lenger: kjelda er ikkje tilgjengeleg.`,
  );
  say(
    'kommentar',
    on.filter((i) => !i.comment.trim()),
    (n) => `${many(n, 'Eitt funn', 'funn')} manglar kommentar.`,
  );
  say(
    'tiltak',
    on.filter((i) => i.level !== 'ok' && !i.action.trim()),
    (n) =>
      `${many(n, 'Eitt funn', 'funn')} har ikkje tiltak, og står ikkje under «Prioriterte tiltak».`,
  );
  say(
    'endra',
    on.filter((i) => i.stale),
    (n) => `Kjelda er endra for ${many(n, 'eitt funn', 'funn')} sidan du las rapporten.`,
  );
  // The level is lowered, and the text still says the old one: the client reads both.
  const levels: Level[] = ['kritisk', 'bor', 'ok'];
  for (const i of on) {
    const other = levels.find((l) => l !== i.level && i.comment.includes(`«${ord(l)}»`));
    if (other)
      out.push({
        key: `ord:${i.id}`,
        text: `«${i.title}» står som «${ord(i.level)}», men teksten seier «${ord(other)}».`,
        items: [i.id],
      });
  }
  const about = new Map<string, ReportItem[]>();
  for (const i of on) if (i.about) about.set(i.about, [...(about.get(i.about) ?? []), i]);
  for (const [key, twins] of about) {
    // The theme says how it stands, the finding says what was found: the theme is the one to take out.
    const last = [...twins].sort((a, b) => Number(b.kind === 'theme') - Number(a.kind === 'theme'));
    if (last.length > 1)
      out.push({
        key: `likt:${key}`,
        text: `«${last[0]!.title}» og «${last[1]!.title}» handlar om det same.`,
        items: last.map((i) => i.id),
      });
  }
  return out;
}
