// The panel of each kind of work (2.35); one file of its own, fetched when the first is opened.
import type { Work } from './arbeid.js';
import { KundeIRundenPanel } from './arbeid-kunde.js';
import { FristPanel, MeldingPanel } from './arbeid-runde.js';
import { RapportPanel } from './arbeid-rapport.js';
import { StartPanel } from './arbeid-start.js';
import { TiltakPanel } from './arbeid-tiltak.js';
import './arbeid.css';

export default function ArbeidPanel(work: Work) {
  const { job } = work;
  if (job.type === 'message') return <MeldingPanel {...work} job={job} />;
  if (job.type === 'deadline') return <FristPanel {...work} job={job} />;
  if (job.type === 'client') return <KundeIRundenPanel {...work} job={job} />;
  if (job.type === 'measure') return <TiltakPanel {...work} job={job} />;
  if (job.type === 'report') return <RapportPanel {...work} job={job} />;
  return <StartPanel {...work} job={job} />;
}
