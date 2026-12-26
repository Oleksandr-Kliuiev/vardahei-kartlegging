// «Hent spørsmål» (2.18; several at once and pasted text since 2.44): ready questions, those of another survey, or a
// text from somewhere else. A copy has no lock, anchor, role or initials flag. A condition between two questions that
// come along together is kept, any other goes; the wording, answers, scores and findings come along, so it reads the
// same and is tested in the phone like any new question.
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Question } from '../../../packages/schema/src/template/question.js';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import { api } from './api.js';
import { useFormDraft } from './form-draft.js';
import { Icon } from './icons.js';
import type { EditorVersion, SurveySummary } from './survey-models.js';
import { bare } from './verkstad-endre.js';
import { pastedQuestions, readPasted } from './verkstad-lim.js';
import { type Lang } from './verkstad-model.js';
import { leaderOf, sectionsOf } from './verkstad-stader.js';
import { FREE } from './verkstad-tillegg.js';
import { Seg } from './widgets.js';
import { uten } from './uten.js';
import './verkstad-meir.css';

type Words = Record<string, string>;
const words = (languages: readonly string[], nn: string, en: string): Words =>
  Object.fromEntries(languages.map((l) => [l, l === 'nn' ? nn : l === 'en' ? en : '']));

/** Ready questions, in the languages of the survey (English where the survey has it). */
export function standard(languages: readonly string[]): { title: string; q: Question }[] {
  const t = (nn: string, en: string) => words(languages, nn, en);
  const option = (id: string, nn: string, en: string, score?: number) => ({
    id,
    texts: { text: t(nn, en) },
    ...(score === undefined ? {} : { score }),
  });
  const q = (type: Question['type'], text: Words, rest: object) =>
    ({ id: 'NY', type, part: 'common', texts: { text }, ...rest }) as Question;
  const empty = t('', '');
  const rows = [{ id: 'r1', texts: { text: empty } }];
  return [
    {
      title: 'Ja, nei eller usikker',
      q: q('single', empty, {
        options: [
          option('ja', 'Ja', 'Yes'),
          option('nei', 'Nei', 'No'),
          option('usikker', 'Usikker', 'Not sure'),
        ],
      }),
    },
    {
      title: 'Ja, delvis, nei eller usikker, med risikopoeng',
      q: q('single', empty, {
        options: [
          option('ja', 'Ja', 'Yes', 0),
          option('delvis', 'Delvis', 'Partly', 1),
          option('nei', 'Nei', 'No', 2),
          option('usikker', 'Usikker', 'Not sure', 1),
        ],
      }),
    },
    {
      title: 'Kor ofte? (aldri til dagleg)',
      q: q('single', empty, {
        options: [
          option('aldri', 'Aldri', 'Never'),
          option('sjeldan', 'Sjeldan', 'Rarely'),
          option('veke', 'Kvar veke', 'Every week'),
          option('dag', 'Kvar dag', 'Every day'),
        ],
      }),
    },
    {
      title: 'Fleire val med «Anna» og «Ingen av desse»',
      q: q('multi', empty, {
        options: [
          option('a1', '', ''),
          option('a2', '', ''),
          option('anna', 'Anna', 'Other'),
          option('ingen', 'Ingen av desse', 'None of these'),
        ],
        exclusive_options: ['ingen'],
        free_text: { texts: FREE(languages), when: ['anna'] },
      }),
    },
    {
      title: 'Kor einig er du? (1–5)',
      q: q('scale', empty, {
        scale: {
          min: 1,
          max: 5,
          low: t('Heilt ueinig', 'Strongly disagree'),
          high: t('Heilt einig', 'Strongly agree'),
        },
        rows,
      }),
    },
    {
      title: 'Kor nøgd er du? (1–5)',
      q: q('scale', empty, {
        scale: {
          min: 1,
          max: 5,
          low: t('Svært misnøgd', 'Very dissatisfied'),
          high: t('Svært nøgd', 'Very satisfied'),
        },
        rows,
      }),
    },
    {
      title: 'Kor sannsynleg er det at du vil tilrå oss? (NPS 0–10)',
      q: q(
        'nps',
        t(
          'Kor sannsynleg er det at du vil tilrå oss til ein kollega?',
          'How likely are you to recommend us to a colleague?',
        ),
        {
          scale: {
            min: 0,
            max: 10,
            low: t('Lite sannsynleg', 'Not at all likely'),
            high: t('Svært sannsynleg', 'Extremely likely'),
          },
        },
      ),
    },
    {
      title: 'Noko meir du vil seie? (fritekst)',
      q: q(
        'text',
        t('Er det noko meir du vil seie?', 'Is there anything else you want to say?'),
        {},
      ),
    },
  ];
}

