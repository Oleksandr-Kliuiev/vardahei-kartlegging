// «Skjema og lister» (2.36, the portal concept of 23.12): everything that is made once and used again — surveys,
// guides for conversations, check lists, the rules and measures behind the findings, and (2.46) templates of reports. One heading for all,
// with the button of the one on the screen; each has its own address.
import type { ReactNode } from 'react';
import { useTitle } from './nav.js';
import { Faner } from './widgets.js';
import './bibliotek.css';

export const DELAR = [
  ['/admin/surveys', 'Skjema'],
  ['/admin/surveys/guidar', 'Samtaleguidar'],
  ['/admin/surveys/sjekklister', 'Sjekklister'],
  ['/admin/surveys/funn', 'Funn og tiltak'],
  ['/admin/surveys/malar', 'Rapportmalar'],
] as const;

export function Bibliotek({
  current,
  title,
  action,
  children,
}: {
  current: (typeof DELAR)[number][0];
  /** The tab title, when it says more than the name of the part. */
  title?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  useTitle(title ?? DELAR.find(([to]) => to === current)![1]);
  return (
    <>
      <div className="sidetittel kundar-topp">
        <h1>Skjema og lister</h1>
        {action && <div className="bib-topp-handlingar">{action}</div>}
      </div>
      <Faner label="Skjema og lister" items={DELAR} current={current} look="seg" />
      {children}
    </>
  );
}
