import { longDate } from './overview.js';
/** Readable text for the journal rows (what happened, to what, when) instead of raw keys and UUIDs. */
const WHAT: Record<string, string> = {
  'rounds.create': 'Runde oppretta',
  'rounds.launch': 'Runde oppretta med kundar',
  'rounds.version': 'Versjon for runden endra',
  'rounds.release': 'Tala publiserte',
  'rounds.client.sent': 'Merkt som sendt',
  'rounds.client.unsent': 'Merket «sendt» teke bort',
  'rounds.open': 'Runde opna',
  'rounds.close': 'Runde avslutta',
  'rounds.client.add': 'Kunde lagt til i runden',
  'rounds.client.open': 'Kunde opna for svar',
  'rounds.client.close': 'Kunde stengd',
  'rounds.client.deadline': 'Frist endra',
  'rounds.code.issue': 'Lenkje laga',
  'rounds.code.reissue': 'Ny lenkje laga, den gamle sluttar å verke',
  'rounds.code.revoke': 'Lenkje trekt attende',
  'clients.create': 'Kunde oppretta',
  'clients.update': 'Kunde endra',
  'clients.delete': 'Kunde sletta',
  'privacy.release.auto': 'Tala publiserte automatisk då runden vart avslutta',
  'privacy.release.manual': 'Tala publiserte for hand',
  'privacy.rows': 'Svarrader lesne',
  'privacy.json': 'Samla tal lesne',
  'privacy.participants': 'Deltakarar lesne',
  'leader.read': 'Leiarsvar lesne',
  'report.client': 'Rapport til kunden opna',
  'exports.archive': 'Arkiv lasta ned',
  'exports.master_analyse': 'Analysefil eksportert',
  'archive.restore': 'Arkiv lese inn att',
  'retention.forget': 'Svar sletta',
  'retention.forget.preview': 'Førehandsvising av sletting',
  'retention.handover': 'Full utlevering av kundedata',
  'retention.run': 'Automatisk opprydding køyrd',
  'surveys.publish': 'Skjema publisert',
  'surveys.create': 'Skjema oppretta',
  'surveys.draft': 'Nytt utkast',
  'surveys.save': 'Utkast lagra',
  'surveys.trash': 'Utkast lagt i papirkorga',
  'surveys.restore': 'Utkast henta attende frå papirkorga',
  'surveys.rename': 'Skjema fekk nytt namn',
  'surveys.delete': 'Skjema sletta',
  'surveys.purge': 'Utkast sletta for godt',
  'surveys.editor_metrics': 'Bruk av verkstaden lagra',
  'surveys.frozen_change': 'Fast spørsmål endra',
  'surveys.comment': 'Kommentar skriven',
  'surveys.comment.resolve': 'Kommentar løyst eller opna att',
  'surveys.translation.nn': 'Korrektur på nynorsk godkjend',
  'surveys.translation.en': 'Engelsk omsetjing godkjend',
  'surveys.translation.nb': 'Bokmål godkjend',
  'settings.update': 'Innstillingar endra',
  'settings.sprak': 'Ord og vurdering endra',
  'settings.visning': 'Eiga visning endra (poeng eller ord)',
  'findings.rule_action': 'Tiltak kopla til regel',
  'findings.client_text': 'Tekst til kunden endra for ein regel',
  'findings.action.create': 'Tiltak oppretta',
  'seminars.contact.update': 'Kontakt endra',
  'seminars.contact.confirm': 'Kontakt stadfesta',
  'seminars.code.reissue': 'Ny lenkje til påmelding',
  'seminars.presenter.issue': 'Lenkje til storskjermen laga',
  'seminars.presenter.revoke': 'Lenkje til storskjermen trekt attende',
  'seminars.live.create': 'Live-spørsmål oppretta',
  'seminars.live.remove': 'Live-spørsmål fjerna',
  'seminars.rounds.before': 'Undersøking før seminaret kopla',
  'insight.document.read': 'Dokument lese',
  'insight.document.add': 'Dokument lagt til',
  'insight.document.delete': 'Dokument sletta',
  'insight.highlight.create': 'Funn lagt i rapporten',
  'insight.highlight.delete': 'Funn teke ut av rapporten',
  'insight.report.draft': 'Forslag til rapport skrive',
  'insight.report.approve': 'Kommentar i rapport godkjend',
  'insight.report.read': 'Rapport lesen gjennom',
  'insight.report.export': 'Rapport lagra som PDF',
  'insight.report.print': 'Rapport henta for utskrift',
  'insight.report.image': 'Bilete lagt til i rapport',
  'insight.deck.create': 'Presentasjon oppretta',
  'insight.deck.delete': 'Presentasjon sletta',
  'report.template.create': 'Rapportmal oppretta',
  'report.template.save': 'Rapportmal endra',
  'report.template.delete': 'Rapportmal sletta',
  'insight.report.new': 'Ny kunderapport starta',
  'insight.report.back': 'Førre kunderapport henta fram att',
  'insight.report.sent': 'Samla kunderapport merkt som sendt',
  'insight.report.unsent': 'Sendt-merke på kunderapporten angra',
  'tech.review.create': 'Teknisk gjennomgang oppretta',
  'tech.review.done': 'Teknisk gjennomgang merkt som ferdig',
  'tech.review.reopen': 'Teknisk gjennomgang opna att',
  'tech.review.delete': 'Teknisk gjennomgang sletta',
  'tech.finding.delete': 'Funn i teknisk gjennomgang sletta',
  'tech.list.create': 'Sjekkliste oppretta',
  'tech.list.save': 'Sjekkliste endra',
  'tech.list.delete': 'Sjekkliste sletta',
  'activity.add': 'Aktivitet lagt til i opplegget',
  'activity.delete': 'Aktivitet teken ut av opplegget',
  'plan.save': 'Avtalen om tiltaksplanen endra',
  'plan.fill': 'Tiltak henta inn i tiltaksplanen',
  'plan.measures': 'Tiltak lagde i rapport og plan',
  'plan.print': 'Tiltaksplan henta for utskrift',
  'plan.action.create': 'Tiltak lagt til i planen',
  'plan.action.status': 'Status på eit tiltak endra',
  'plan.action.delete': 'Tiltak sletta frå planen',
  'interviews.round.create': 'Samtalerunde oppretta',
  'interviews.round.clients': 'Fleire kundar i samtalerunden',
  'interviews.round.rename': 'Samtalerunde fekk nytt namn',
  'interviews.round.close': 'Samtalerunde avslutta',
  'interviews.round.reopen': 'Samtalerunde opna att',
  'interviews.round.delete': 'Samtalerunde sletta',
  'interviews.delete': 'Samtale sletta',
  'interviews.start': 'Samtale starta',
  'interviews.client': 'Samtale flytta til annan kunde',
  'interviews.done': 'Samtale fullført',
  'interviews.referat.sent': 'Samtalereferat merkt som sendt',
  'interviews.referat.unsent': 'Sendt-merke på samtalereferatet angra',
  'interviews.reopen': 'Samtale opna for endring',
  'interviews.export': 'Samtalar eksporterte til CSV',
  'interviews.referat': 'Referat av samtale opna',
  'interviews.action.status': 'Tiltak frå samtale endra',
  'break_glass.login': 'Nødtilgang brukt',
  'break_glass.enabled': 'Nødtilgang slått på',
  'break_glass.closed': 'Nødtilgang stengd',
  'break_glass.rejected': 'Nødtilgang avvist',
  'break_glass.login_failed': 'Mislukka nødinnlogging',
  'findings.status': 'Funn endra',
  'findings.rule_version': 'Regel for funn endra',
  'seminars.create': 'Seminar oppretta',
  'seminars.update': 'Seminar endra',
  'seminars.invitation': 'Invitasjon henta',
  'seminars.rounds.after': 'Undersøking etter seminaret oppretta',
  'seminars.registration.remove': 'Påmelding fjerna',
  'seminars.material.add': 'Materiell lagt til',
  'seminars.material.remove': 'Materiell fjerna',
  'clients.archive': 'Kunde arkivert',
  'clients.unarchive': 'Kunde henta attende frå arkivet',
  'rounds.remove': 'Runde sletta',
  'rounds.rename': 'Runde fekk nytt namn',
  'rounds.client.remove': 'Kunde teken ut av runden',
  'seminars.contact.create': 'Kontakt lagt til',
  'seminars.delete': 'Seminar sletta',
  'cutover.archive': 'Arkivet frå kartlegging registrert',
  'cutover.report-date': 'Rapportdato for arkivet sett',
  'cutover.archive-deleted': 'Arkivet frå kartlegging sletta',
  'cutover.archive-restored': 'Arkivet frå kartlegging henta attende',
};

