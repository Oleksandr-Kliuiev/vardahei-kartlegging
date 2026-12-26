// Live phone preview in the survey workshop (1.46, 2.15): the real runner preview in a frame. The draft
// is posted as it is (same origin only); the phone follows the question chosen on the trail
// (`varde:forhand-ga`) and tells where it is when someone answers in it (`varde:forhand-her`).
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.js';
import { useModal } from './widgets.js';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';

// On narrow workshop layouts the phone is an overlay. The same iframe stays
// mounted when the layout changes, keeping answers and the current question.
function usePhoneDialog(open: boolean, setOpen: (open: boolean) => void) {
  const opener = useRef<HTMLElement | null>(null);
  useModal(open, opener, '.vk > :not(.vk-flate), .vk-flate > :not(.vk-telefon)');
  useEffect(() => {
    if (!open) return;
    const close = document.querySelector<HTMLButtonElement>('.vk-telefon-lukk');
    const frame = document.querySelector<HTMLIFrameElement>('.vk-telefon iframe');
    const button = document.querySelector<HTMLElement>('.vk-telefonknapp');
    opener.current = button;
    close?.focus();
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    // Key events do not bubble across the same-origin preview frame.
    const listen = () => frame?.contentWindow?.addEventListener('keydown', key);
    listen();
    frame?.addEventListener('load', listen);
    const resize =
      typeof ResizeObserver === 'function' && button
        ? new ResizeObserver(() => {
            if (!button.getClientRects().length) setOpen(false);
          })
        : null;
    if (button) resize?.observe(button);
    return () => {
      frame?.removeEventListener('load', listen);
      frame?.contentWindow?.removeEventListener('keydown', key);
      resize?.disconnect();
    };
  }, [open, setOpen]);
}

export function focusEditor() {
  const area = document.querySelector<HTMLElement>('.vk-redigering-flate');
  area?.scrollTo?.({ top: 0 });
  if (area && window.matchMedia?.('(max-width: 640px)').matches) {
    area.focus({ preventScroll: true });
    area.scrollIntoView?.({ block: 'start' });
  }
}

export function BackToTrail() {
  return (
    <button
      className="btn sm vk-til-sti"
      type="button"
      onClick={() => {
        const row =
          document.querySelector<HTMLElement>('.vk-sti [aria-current="true"]') ??
          document.querySelector<HTMLElement>('.vk-sti input');
        row?.focus();
        row?.scrollIntoView?.({ block: 'center' });
      }}
    >
      Til spørsmålslista
    </button>
  );
}

export function WorkshopPhone({
  open,
  setOpen,
  ...props
}: Parameters<typeof PhonePreview>[0] & { open: boolean; setOpen: (value: boolean) => void }) {
  usePhoneDialog(open, setOpen);
  return (
    <div
      className="vk-telefon"
      role={open ? 'dialog' : undefined}
      aria-modal={open || undefined}
      aria-label={open ? 'Telefon' : undefined}
    >
      {open && (
        <button
          type="button"
          className="iconbtn vk-telefon-lukk"
          aria-label="Lukk telefonen"
          onClick={() => setOpen(false)}
        >
          <Icon name="lukk" small />
        </button>
      )}
      <PhonePreview {...props} />
    </div>
  );
}

/** How long the phone takes to answer, in ms; a press in it comes later than that. */
const REPLY = 400;

export function PhonePreview({
  id,
  content,
  at,
  note,
  ask = 0,
  onHere,
}: {
  id: string;
  content: TemplateContent;
  /** A question id, or `:intro`, `:leiar` and `:slutt`. */
  at?: string;
  /** Counts the choices on the trail, so a click on the chosen question brings the phone back to it. */
  ask?: number;
  /** The condition in words, shown when the current answers hide the question. */
  note?: string;
  onHere?: (at: string) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const heard = useRef<string | null>(null);
  // The spot asked for last: the phone confirming it is no move of its own (a section asks for its
  // first question, and the trail must stay on the section).
  const asked = useRef<{ at: string; when: number } | null>(null);
  const here = useRef(onHere);
  here.current = onHere;
  const posted = useRef<TemplateContent | null>(null);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow) return;
      const m = e.data as { type?: unknown; at?: unknown; redrafted?: unknown } | null;
      if (m?.type === 'varde:forhand-klar') setReady(true);
      else if (m?.type === 'varde:forhand-her' && typeof m.at === 'string') {
        heard.current = m.at;
        // The draft changed under it, nobody went anywhere: the workshop stays where it is.
        if (m.redrafted) return;
        // An answer to a spot it cannot show (the leader part before any role leads to it) is no move either:
        // the workshop stays at what was chosen on the trail (2.44).
        const reply = asked.current && Date.now() - asked.current.when < REPLY;
        if (!reply && m.at !== asked.current?.at) here.current?.(m.at);
        asked.current = null;
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  useEffect(() => setReady(false), [id]);
  const post = (data: object) => frame.current?.contentWindow?.postMessage(data, location.origin);
  // The draft first, then the question: a question added a moment ago exists in the phone only after it.
  // The phone already shows what it just reported, so asking for that again would only fight its own step.
  // An edited question with a condition is asked for all the same: the phone says the condition in words.
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      const edited = posted.current !== content;
      posted.current = content;
      post({ type: 'varde:forhand-innhald', content });
      if (at && (at !== heard.current || (edited && note))) {
        asked.current = { at, when: Date.now() };
        post({ type: 'varde:forhand-ga', to: at, ...(note ? { note } : {}) });
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [content, at, ask, ready]);
  return (
    <aside className="telefon-wrap" aria-label="Førehandsvising på telefon">
      <div className="telefon">
        <iframe
          key={id}
          ref={frame}
          title="Førehandsvising på telefon"
          src={`/r?preview=${encodeURIComponent(id)}`}
        />
      </div>
      <small>
        Telefonen viser det valde spørsmålet. Svar i han for å prøve vilkåra. Ingen svar blir lagra.
      </small>
    </aside>
  );
}
