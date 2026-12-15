// Text written in a draft that has been deleted meanwhile (15.12). What can be done with it depends on what is
// left of the survey: the draft comes back from the trash, the survey gets a new one, or all of it is gone for
// good. Then this tab has the only copy, and a new survey can be made of it.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { mutate } from './api.js';
import { Icon } from './icons.js';
import { follow, goTo, mayLeave } from './nav.js';
import { ErrorMessage, surveysQuery, trashQuery } from './queries.js';
import { useToast } from './shell.js';
import type { EditorVersion } from './survey-models.js';
import { dropBackups, handOver, readBackups, strandedBackups } from './verkstad-lagring.js';
import type { Backup } from './verkstad-lagring.js';
import { useHere } from './verkstad-neste.js';
import './verkstad-melding.css';

const OFFER = 'får du tilbod om å hente det inn.';
const TRASH_OR_NEW = `Hentar du utkastet attende frå papirkorga, eller lagar eit nytt, ${OFFER}`;

/** What is left of the survey now: the lists on the page are from before somebody deleted it. */
function useLeft(survey: string | undefined) {
  const anew = { staleTime: 0, refetchOnMount: 'always' } as const;
  const list = useQuery({ ...surveysQuery, ...anew }),
    trash = useQuery({ ...trashQuery, ...anew });
  if (!survey || list.isError || trash.isError) return { way: TRASH_OR_NEW, gone: false };
  if (!list.isFetchedAfterMount || !trash.isFetchedAfterMount) return { way: '', gone: false };
  const there = list.data?.find((s) => s.id === survey);
  const kept = !!trash.data?.some((t) => t.template_id === survey);
  const way = there?.versions.some((v) => v.status === 'draft')
    ? `Skjemaet har eit utkast no. Opnar du det, ${OFFER}`
    : there
      ? kept
        ? TRASH_OR_NEW
        : `Lagar du eit nytt utkast, ${OFFER}`
      : kept
        ? `Hentar du skjemaet attende frå papirkorga, ${OFFER}`
        : 'Heile skjemaet er sletta for godt, så no finst teksten berre i denne fana.';
  return { way, gone: !there && !kept };
}

/** The notice: `lead`, what can be done, and the two ways out when nothing is left of the survey. */
export function Sletta(p: {
  /** The version it was written in, and its survey. */
  id: string;
  survey: string | undefined;
  lead: string;
  /** The text, newest first. */
  work: () => readonly Backup[];
  /** The page is of no more use once the text is thrown away: it is left. */
  leave?: boolean;
  /** Somebody is writing in it right now. */
  urgent?: boolean;
  /** Says nothing while there is another way to the text. */
  onlyGone?: boolean;
  onDropped?: () => void;
}) {
  const queries = useQueryClient();
  const toast = useToast();
  const here = useHere();
  const [busy, setBusy] = useState(false);
  const { way, gone } = useLeft(p.survey);
  const make = async () => {
    const work = p.work(),
      content = work[0]?.content;
    if (!content || !mayLeave()) return;
    setBusy(true);
    try {
      const made = await mutate<EditorVersion>('/api/admin/surveys', 'POST', {
        title: content.intro.title.nn.trim().slice(0, 120) || content.key,
        audience: content.audience,
        identification: content.identification,
        required_languages: content.required_languages,
      });
      handOver(p.id, work, made);
      void queries.invalidateQueries({ queryKey: ['surveys'] });
      toast('Eit nytt skjema er laga av teksten din.');
      if (here()) goTo(`/admin/surveys/${made.id}`, true);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Kunne ikkje lage skjemaet.');
    } finally {
      setBusy(false);
    }
  };
  const drop = () => {
    if (p.leave && !mayLeave()) return;
    dropBackups(p.id);
    if (p.leave) goTo('/admin/surveys', true);
    p.onDropped?.();
  };
  if (p.onlyGone && !gone) return null;
  return (
    <div
      className={`vk-melding ${p.urgent ? 'vk-feilmelding' : 'vk-varsel'}`}
      role={p.urgent ? 'alert' : 'status'}
    >
      <Icon name={p.urgent ? 'varsel' : 'info'} small />
      <span>
        {p.lead} {way}
      </span>
      {gone && (
        <>
          <button type="button" className="btn sm" disabled={busy} onClick={() => void make()}>
            Lag eit nytt skjema av teksten
          </button>
          <button type="button" className="btn sm ghost" disabled={busy} onClick={drop}>
            Forkast
          </button>
        </>
      )}
    </div>
  );
}

/** In «Skjema»: text in this tab from surveys that are not in the list or in the trash. Nothing else leads to it,
 * and the tab asks about it when it is closed. */
export function Etterlatne({ surveys }: { surveys: readonly string[] }) {
  const [, dropped] = useState(0);
  const left = strandedBackups(new Set(surveys));
  if (!left.length) return null;
  return (
    <div className="bib-melding">
      {left.map((id) => {
        const [work] = readBackups(id);
        const title = work?.content.intro?.title?.nn?.trim() || work?.content.key;
        return (
          <Sletta
            key={id}
            id={id}
            survey={work?.survey}
            lead={`Det du skreiv sist i «${title}», blei ikkje lagra.`}
            work={() => readBackups(id)}
            onlyGone
            onDropped={() => dropped((n) => n + 1)}
          />
        );
      })}
    </div>
  );
}

/** The workshop before the version is open: on its way, without an answer, or a version that is not there. */
export function Uopna({ id, error, gone }: { id: string; error: Error | null; gone: boolean }) {
  const work = readBackups(id);
  return (
    <section className="del runde">
      <ErrorMessage error={error} />
      {gone && work.length > 0 && (
        <Sletta
          id={id}
          survey={work[0]?.survey}
          lead="Det du skreiv her utan at det blei lagra, ligg framleis i denne fana."
          work={() => readBackups(id)}
          leave
        />
      )}
      {gone && (
        <div className="handlingar">
          {[
            ['Alle skjema', '/admin/surveys'],
            ['Papirkorg', '/admin/surveys/papirkorg'],
          ].map(([name, href]) => (
            <a key={href} className="btn sm" href={href} onClick={(e) => follow(e, href!)}>
              {name}
            </a>
          ))}
        </div>
      )}
      {!error && <p role="status">Hentar skjemaet …</p>}
    </section>
  );
}