export function auditWhat(what: string): string {
  return WHAT[what] ?? what;
}

/** The name people read: the sign-in name from the API, «Systemet» for jobs, the operator for break-glass. */
export function auditWho(who: string, name?: string): string {
  if (who === 'system') return 'Systemet';
  if (who.startsWith('break-glass:')) return `${who.slice(12)} (nødtilgang)`;
  return name ?? who;
}

/** The day of an entry as the heading over it: «I dag», «I går», «Måndag 12. oktober». */
export function auditDay(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Utan dag';
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ago = Math.round((start(now) - start(d)) / 86_400_000);
  if (ago === 0) return 'I dag';
  if (ago === 1) return 'I går';
  const day = `${WEEKDAYS[d.getDay()]} ${longDate(d)}`;
  return day[0]!.toUpperCase() + day.slice(1);
}
const WEEKDAYS = ['søndag', 'måndag', 'tysdag', 'onsdag', 'torsdag', 'fredag', 'laurdag'];

export interface TargetNames {
  rounds: { id: string; name: string; round_clients: { id: string; client: { name: string } }[] }[];
  clients?: { id: string; name: string }[];
}

/** `round:<uuid>` becomes the round name, `round_client:<uuid>` becomes «client · round». */
export function auditTarget(target: string | null, names: TargetNames): string {
  if (!target) return '';
  const [kind, id = ''] = target.split(':');
  if (kind === 'round') {
    const round = names.rounds.find((r) => r.id === id);
    return round ? `Runde ${round.name}` : 'Runde';
  }
  if (kind === 'round_client') {
    for (const round of names.rounds) {
      const rc = round.round_clients.find((c) => c.id === id);
      if (rc) return `${rc.client.name} · ${round.name}`;
    }
    return 'Kunde i runde';
  }
  if (kind === 'client') return names.clients?.find((c) => c.id === id)?.name ?? 'Kunde';
  const plain: Record<string, string> = {
    seminar: 'Seminar',
    template_version: 'Skjema',
    contact: 'Kontakt',
    contacts: 'Kontaktar',
    survey_template: 'Skjema',
    interview: 'Samtale',
    interview_round: 'Samtalerunde',
    finding: 'Funn',
    finding_rule: 'Regel for funn',
    rule: 'Regel for funn',
    action: 'Tiltak',
    document: 'Dokument',
    check_list: 'Sjekkliste',
    report_template: 'Mal',
    app_setting: 'Innstillingar',
    'cutover-archive': 'Arkivet frå kartlegging',
  };
  return plain[kind ?? ''] ?? target.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, '…');
}
