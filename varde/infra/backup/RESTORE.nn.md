# Gjenoppretting av Varde frå tryggingskopi

For Oleksandr, Asbjørn og Bjarte. Grunnlag: ADR-016 og IMPROVEMENT-PLAN 0.1. Denne fila ligg òg i kvar kopi, i `kit.tar.gz`.

## Kva som finst

Kvar natt tek Varde ein kopi av databasen og legg han i SharePoint-området **VardeBackup**:

- `nightly/<tid>/` – éin mappe per natt. Tida er UTC, til dømes `20261028T021503Z`. Mappa inneheld:
  - `varde.dump.age` – sjølve databasen, kryptert;
  - `canary.age` – ei lita fil til å prøve nøkkelen med;
  - `kit.tar.gz` – skripta og denne rettleiinga;
  - `meta.json` – kva versjon kopien er frå og kor mange rader kvar tabell har.

  Ei mappe utan `meta.json` vart ikkje ferdig. Bruk ho ikkje.
- `ledger/` – lista over det som er sletta på førespurnad. Sletting utløyser eksport, og ein tidsstyrt kontroll køyrer kvart kvarter. Sjekk tidspunktet for siste vellukka kontroll og ta alltid med den nyaste fila. Svar som er sletta etter siste eksport, kan kome attende.
- `images/` – programmet Varde, éi fil per versjon.

Kopiane er krypterte med age til tre nøklar: Oleksandr, Asbjørn og Bjarte. Kvar av dykk har sin private nøkkel, `varde-age.key`, på ein kryptert disk. Utan ein av dei tre nøklane kan ingen lese kopiane, heller ikkje Vardahei.

Det finst ikkje noko mål for kor fort ei gjenoppretting skal gå (avgjerd 13.10). Kopien er frå sist natt, så det som kom inn etter det, er tapt.

## Du treng

- ein Mac eller ei Linux-maskin med Docker;
- din eigen `varde-age.key`;
- lesetilgang til SharePoint-området VardeBackup.

## 1. Hent filene

Opne VardeBackup i nettlesaren og last ned:
- den nyaste mappa under `nightly/` som har `meta.json`;
- heile `ledger/`-mappa;
- for gjenoppretting (avsnitt 4 og 5): fila `images/varde-api-<image>.tar.gz`. `<image>` står i `meta.json`.

Pakk ut kit-fila i mappa du lasta ned: `tar -xzf kit.tar.gz -C kit` (lag mappa `kit` først).

## 2. Lag verktøyet

```bash
docker build -t varde-backup:pg17-1 kit
```

## 3. Prøv kopien (endrar ingenting)

```bash
docker run --rm -v "$PWD/<nattmappa>:/in:ro" -v ~/varde-age.key:/key:ro -v "$PWD/ledger:/ledger:ro" \
  -v "$PWD/kit:/kit:ro" varde-backup:pg17-1 /kit/restore-check.sh /in /key /ledger
```

Kvar linje som byrjar med `ok`, er ein kontroll som gjekk bra. Siste linje skal vere `restore check passed`.

Viss du får `FAIL`:
- `does not open canary` – nøkkelen din er ikkje ein av dei tre. Kontroller at du brukar rett fil.
- `sha256 differs` eller `row counts differ` – kopien er skadd eller ufullstendig. Prøv natta før, og sei frå til Oleksandr.

## 4. Gjenopprett til ein ny server

Dette steget gjer Oleksandr eller den som driv serveren (hosting-operatøren), ikkje ein av dei andre åleine. Nye løyndomar vert laga på nytt (avgjerd 13.10). Ein ny klientløyndom i Entra lagar administratoren av tenanten.

1. Set opp serveren etter `infra/README.md` §1–§3, men utan migreringar: `bootstrap.sh` lagar rollene og ein tom database.
2. Stopp appen og tryggingskopieringa, viss dei køyrer:

   ```bash
   docker compose -f /opt/varde/compose.yml stop app
   systemctl stop varde-backup.timer varde-ledger.timer varde-ledger.path
   ```

   Elles kan nattkopien ta ein kopi av ein halvferdig database.
