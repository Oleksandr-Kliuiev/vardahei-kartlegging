// What a client reads about a survey finding (2.41): what it means and what we advise. The rule's own
// `action_text` is a note to Vardahei («Sjekk i Entra kven som manglar MFA») and stays that. No number stands
// here: the finding has its own. Words of one's own take the place of these (client-text.ts), rule by rule.
export interface Two {
  nn: string;
  en: string;
}
export interface ClientText {
  /** One of the report's areas (report-input.ts `OMR`), or a name of its own. */
  area: string;
  action: Two;
  why: Two;
}
const t = (area: string, action: Two, why: Two): ClientText => ({ area, action, why });
const KI = 'Kunstig intelligens';

export const STANDARD: Readonly<Record<string, ClientText>> = {
  'tryggleik.f3': t(
    'folk',
    {
      nn: 'Leiaren tek opp IT-tryggleik på eit møte, og det blir fast tema éin gong i kvartalet.',
      en: 'The leader raises IT security at a meeting, and it becomes a regular topic once a quarter.',
    },
    {
      nn: 'Folk legg vekt på det leiaren snakkar om. Når IT-tryggleik er eit fast tema, blir det lettare å spørje og å melde frå.',
      en: 'People care about what their leader talks about. When IT security is a regular topic, it is easier to ask and to speak up.',
    },
  ),
  'tryggleik.f5': t(
    'backup',
    {
      nn: 'Skriv ein kort rutine for dataangrep: kople PC-en frå nettet, ring Vardahei IT, og la maskina stå på. Gå gjennom rutinen på eit møte.',
      en: 'Write a short procedure for cyberattacks: disconnect the PC from the network, call Vardahei IT and leave the machine on. Go through it at a meeting.',
    },
    {
      nn: 'Eit angrep kan spreie seg frå éin PC til heile nettet på kort tid. Dei første minutta avgjer mykje, og då må alle vite kva dei skal gjere.',
      en: 'An attack can spread from one PC to the whole network in a short time. The first minutes matter, so everybody must know what to do.',
    },
  ),
  'tryggleik.f6': t(
    'backup',
    {
      nn: 'Lag ein beredskapsplan på éi side saman med oss: kven gjer kva, og i kva rekkjefølgje.',
      en: 'Make a one-page contingency plan together with us: who does what, and in which order.',
    },
    {
      nn: 'Etter ei alvorleg hending tel kvar time. Med ein plan veit alle kva som må i gang att først, og kven som har ansvaret.',
      en: 'After a serious incident every hour counts. With a plan everybody knows what must be running first, and who is responsible.',
    },
  ),
  'tryggleik.f7': t(
    'innlogging',
    {
      nn: 'Ta i bruk ein passordhandterar, og hald ein kort gjennomgang for alle.',
      en: 'Start using a password manager, and hold a short walkthrough for everybody.',
    },
    {
      nn: 'Dei tilsette ser sjølve at passordvanane kan bli betre. Då er tida rett for å gjere det enkelt å gjere rett.',
      en: 'The employees see for themselves that their password habits can improve. That makes it a good time to make the right thing easy.',
    },
  ),
  'tryggleik.f8': t(
    'innlogging',
    {
      nn: 'Ta i bruk ein passordhandterar, og byt til eit nytt og unikt passord på jobb-e-posten først.',
      en: 'Start using a password manager, and change to a new and unique password for work email first.',
    },
    {
      nn: 'Blir eit passord lekt frå éi teneste, prøver svindlarar det same passordet andre stader. Då kan eitt passord på avvegar opne fleire system hos dykk.',
      en: 'When a password leaks from one service, criminals try the same password elsewhere. One lost password can then open several of your systems.',
    },
  ),
  'tryggleik.f9': t(
    'innlogging',
    {
      nn: 'Prøv ein passordhandterar med to eller tre personar først, og ta han så i bruk for alle.',
      en: 'Try a password manager with two or three people first, and then introduce it for everybody.',
    },
    {
      nn: 'Ein passordhandterar lagar og hugsar eit eige passord for kvar teneste. Utan han endar mange med korte passord, eller med det same passordet fleire stader.',
      en: 'A password manager creates and remembers a separate password for each service. Without one, many people end up with short passwords or the same password in several places.',
    },
  ),
  'tryggleik.f10': t(
    'folk',
    {
      nn: 'Set PC-ane til å låse seg sjølve etter fem minutt, og minn om snarvegen Windows-tasten + L.',
      en: 'Set the PCs to lock themselves after five minutes, and remind people of the shortcut Windows key + L.',
    },
    {
      nn: 'Ein open PC gir alle som går forbi, tilgang til e-post og filer.',
      en: 'An unlocked PC gives anybody who walks past access to email and files.',
    },
  ),
  'tryggleik.f11': t(
    'folk',
    {
      nn: 'Hald ein kort gjennomgang på eit møte, og følg opp med ein test med ufarlege svindel-e-postar nokre veker etter.',
      en: 'Hold a short walkthrough at a meeting, and follow up with a test using harmless scam emails a few weeks later.',
    },
    {
      nn: 'Mange dataangrep startar med ein e-post. Folk som har sett korleis svindel ser ut, kjenner han lettare att og melder frå tidlegare.',
      en: 'Many cyberattacks start with an email. People who have seen what a scam looks like recognise it more easily and report it earlier.',
    },
  ),
  'tryggleik.f12': t(
    'folk',
    {
      nn: 'Lag éin enkel regel for mistenkeleg e-post: kven de ringjer, og kva de gjer med e-posten. Heng han på veggen, og legg han i Teams.',
      en: 'Agree on one simple rule for suspicious email: whom to call, and what to do with the email. Put it on the wall and in Teams.',
    },
    {
      nn: 'Når folk er usikre på kva dei skal gjere, blir svindelforsøk ofte ikkje melde før nokon har klikka. Jo tidlegare vi får vite om det, jo mindre blir skaden.',
      en: 'When people are unsure what to do, scam attempts are often not reported until somebody has clicked. The earlier we hear about it, the smaller the damage.',
    },
  ),
  'tryggleik.f13': t(
    'folk',
    {
      nn: 'Vi går gjennom innloggingane på kontoane og held ein kort gjennomgang om svindel.',
      en: 'We go through the sign-ins on the accounts and hold a short walkthrough about scams.',
    },
    {
      nn: 'Eit klikk treng ikkje ha gjort skade, men det må sjekkast. Folk som tør å seie frå, er noko av det beste vernet de har.',
      en: 'A click need not have done any harm, but it must be checked. People who dare to speak up are among the best protection you have.',
    },
  ),
  'tryggleik.f14': t(
    'innlogging',
    {
      nn: 'Slå på tofaktor (MFA) for alle kontoar, og vis dei tilsette korleis godkjenninga ser ut.',
      en: 'Turn on two-factor sign-in (MFA) for all accounts, and show the employees what the approval looks like.',
    },
    {
      nn: 'Med tofaktor er det ikkje nok å kjenne passordet for å kome inn. Det er eitt av dei mest verksame tiltaka mot at nokon tek over ein konto.',
      en: 'With two-factor sign-in, knowing the password is not enough to get in. It is one of the most effective measures against somebody taking over an account.',
    },
  ),
  'tryggleik.f16': t(
    'backup',
    {
      nn: 'Avklar kvar felles filer skal liggje, til dømes i OneDrive og Teams, og flytt skrivebordet og Dokument dit.',
      en: 'Decide where shared files belong, for example in OneDrive and Teams, and move Desktop and Documents there.',
    },
    {
      nn: 'Filer som ligg utanfor dei avtalte mappene, er ofte ikkje med i sikkerheitskopien. Går PC-en i stykke eller blir stolen, kan dei vere borte.',
      en: 'Files outside the agreed folders are often not part of the backup. If the PC breaks or is stolen, they may be gone.',
    },
  ),
  'tryggleik.f17': t(
    'backup',
    {
      nn: 'Flytt skrivebordet og Dokument til OneDrive, så blir filene tekne vare på utan at nokon må tenkje på det.',
      en: 'Move Desktop and Documents to OneDrive, so the files are kept safe without anybody having to think about it.',
    },
    {
      nn: 'Filer som berre ligg på PC-en, finst berre éin stad. Går maskina i stykke eller blir stolen, er dei borte.',
      en: 'Files that are only on the PC exist in one place only. If the machine breaks or is stolen, they are gone.',
    },
  ),
  'tryggleik.f18': t(
    'einingar',
    {
      nn: 'Vi kontrollerer at alle PC-ar får oppdateringar automatisk, og viser dei tilsette korleis dei ser det.',
      en: 'We check that all PCs are updated automatically, and show the employees how to see it.',
    },
    {
      nn: 'Oppdateringar tettar hol som angriparar kjenner til. Når folk ikkje veit om PC-en blir oppdatert, blir det heller ikkje oppdaga når noko har stoppa.',
      en: 'Updates close holes that attackers know about. When people do not know whether their PC is updated, nobody notices when it has stopped.',
    },
  ),
  'tryggleik.f19': t(
    'einingar',
    {
      nn: 'Vi viser dei tilsette kva vern PC-en har, og kvar dei ser at det er på.',
      en: 'We show the employees what protection their PC has, and where they can see that it is on.',
    },
    {
      nn: 'Eit varsel hjelper berre når den som får det, kjenner det att. Folk som veit kva vernet gjer, melder frå når noko ser gale ut.',
      en: 'A warning only helps when the person who gets it recognises it. People who know what the protection does speak up when something looks wrong.',
    },
  ),
  'ki.k6': t(
    KI,
    {
      nn: 'Prøv ein assistent som søkjer i dokumenta, e-posten og systema dykkar.',
      en: 'Try an assistant that searches your own documents, email and systems.',
    },
    {
      nn: 'Tida som går med til å leite, legg ingen merke til. Eit godt søk sparer litt for alle, kvar dag.',
      en: 'Nobody notices the time spent searching. A good search saves everybody a little, every day.',
    },
  ),
  'ki.k8': t(
    KI,
    {
      nn: 'Gi dei tilsette eit godkjent KI-verktøy med jobbkonto og enkle reglar for bruken.',
      en: 'Give the employees an approved AI tool with a work account and simple rules for using it.',
    },
    {
      nn: 'Folk er alt vane med å bruke KI. Med eit godkjent verktøy får bedrifta nytte av det, og de har kontroll på kvar opplysningane hamnar.',
      en: 'People are already used to AI. With an approved tool the company benefits from it, and you control where the information ends up.',
    },
  ),
  'ki.k9': t(
    KI,
    {
      nn: 'Vis KI i praksis på arbeidsplassen, med dykkar eigne oppgåver.',
      en: 'Show AI in practice at the workplace, with your own tasks.',
    },
    {
      nn: 'Folk kjem lettare i gang når dei ser KI løyse noko dei sjølve gjer kvar veke.',
      en: 'People get started more easily when they see AI solve something they do every week.',
    },
  ),
  'ki.k13_lov': t(
    KI,
    {
      nn: 'Skriv reglar for KI på éi side. Vi lagar gjerne eit utkast saman med dykk.',
      en: 'Write rules for AI on one page. We are happy to draft them with you.',
    },
    {
      nn: 'Når ingen veit kva som er lov, lèt nokre vere å bruke KI, og andre prøver på eiga hand. Klåre reglar hjelper begge.',
      en: 'When nobody knows what is allowed, some stay away from AI and others try it on their own. Clear rules help both.',
    },
  ),
  'ki.k13_data': t(
    KI,
    {
      nn: 'Lag enkle reglar for kva som kan delast, og gi tilgang til eit godkjent verktøy med jobbkonto.',
      en: 'Make simple rules for what can be shared, and give access to an approved tool with a work account.',
    },
    {
      nn: 'Det er sunt å vere varsam. Med klåre reglar slepp folk å vere i tvil kvar gong.',
      en: 'It is healthy to be careful. With clear rules people do not have to wonder every time.',
    },
  ),
  'ki.k14': t(
    KI,
    {
      nn: 'Start med dei som har lyst. Vis konkret kva som blir lettare, og kva som ikkje endrar seg.',
      en: 'Start with those who want to. Show concretely what becomes easier, and what does not change.',
    },
    {
      nn: 'Uro kjem ofte av at ein ikkje veit kva som skal skje. Gode døme frå eigen arbeidsplass hjelper meir enn eit kurs.',
      en: 'Worry often comes from not knowing what will happen. Good examples from your own workplace help more than a course.',
    },
  ),
  'ki.k19': t(
    KI,
    {
      nn: 'Avklar kva KI-verktøy som er godkjende, og gi tilgang med jobbkonto.',
      en: 'Decide which AI tools are approved, and give access with a work account.',
    },
    {
      nn: 'Med ein privat konto har ikkje bedrifta kontroll på kvar opplysningane hamnar. Eit forbod utan eit alternativ verkar sjeldan.',
      en: 'With a private account the company has no control over where the information ends up. A ban without an alternative rarely works.',
    },
  ),
  'ki.k21': t(
    KI,
    {
      nn: 'Gi ei kort opplæring i kva som kan delast med KI, og eit godkjent verktøy å bruke i staden.',
      en: 'Give a short training in what can be shared with AI, and an approved tool to use instead.',
    },
    {
      nn: 'Ein kontrakt som blir limt inn i ein privat KI-konto, er delt med nokon utanfor bedrifta. Folk gjer det for å få jobben unna, ikkje for å bryte reglar.',
      en: 'A contract pasted into a private AI account has been shared with somebody outside the company. People do it to get the job done, not to break rules.',
    },
  ),
  'ki.routine_hours': t(
    KI,
    {
      nn: 'Start med den vanlegaste rutineoppgåva, og sjå om ho kan gjerast enklare eller automatisk.',
      en: 'Start with the most common routine task, and see whether it can be made simpler or automatic.',
    },
    {
      nn: 'Talet er eit anslag ut frå svara. Det viser kvar det er mest tid å hente.',
      en: 'The number is an estimate based on the answers. It shows where there is most time to gain.',
    },
  ),
  'ki.heaviest_task': t(
    KI,
    {
      nn: 'Gå gjennom oppgåva saman med oss, og vurder kva delar som kan gjerast automatisk.',
      en: 'Go through the task with us, and consider which parts can be automated.',
    },
    {
      nn: 'Oppgåver som kjem ofte og tek lang tid, er gode å starte med. Talet er eit anslag ut frå svara.',
      en: 'Tasks that come often and take a long time are good to start with. The number is an estimate based on the answers.',
    },
  ),
};
