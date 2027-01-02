// Templates, presentations and what they are filled with (2.45–2.47): the answers of the server and the queries. The
// library shows its templates with numbers of a firm that does not exist, so a template is seen as it will look.
import { useQuery } from '@tanstack/react-query';
import { type DocNode, withKeys } from '@varde/schema/report-doc';
import { type MalSlag, type Material, utfyll } from '@varde/schema/report-mal';
import { api } from './api.js';
import { innsiktKey } from './innsikt-models.js';

export interface Mal {
  /** Of Vardahei's own: a UUID; of those that come with Varde: a word. */
  id: string;
  kind: MalSlag;
  name: string;
  about: string;
  doc: DocNode;
  standard: boolean;
  updated_by: string | null;
  updated_at: string | null;
}
export interface Presentasjon {
  id: string;
  title: string;
  doc: DocNode;
  rev: number;
  updated_at: string;
  updated_by: string;
}
export type PresentasjonRad = Presentasjon & { slides: number };

export const malarKey = ['innsikt', 'malar'] as const;
export const useMalar = (enabled = true) =>
  useQuery({
    enabled,
    queryKey: malarKey,
    queryFn: () => api<{ templates: Mal[] }>('/api/admin/report-templates'),
  });
export const malUrl = (id = '') => `/api/admin/report-templates${id && `/${id}`}`;

export const decksUrl = (client: string, deck = '') =>
  `/api/admin/clients/${client}/decks${deck && `/${deck}`}`;
export const useMaterial = (client: string | null, enabled = true) =>
  useQuery({
    enabled: enabled && !!client,
    queryKey: [...innsiktKey(client ?? ''), 'material'],
    queryFn: () => api<Material>(decksUrl(client!, 'material')),
  });
export const usePresentasjonar = (client: string, enabled = true) =>
  useQuery({
    enabled,
    queryKey: [...innsiktKey(client), 'presentasjonar'],
    queryFn: () => api<{ decks: PresentasjonRad[] }>(decksUrl(client)),
  });

export const nyNokkel = (kind: MalSlag) => () =>
  `${kind === 'presentasjon' ? 's' : 'e'}/${crypto.randomUUID().slice(0, 13)}`;
/** The template as a document of the client, each block of it with a key. */
export function lagDokument(mal: Pick<Mal, 'doc' | 'kind'>, m: Material) {
  const { doc, manglar } = utfyll(mal.doc, mal.kind, m);
  return { doc: withKeys(doc, nyNokkel(mal.kind)), manglar };
}

const GRAF: Record<string, string> = {
  niva: 'funna etter nivå',
  omrade: 'funn per område',
  frist: 'fristane',
  kontroll: 'kontrollpunkta',
  tema: 'svara tema for tema',
  utvikling: 'utviklinga over tid',
  samla: 'det samla resultatet',
  plan: 'tiltaksplanen',
};
const DEL: Record<string, string> = {
  samandrag: 'samandraget',
  tal: 'nøkkeltala',
  endring: 'endringane sidan førre rapport',
  tiltak: 'tiltaka',
  funn: 'funna',
  bra: 'det som fungerer bra',
  uvisst: 'det som ikkje er kontrollert',
  vidare: 'vegen vidare',
  grunnlag: 'grunnlaget',
};
/** What a template asked for and the client has nothing of, as words in a sentence. */
export function manglarTekst(manglar: readonly string[]): string {
  const names = manglar.flatMap((m) =>
    m.startsWith('graf:') ? (GRAF[m.slice(5)] ?? []) : (DEL[m] ?? []),
  );
  if (!names.length) return '';
  const all = names.length > 1 ? `${names.slice(0, -1).join(', ')} og ${names.at(-1)}` : names[0]!;
  return `Varde har ikkje data til ${all} enno, så det er ikkje med.`;
}