/** A question of another survey in the languages of this one: a text it lacks is written here. */
export function fitted(q: Question, languages: readonly string[]): Question {
  const fit = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(fit);
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      if (
        typeof o['nn'] === 'string' &&
        Object.keys(o).every((k) => ['nn', 'en', 'nb'].includes(k))
      )
        return Object.fromEntries(languages.map((l) => [l, typeof o[l] === 'string' ? o[l] : '']));
      return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, fit(x)]));
    }
    return v;
  };
  // A condition is no text, and stays as it is until the copies get their ids.
  const { visible_if, ...rest } = bare(q);
  const out = fit(rest) as Question;
  return visible_if === undefined ? out : { ...out, visible_if };
}

const answers = (q: Question) =>
  'options' in q
    ? q.options.map((o) => o.texts.text.nn || '…').join(' · ')
    : q.type === 'nps'
      ? 'Skala 0–10'
      : q.type === 'scale'
        ? `Skala ${q.scale.min}–${q.scale.max}`
        : 'Fritekst';

type From = 'standard' | 'skjema' | 'tekst';
export function Bank(p: {
  content: TemplateContent;
  languages: readonly Lang[];
  onPick: (questions: Question[]) => void;
  onClose: () => void;
}) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus(), []);
  // A guide for a conversation has questions of its own kind: nothing here fits it but another guide, or a text.
  const interview = p.content.audience === 'interview';
  const [from, setFrom] = useState<From>(interview ? 'skjema' : 'standard');
  return (
    <aside className="vk-skuff vk-bank" role="dialog" aria-modal="true" aria-labelledby="vk-bank">
      <header className="vk-skuff-topp">
        <h2 id="vk-bank">Hent spørsmål</h2>
        <button ref={close} type="button" className="iconbtn" aria-label="Lukk" onClick={p.onClose}>
          <Icon name="lukk" />
        </button>
      </header>
      <div className="vk-skuff-innhald">
        <Seg
          label="Kvar frå"
          value={from}
          options={[
            ...(interview ? [] : ([['standard', 'Ferdige']] as const)),
            ['skjema', interview ? 'Annan guide' : 'Anna skjema'],
            ['tekst', 'Lim inn'],
          ]}
          onChange={setFrom}
        />
        {from === 'standard' && (
          <ul className="vk-bank-liste">
            {standard(p.languages).map((s) => (
              <li key={s.title}>
                <button type="button" className="vk-bank-val" onClick={() => p.onPick([s.q])}>
                  <b>{s.title}</b>
                  <small>{answers(s.q)}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
        {from === 'skjema' && <AnnaSkjema {...p} interview={interview} />}
        {from === 'tekst' && <LimInn {...p} interview={interview} />}
      </div>
    </aside>
  );
}

function AnnaSkjema(p: {
  content: TemplateContent;
  languages: readonly Lang[];
  interview: boolean;
  onPick: (questions: Question[]) => void;
}) {
  const surveys = useQuery({
    queryKey: ['surveys'],
    queryFn: () => api<SurveySummary[]>('/api/admin/surveys'),
  });
  const others = (surveys.data ?? []).filter(
    (s) =>
      s.key !== p.content.key &&
      (s.audience === 'interview') === p.interview &&
      s.versions.some((v) => v.status === 'published'),
  );
  const [survey, setSurvey] = useState('');
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [headings, setHeadings] = useState(false);
  const chosen = others.find((s) => s.id === survey);
  const versionId = chosen?.versions.find((v) => v.status === 'published')?.id;
  const version = useQuery({
    queryKey: ['surveys', 'version', versionId],
    queryFn: () => api<EditorVersion>(`/api/admin/surveys/versions/${versionId}`),
    enabled: !!versionId,
  });
  const content = version.data?.content;
  const groups = content
    ? [
        ...sectionsOf(content).map((s, i) => ({
          title: s.title?.nn || `Seksjon ${i + 1}`,
          questions: s.questions,
        })),
        { title: 'Berre for leiarar', questions: leaderOf(content) },
      ]
        .map((g) => ({ ...g, questions: g.questions.filter((q) => !q.role && !q.identifier) }))
        .filter((g) => g.questions.length)
    : [];
  const all = groups.flatMap((g) => g.questions);
  const set = (ids: string[], on: boolean) => {
    const next = new Set(picked);
    for (const id of ids)
      if (on) next.add(id);
      else next.delete(id);
    setPicked(next);
  };
  const take = () => {
    const chosenOnes = groups.flatMap((g) => {
      const mine = g.questions.filter((q) => picked.has(q.id));
      return mine.map((q, i) => {
        const texts = uten(q.texts, 'section_title', 'section_text');
        const title =
          headings && i === 0 ? { section_title: g.questions[0]!.texts.section_title } : {};
        const opened = title.section_title ?? (headings && i === 0 ? { nn: g.title } : undefined);
        return fitted(
          { ...q, texts: { ...texts, ...(opened ? { section_title: opened } : {}) } },
          p.languages,
        );
      });
    });
    p.onPick(chosenOnes);
  };
  return (
    <>
      <label className="vk-felt">
        {p.interview ? 'Guide' : 'Skjema'}
        <select
          className="input"
          value={survey}
          onChange={(e) => {
            setSurvey(e.target.value);
            setPicked(new Set());
          }}
        >
          <option value="">{p.interview ? 'Vel ein guide' : 'Vel eit skjema'}</option>
          {others.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title ?? s.key}
            </option>
          ))}
        </select>
      </label>
      {surveys.data && !others.length && (
        <p className="vk-dempa">Det finst ingen andre publiserte å hente frå enno.</p>
      )}
      {chosen && !version.data && <p role="status">Hentar spørsmåla …</p>}
      {groups.map((g) => {
        const ids = g.questions.map((q) => q.id);
        const every = ids.every((id) => picked.has(id));
        return (
          <fieldset key={g.title} className="vk-bank-gruppe">
            <legend>
              <label className="vk-sjekk">
                <input
                  type="checkbox"
                  checked={every}
                  onChange={(e) => set(ids, e.target.checked)}
                />
                <b>{g.title}</b>
              </label>
            </legend>
            {g.questions.map((q) => (
              <label key={q.id} className="vk-bank-val med-kryss">
                <input
                  type="checkbox"
                  checked={picked.has(q.id)}
                  onChange={(e) => set([q.id], e.target.checked)}
                />
                <span>
                  <b>
                    {q.id}: {q.texts.text.nn || 'Utan tekst'}
                  </b>
                  <small>{answers(q)}</small>
                </span>
              </label>
            ))}
          </fieldset>
        );
      })}
      {all.length > 0 && (
        <footer className="vk-bank-fot">
          <button type="button" className="btn primary" disabled={!picked.size} onClick={take}>
            {picked.size ? `Hent ${picked.size} spørsmål` : 'Kryss av for spørsmåla'}
          </button>
          <label className="vk-sjekk">
            <input
              type="checkbox"
              checked={headings}
              onChange={(e) => setHeadings(e.target.checked)}
            />
            Ta med seksjonane
          </label>
          <small className="vk-hint">
            Kopiane er nye spørsmål, så svara blir ikkje samanlikna med det andre skjemaet. Vilkår
            mellom spørsmål du hentar saman, følgjer med.
          </small>
        </footer>
      )}
    </>
  );
}

const KIND: Record<Question['type'], string> = {
  single: 'Eitt val',
  multi: 'Fleire val',
  scale: 'Skala',
  nps: 'NPS',
  text: 'Tekst',
};
const EXAMPLE = `Har de backup av filene?
Ja
Nei
Veit ikkje

Kva brukar du kvar dag? (fleire val)
E-post
Teams
Anna: …

Kor nøgd er du med IT-hjelpa? (1–5)`;

function LimInn(p: {
  content: TemplateContent;
  languages: readonly Lang[];
  interview: boolean;
  onPick: (questions: Question[]) => void;
}) {
  // Kept in the tab until it is put in: closing the panel does not throw it away.
  const draft = useFormDraft(`lim:${p.content.key}`, { raw: '' }, false);
  const raw = draft.value.raw;
  const read = readPasted(raw);
  // A guide has free text only: what stood under a question is its guidance for the one who asks.
  const questions: Question[] = p.interview
    ? read.map((r, i) => ({
        id: `L${i + 1}`,
        type: 'text',
        part: 'common',
        texts: {
          text: { nn: r.text },
          ...(r.section ? { section_title: { nn: r.section } } : {}),
          ...(r.answers.length ? { help: { nn: r.answers.join('\n') } } : {}),
        },
      }))
    : pastedQuestions(read, p.languages);
  return (
    <>
      <label className="vk-felt">
        Spørsmåla dine
        <textarea
          className="input vk-lim"
          rows={9}
          value={raw}
          placeholder={EXAMPLE}
          onChange={(e) => draft.field('raw')(e.target.value)}
        />
      </label>
      <small className="vk-hint">
        Lim inn frå Word, e-post eller Excel. Tom linje mellom spørsmåla, svara under. «(fleire
        val)» og «(1–5)» etter spørsmålet seier kva type det er.
      </small>
      {questions.length > 0 && (
        <>
          <ol className="vk-lim-liste" aria-label="Slik blir det">
            {questions.map((q) => (
              <li key={q.id}>
                {q.texts.section_title && (
                  <p className="vk-lim-seksjon">Seksjon: {q.texts.section_title.nn}</p>
                )}
                <span className="chip">{KIND[q.type]}</span> <b>{q.texts.text.nn || '…'}</b>
                {(q.type !== 'text' || q.texts.help) && (
                  <small>{q.type === 'text' ? q.texts.help?.nn : answers(q)}</small>
                )}
              </li>
            ))}
          </ol>
          <footer className="vk-bank-fot">
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                draft.finish();
                p.onPick(questions);
              }}
            >
              Legg inn {questions.length} spørsmål
            </button>
            <small className="vk-hint">Du kan endre alt etterpå.</small>
          </footer>
        </>
      )}
    </>
  );
}
