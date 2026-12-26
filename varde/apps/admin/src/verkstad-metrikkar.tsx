import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import type { EditorVersion } from './survey-models.js';

export interface Use {
  key: string;
  kind: string;
  part: string;
  questions: string[];
  holds: boolean;
  /** The questions that changed, when it does not hold. */
  causes?: string[];
  /** Counted by the version itself (2.44), not by the template's own definition. */
  own?: boolean;
}

export function useMetrics(versionId: string, hash: string) {
  return useQuery({
    queryKey: ['surveys', 'metrics', versionId, hash],
    queryFn: () => api<Use[]>(`/api/admin/surveys/versions/${versionId}/metrics`),
  });
}

/** Match the saved draft checked by the server. Do not infer the formula from option scores. */
export function Utrekning({ saved }: { saved: EditorVersion }) {
  const uses = useMetrics(saved.id, saved.content_hash);
  if (uses.error) return <p role="alert">Fekk ikkje kontrollert kva spørsmål som tel i sona.</p>;
  if (!uses.data) return <p role="status">Kontrollerer utrekninga …</p>;
  const zone = uses.data.find((u) => u.kind === 'zone' && u.part === 'common' && u.holds);
  const included = new Set(zone?.questions);
  const outside = saved.content.questions.filter(
    (q) =>
      q.part === 'common' &&
      !included.has(q.id) &&
      'options' in q &&
      q.options.some((o) => typeof o.score === 'number'),
  );
  return (
    <section aria-label="Utrekning av sone">
      <h3>Utrekning av sone</h3>
      <p>
        {zone
          ? `${included.size === 1 ? 'Dette spørsmålet' : `Desse ${included.size} spørsmåla`} tel i sona: ${zone.questions.join(', ')}.`
          : 'Ingen svar har risikopoeng, så versjonen får inga sone.'}
        {zone?.own && saved.version_no > 1
          ? ' Sona gjeld rundar på denne versjonen og blir ikkje samanlikna med eldre versjonar.'
          : ''}
      </p>
      {!!outside.length && (
        <p>
          Desse spørsmåla har risikotal, men viser berre svarfordeling og tel ikkje i sona.{' '}
          {outside.map((q) => q.id).join(', ')}.
        </p>
      )}
    </section>
  );
}
