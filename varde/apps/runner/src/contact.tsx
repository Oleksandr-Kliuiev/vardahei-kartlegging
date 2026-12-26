// Contact card of Vardahei IT. The finish screen shows the template's intro.contact; the state
// screens (broken, closed or replaced link, no network) have no template, so they show
// VARDAHEI_CONTACT, which equals intro.contact of every seed template (test/contact.test.tsx).
import { useEffect, useState } from 'preact/hooks';
import type { TemplateContent } from '@varde/schema/template/template';
import type { Lang } from '@varde/schema/template/texts';
import { animate, ease } from '@varde/ui/motion';
import { text, ui } from './i18n/ui.js';

export type Contact = TemplateContent['intro']['contact'];

export const VARDAHEI_CONTACT: Contact = {
  name: 'Vardahei IT',
  phone: '+47 930 94 567',
  email: 'post@vardahei.no',
  hours: { nn: 'Måndag til fredag 08–16', en: 'Monday to Friday 08–16' },
};

function CopyRow({
  value,
  href,
  lang,
  field,
}: {
  value: string;
  /** Calls or writes from the phone they hold; «Kopier» is for everybody else. */
  href: string;
  lang: Lang;
  field: 'copyPhone' | 'copyEmail';
}) {
  const [state, setState] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (state !== 'copied') return;
    const timeout = setTimeout(() => setState('idle'), 1600);
    return () => clearTimeout(timeout);
  }, [state]);
  async function copy(button: HTMLButtonElement) {
    setState('copying');
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      setState('failed');
      return;
    }
    setState('copied');
    void animate(button, [{ transform: 'scale(.92)' }, { transform: 'none' }], {
      duration: 420,
      easing: ease.sprett,
    });
  }
  return (
    <>
      <div class="kontakt-rad">
        <a class="tnum" href={href}>
          {value}
        </a>
        <button
          type="button"
          class="btn sm"
          aria-label={ui(lang, field)}
          disabled={state === 'copying'}
          onClick={(e) => void copy(e.currentTarget)}
        >
          {ui(lang, state === 'copied' ? 'kopiert' : 'kopier')}
        </button>
      </div>
      <span role="status" class="muted">
        {state === 'failed' ? (
          ui(lang, 'manualCopy')
        ) : state === 'copied' ? (
          <span class="sr-only">{ui(lang, 'kopiert')}</span>
        ) : null}
      </span>
    </>
  );
}

export function ContactCard({ contact, lang }: { contact: Contact; lang: Lang }) {
  return (
    <section class="kontakt anim">
      <h2>{ui(lang, 'kontakt')}</h2>
      <div class="kontakt-rad">
        <b>{contact.name}</b>
      </div>
      <CopyRow
        field="copyPhone"
        value={contact.phone}
        href={`tel:${contact.phone.replace(/[^+\d]/g, '')}`}
        lang={lang}
      />
      <CopyRow
        field="copyEmail"
        value={contact.email}
        href={`mailto:${contact.email}`}
        lang={lang}
      />
      <small class="muted">{text(contact.hours, lang)}</small>
    </section>
  );
}