3. Køyr gjenopprettinga som superbrukar. Det skjer gjennom `docker exec` i PostgreSQL-containeren, over sokkelen i containeren. På den delte serveren er det den einaste vegen ein superbrukar slepp inn i `varde` (ADR-016). `atlas-db-1` er namnet på containeren; på ein ny server er det namnet på den nye.

   ```bash
   docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -e VARDE_RESTORE_CONTAINER=atlas-db-1 \
     -v "$PWD/<nattmappa>:/in:ro" -v ~/varde-age.key:/key:ro -v "$PWD/ledger:/ledger:ro" -v "$PWD/kit:/kit:ro" \
     varde-backup:pg17-1 /kit/restore.sh /in /key /ledger
   ```

   Skriptet nektar å skrive over ein database som allereie har data. Alt skjer i éin transaksjon: viss noko går gale, er databasen som før, og du kan prøve på nytt. Den private nøkkelen er berre på serveren medan kommandoen køyrer. Han vert ikkje kopiert dit. Køen til appen (`pgboss`) er ikkje med i gjenopprettinga: appen lagar han på nytt når han startar.

   Køyr så `bash /opt/varde/sql/split-owner.sh`. Skriptet gjer `varde_migrator` til eigar av tabellane, òg når kopien er gammal. Det siste svaret skal vere `split ok`. Heiter PostgreSQL-containeren noko anna enn `atlas-db-1`, set du `VARDE_DB_CONTAINER=<namn> VARDE_DB_HOST=<namn>` framfor kommandoen.
4. Last inn programmet frå kopien. Versjonen står i `meta.json` som `image`:
   `gunzip -c images/varde-api-<image>.tar.gz | docker load`. Skriv versjonen i `/opt/varde/.env` (`VARDE_SHA=<image>`) og i `/opt/varde/VERSION`.
5. Start appen: `docker compose -f /opt/varde/compose.yml up -d app`.

   Er versjonen i `meta.json` eldre enn 28.12.2026, treng han eit ekstra løyve første gongen han startar. Gje det rett før du startar appen, og ta det attende så snart `https://varde.vardahei.tech/health/ready` svarar `"status":"ok"`:

   ```bash
   docker exec atlas-db-1 sh -c 'psql -U "${POSTGRES_USER:-postgres}" -d varde -c "GRANT CREATE ON DATABASE varde TO varde_app"'
   docker exec atlas-db-1 sh -c 'psql -U "${POSTGRES_USER:-postgres}" -d varde -c "REVOKE CREATE ON DATABASE varde FROM varde_app"'
   ```
6. Fjern det som er sletta, og det som har gått ut på tid:

   ```bash
   docker exec varde-app node dist/cli.js ledger apply-db
   docker exec varde-app node dist/cli.js retention run
   ```

7. Kontroller: `curl -s https://varde.vardahei.tech/health` skal vise `"status":"ok"` og versjonen frå `meta.json`. `/health/ready` skal òg svare `"status":"ok"`: då går køen. Logg inn i admin og sjå at rundane og svartala stemmer.
8. Start tryggingskopieringa att med `systemctl start varde-backup.timer varde-ledger.timer varde-ledger.path`.

## 5. Gjenopprett på same server (til dømes etter ei mislukka migrering)

Vanlegvis er det nok å rulle attende utan kopien: `infra/ops/rollback.sh`, sjå `infra/README.md` («Откат деплоя»). Kopien er for tilfelle der data er øydelagde.

Rett før kvar utrulling tek serveren òg ein kopi, `/root/deploy-<tid>-<teikn>/varde-pre.dump.age`. Han er kryptert med dei same tre nøklane og kan vere nyare enn nattkopien. Før nøklane er på plass, heiter fila `varde-pre.dump` og er ikkje kryptert. Hosting-operatøren legg han inn att saman med ein som har nøkkel. Den som har nøkkelen, dekrypterer kopien på eigen maskin, og nøkkelen kjem aldri på serveren (`infra/README.md` §3.1).

1. Stopp appen og tidtakarane, som i steg 2 i avsnitt 4.
2. Gje den gamle databasen eit nytt namn, så han kan granskast etterpå: `ALTER DATABASE varde RENAME TO varde_old_<dato>;`
3. Lag ein ny, tom database:

   ```sql
   CREATE DATABASE varde OWNER varde_migrator;
   REVOKE CONNECT ON DATABASE varde FROM PUBLIC;
   GRANT CONNECT ON DATABASE varde TO varde_migrator, varde_app, varde_backup;
   ```

   Køyr så `infra/sql/varde-db.sql` i den nye databasen.
4. Gjer steg 3–8 i avsnitt 4.
5. Slett `varde_old_<dato>` når alt er kontrollert, og seinast etter 7 dagar. Han inneheld personopplysningar.
