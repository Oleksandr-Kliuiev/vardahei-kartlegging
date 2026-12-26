// «Lim inn tekst» (2.44): questions written in Word, an e-mail or a sheet become questions here. Nobody has to learn a
// format: a question is the first line of a paragraph or a line that ends with «?», what follows it are its answers.
// Numbers and bullets are taken off; «(fleire val)» and «(1–5)» after a question say what kind it is.
import type { Question } from '../../../packages/schema/src/template/question.js';
import { newQuestion, type Lang, type QuestionType } from './verkstad-model.js';
import { FREE } from './verkstad-tillegg.js';
import { uten } from './uten.js';

export const MAX_PASTED = 200;
export interface Pasted {
  type: QuestionType;
  text: string;
  answers: string[];
  required: boolean;
  /** The heading over it: it opens a section. */
  section?: string;
  scale?: { min: number; max: number };
  /** The answer that asks for more in words («Anna: …»). */
  opens?: number;
}

const BULLET = /^\s*(?:[-–—*•·▪◦○●□☐❏✓]|o(?=\s)|\(?[a-zæøå][.)](?=\s)|\[\s?\])\s*/iu;
const NUMBER = /^\s*(?:spørsmål\s+)?\(?\d{1,3}[.):](?=\s|\S)\s*/iu;
const MANY =
  /\(?\s*(?:(?:vel|kryss av|du kan velje)\s+)?(?:gjerne\s+)?fleire(?:\s+(?:val|svar|kryss|moglege))?\s*\)?\s*$/iu;
const RANGE = /\(?\s*(?:skala\s*)?(\d{1,2})\s*(?:[-–—]|til)\s*(\d{1,2})\s*\)?\s*$/iu;
const OTHER = /^(anna|annet|anna ting|andre|other)\b[\s:.…_-]*(\(.*\))?$/iu;
const BOX = /^\s*(?:[□☐❏]|\[\s?\])/u;

/** One question from its first line; the marks at its end are read and taken off. */
function head(line: string): Pasted {
  let text = line.replace(NUMBER, '').trim();
  let required = false;
  if (/\*$/.test(text)) {
    required = true;
    text = text.slice(0, -1).trim();
  }
  const many = MANY.exec(text);
  const range = RANGE.exec(text);
  if (many && many.index > 0 && /\(|\?\s*$/.test(text.slice(many.index - 1)))
    return {
      type: 'multi',
      text: text.slice(0, many.index).trim(),
      answers: [],
      required,
    };
  if (range && range.index > 0) {
    const [min, max] = [Number(range[1]), Number(range[2])];
    if (max > min && max - min <= 10 && min <= 1)
      return {
        type: min === 0 && max === 10 ? 'nps' : 'scale',
        text: text.slice(0, range.index).trim(),
        answers: [],
        required,
        scale: { min, max },
      };
  }
  return { type: 'text', text, answers: [], required };
}

const isQuestion = (line: string, text: string) =>
  !BULLET.test(line) &&
  (NUMBER.test(line) || /\?\s*(\([^)]*\))?\s*\*?$/.test(text) || RANGE.test(text));
/** After a blank line: a bullet is an answer, and so is the first line under a question that waits for one. */
const answering = (line: string, open: Pasted) =>
  BULLET.test(line) || (open.text.endsWith('?') && !open.answers.length);

export function readPasted(raw: string): Pasted[] {
  // A sheet pasted from Excel: the question in the first column, its answers beside it.
  const lines = raw
    .replace(/\u00a0/g, ' ')
    .split(/\r?\n/)
    .flatMap((l) =>
      l.includes('\t')
        ? [
            '',
            ...l
              .split('\t')
              .map((x) => x.trim())
              .filter(Boolean),
          ]
        : [l],
    );
  const out: Pasted[] = [];
  let section: string | undefined;
  let open: Pasted | null = null;
  let gap = true;
  const start = (line: string) => {
    open = head(line);
    if (section !== undefined) open.section = section;
    section = undefined;
    out.push(open);
  };
  lines.forEach((line) => {
    const text = line.trim();
    if (!text) {
      gap = true;
      return;
    }
    const heading =
      /^#+\s/.test(text) ||
      (gap && !BULLET.test(line) && !NUMBER.test(line) && /:$/.test(text) && text.length < 80) ||
      (gap && /^(del|seksjon|tema)\s+\d+\b/i.test(text));
    if (heading) {
      section = text
        .replace(/^#+\s*/, '')
        .replace(/:$/, '')
        .trim();
      open = null;
    } else if (open === null || isQuestion(line, text) || (gap && !answering(line, open)))
      start(line);
    else {
      const q: Pasted = open;
      const answer = text.replace(BULLET, '').trim();
      if (!answer) return;
      if (OTHER.test(answer)) {
        q.opens = q.answers.length;
        q.answers.push(answer.replace(/[\s:.…_-]+$/u, '').replace(/\s*\(.*\)$/, ''));
      } else q.answers.push(answer);
      if (BOX.test(line) && q.type === 'text') q.type = 'multi';
    }
    gap = false;
  });
  return out.slice(0, MAX_PASTED).map((q) => ({
    ...q,
    // One line under a question is no choice between answers; it is left as an answer to look at.
    type: q.type === 'text' && q.answers.length ? 'single' : q.type,
  }));
}

/** The questions as the survey stores them; the ids are given when they are put in. */
export function pastedQuestions(list: readonly Pasted[], languages: readonly Lang[]): Question[] {
  const nn = (text: string) => ({
    ...Object.fromEntries(languages.map((l) => [l, ''])),
    nn: text,
  });
  return list.map((p, i): Question => {
    const q = newQuestion(p.type, `L${i + 1}`, languages);
    q.texts = { text: nn(p.text), ...(p.section ? { section_title: nn(p.section) } : {}) };
    if (p.required) q.required = true;
    if (q.type === 'text') {
      return uten(q, 'single_line', 'max_length');
    }
    if (q.type === 'scale') {
      if (p.scale) q.scale = { ...q.scale, ...p.scale };
      // Lines under a scale are what is rated, one row each; two of them may as well be its ends.
      if (p.answers.length === 2)
        q.scale = { ...q.scale, low: nn(p.answers[0]!), high: nn(p.answers[1]!) };
      else if (p.answers.length)
        q.rows = p.answers.map((a, n) => ({ id: `r${n + 1}`, texts: { text: nn(a) } }));
      return q;
    }
    if (q.type === 'nps') {
      if (p.answers.length === 2)
        q.scale = { ...q.scale, low: nn(p.answers[0]!), high: nn(p.answers[1]!) };
      return q;
    }
    if (p.answers.length)
      q.options = p.answers.map((a, n) => ({ id: `a${n + 1}`, texts: { text: nn(a) } }));
    if (p.opens !== undefined) q.free_text = { texts: FREE(languages), when: [`a${p.opens + 1}`] };
    return q;
  });
}
