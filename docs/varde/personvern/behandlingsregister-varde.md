# Behandlingsprotokoll: KI-assistenten i Varde

Utkast 16.10.2026 (sjekkpunkt 0d, oppgåve 0.13). Ikkje godkjent. Gjeld frå den dagen KI-assistenten i Varde blir teken i bruk, og tidlegast når porten G0 er open. Opplysningane om Anthropic kjem frå sjekklista `docs/varde/evidence/stage-0/0.13-anthropic-checklist.md` og er ikkje stadfeste før Oleksandr har godkjent kvar rad der.

Til protokollen til Vardahei, som eiga oppføring ved sida av «Kartlegging av IT-tryggleik og KI-bruk hos kundar»:

> **KI-assistent i Varde: utkast og forklaringar for Vardahei IT**
>
> - **Rolle:** Kunden er behandlingsansvarleg. Vardahei IT er databehandlar for kunden. Anthropic, som leverer KI-modellen, er underdatabehandlar for Vardahei IT.
> - **Føremål:** Hjelpe dei tre tilsette i Vardahei IT med utkast til spørjeundersøkingar, forklaringar av samla resultat og førebuing av seminar. Eit menneske les og godkjenner alt modellen føreslår. Modellen publiserer og sender ingenting sjølv.
> - **Kven det gjeld:** Tilsette hos kundane som har svart på kartleggingane.
> - **Opplysningar modellen får:** Samla tal og funn frå Varde for grupper på minst tre personar. Utdrag av fritekstsvar som ein tilsett i Vardahei IT har lese og godkjent, utan kunde og rolle i same utdrag. Stilrettleiing, ordliste og spørsmålsbank.
> - **Opplysningar modellen aldri får:** Initialar, respondentnøkkel, svar frå éin person og svara frå leiarane hos ein kunde.
> - **Mottakar:** Anthropic gjennom Claude API. Kontraktspart for kundar i EØS er Anthropic Ireland, Limited. Modellen køyrer på serverane til Anthropic, og data blir lagra i USA.
> - **Lagring hos leverandøren:** Det som blir sendt til modellen, og svaret frå modellen, blir sletta innan 30 dagar. Innhald som tryggleikssystema til Anthropic flaggar, kan bli lagra i inntil 2 år. Anthropic trenar ikkje modellane sine på dette innhaldet.
> - **Overføring til tredjeland:** Ja, til USA. Grunnlaget er EU sine standardavtalar (SCC) i databehandlaravtalen med Anthropic.
> - **Tiltak:** Modellen får berre det personvernmodulen i Varde slepper ut: samla tal for grupper på minst tre og ingen svar per person. Varde avviser alt som inneheld initialar, respondentnøkkel eller svar frå éin person før noko blir sendt. Fritekst blir aldri sendt automatisk; berre utdrag som eit menneske har godkjent. Alt frå modellen er eit forslag som eit menneske må godkjenne. API-nøkkelen ligg berre på serveren til Varde. Varde har eige arbeidsområde hos Anthropic med utgiftsgrense og varsel. Berre dei tre tilsette i Vardahei IT har tilgang. All trafikk er kryptert (HTTPS).
> - **Sletting hos Vardahei:** Forslag frå modellen blir sletta i Varde etter 12 månader.

Til protokollen til Vardahei, som eiga oppføring (utkast 16.10.2026, sjekkpunkt 3a, ikkje godkjent; gjeld frå første seminar med påmelding i Varde):

> **Seminar i Varde: påmelding og invitasjonar**
>
> - **Rolle:** Vardahei IT er behandlingsansvarleg. Seminara er Vardahei IT sine eigne arrangement for kundane.
> - **Føremål:** Halde styr på kven som er påmeld eit seminar, gi ein kalenderinvitasjon og vise materiell etter seminaret. Berre når deltakaren har kryssa av for det: invitere til seinare seminar. Varde sender ingenting sjølv; invitasjonar går frå e-posten til ein tilsett i Vardahei IT.
> - **Kven det gjeld:** Personar som melder seg på eit seminar, oftast tilsette hos kundane.
> - **Opplysningar:** Namn, bedrift, e-postadresse, språk, når påmeldinga skjedde og kva versjon av samtykketeksten som vart godkjend.
> - **Behandlingsgrunnlag:** Samtykke (personvernforordninga art. 6 nr. 1 bokstav a): eitt som må til for sjølve påmeldinga, og eitt frivillig for invitasjonar til seinare seminar. Begge kan trekkjast tilbake.
> - **Mottakarar:** Ingen utanfor Vardahei IT. Opplysningane går ikkje inn i rapportar til kundane, arkiv, KI-assistenten eller andre system.
> - **Lagring:** På serveren til Varde (leverandør og land: fyll inn).
> - **Sletting:** Påmeldinga blir sletta 90 dagar etter seminaret. Kontaktopplysningar utan samtykke til invitasjonar blir sletta saman med den siste påmeldinga. Med samtykke blir dei sjekka éin gong i året og sletta når samtykket blir trekt tilbake eller nokon ber om det.
> - **Tiltak:** Påmeldingslenkja kan ikkje gjettast og kan bytast ut. Berre dei tre tilsette i Vardahei IT ser namnelista, og kvar lesing blir logga. Talet på påmeldingar frå same nettadresse er avgrensa. All trafikk er kryptert (HTTPS).

Til protokollen til Vardahei, som eiga oppføring (utkast 14.12.2026, ikkje godkjent; gjeld samtalane i Varde frå november 2026):

> **Samtalar med nøkkelpersonar hos kundar**
>
> - **Rolle:** Vardahei IT er databehandlar for kunden (behandlingsansvarleg).
> - **Føremål:** Finne ut korleis kunden tek vare på IT-tryggleiken i dag, og bli samde om kva som bør gjerast.
> - **Kven det gjeld:** Leiarar og andre nøkkelpersonar hos kundane som er med i ein samtale.
> - **Opplysningar:** Rolla til den som er med, og namnet når det er skrive inn. Dato for samtalen. Kva personen fortel på kvart spørsmål, vurderinga og konklusjonen til Vardahei IT, tiltak og avtalar. Interne notat til Vardahei IT.
> - **Kven ser opplysningane:** Tre tilsette i Vardahei IT med eiga innlogging. Kunden får eit referat med rolle og namn, det som vart fortalt, vurderinga og konklusjonen. Dei interne notata kjem ikkje med i referatet. I samlerapporten til kunden står berre vurdering og tiltak, utan namn, rolle eller ordrette svar. Krev kunden alle data sine utleverte, følgjer dei interne notata med.
> - **Lagring:** Eigen server hos Hostinger i Düsseldorf (EU). All trafikk er kryptert (HTTPS).
> - **Sletting:** Samtalane blir lagra til kunden ber om sletting. Varde slettar dei ikkje av seg sjølv. Ein samtale eller alt om ein kunde kan slettast når som helst, og slettinga blir gjenteken om databasen blir henta tilbake frå ein kopi.
> - **Overføring til tredjeland:** Nei. Samtalane går ikkje til KI-assistenten.

Til protokollen til Vardahei, som eiga oppføring (utkast 14.12.2026, ikkje godkjent; gjeld dokumentbanken i Varde frå 13.12.2026):

> **Dokument om kunden i Varde**
>
> - **Rolle:** Vardahei IT er databehandlar for kunden (behandlingsansvarleg).
> - **Føremål:** Samle rapportar og andre dokument om IT-tryggleiken hos kunden på éin stad, og hente fram funn til rapporten kunden får.
> - **Kven det gjeld:** Personar som er nemnde i dokumenta, til dømes tilsette og kontaktpersonar hos kunden.
> - **Opplysningar:** Det som står i dokumenta, til dømes namn, rolle og kontaktinformasjon. Varde lagrar originalen (PDF eller Word), teksten i han, filnamnet, når dokumentet vart lasta opp og av kven.
> - **Kven ser opplysningane:** Tre tilsette i Vardahei IT med eiga innlogging. Kvar gong nokon opnar eit dokument, blir det logga. I rapporten får kunden berre dei tekstane Vardahei IT har skrive og godkjent. Krev kunden alle data sine utleverte, følgjer originalane, teksten og filnamna med.
> - **Lagring:** Eigen server hos Hostinger i Düsseldorf (EU). Skanna sider blir lesne på same serveren; ingenting blir sendt til andre. All trafikk er kryptert (HTTPS).
> - **Sletting:** Dokumenta blir lagra til nokon i Vardahei IT slettar dei, eller til kunden ber om sletting. Varde slettar dei ikkje av seg sjølv. Slettinga blir gjenteken om databasen blir henta tilbake frå ein kopi.
> - **Overføring til tredjeland:** Nei. Dokumenta går ikkje til KI-assistenten.

> **Teknisk gjennomgang og tiltaksplan i Varde** (utkast 23.12)
>
> - **Føremål:** Halde oversikt over kva Vardahei IT fann hos kunden, kva som skal gjerast, og kor langt det er kome.
> - **Kva opplysningar:** Funn om nettverk, PC-ar og kontoar, tilrådingar, og tiltak med frist og status. Namnet på den som er ansvarleg for eit tiltak, kan stå der. Passord og nøklar skal aldri skrivast inn.
> - **Kven ser opplysningane:** Tre tilsette i Vardahei IT med eiga innlogging. Kunden får arket med tiltaksplanen og det som er godkjent i rapporten. Notata «Til oss» kjem ikkje med.
> - **Sletting:** Så lenge kunden er hos Vardahei IT, eller til kunden ber om sletting. Slettinga blir gjenteken om databasen blir henta tilbake frå ein kopi.
> - **Overføring til tredjeland:** Nei.

> **Rapportar kunden har fått** (utkast 24.12)
>
> - **Føremål:** Kunne vise kva kunden har fått, lagre det på nytt, og samanlikne med neste rapport.
> - **Kva opplysningar:** Rapporten slik kunden fekk han: samla tal for grupper på minst tre, funn, vurderingar og tilrådingar. Ingen namn eller roller frå samtalane, ingen ordrette svar og ingen notat «Til oss».
> - **Kven ser opplysningane:** Tre tilsette i Vardahei IT med eiga innlogging, og kunden som fekk rapporten.
> - **Sletting:** Saman med alt anna om kunden, når kunden ber om det. Blir ein samtale eller eit dokument sletta, står rapporten som alt er send, uendra. I rapporten det blir arbeidd med, går teksten om det ut. Eit bilete som blir teke ut av rapporten, blir sletta etter ei veke. Slettinga blir gjenteken om databasen blir henta tilbake frå ein kopi.
> - **Overføring til tredjeland:** Nei.

## Пометки для Oleksandr

- Черновик, не утверждён. Каждый факт об Anthropic — из чек-листа 0.13 (`docs/varde/evidence/stage-0/0.13-anthropic-checklist.md`, ссылки проверены 16.10.2026); пока там `pending`, запись не вносится в протокол.
- «Overføring til tredjeland: Ja» — потому что `inference_geo` бывает только `global` или `us`, варианта ЕС нет, а хранение at rest — в США (строка `location`). Основание — SCC модули 2/3 в DPA Anthropic (строка `dpa`); EU–US DPF в DPA не упоминается. В `docs/personvern.md` сейчас «Overføring til tredjeland: Nei» — это про kartlegging без ИИ; для Varde с ассистентом нужна правка там же (по 0d.md это делает Oleksandr).
- «Innan 30 dagar» — Privacy Center Anthropic; на docs-странице есть расходящаяся фраза «not retained by default» (строка `retention`). Если в Console будет другая настройка — поправить строку «Lagring hos leverandøren».
- ZDR не заложена: по ADR-011 модель видит только агрегаты через `privacy` (k = 3, ADR-021) и выдержки, проверенные человеком. Если Oleksandr решит запросить ZDR (строка `zdr`), строка «Lagring hos leverandøren» меняется на «ingen lagring utover det lova krev; flagga innhald inntil 2 år».
- Роль Anthropic — underdatabehandlar: databehandleravtalar с клиентами должны разрешать Vardahei привлекать субподрядчиков (GDPR ст. 28(2)); проверить вместе с Asbjørn (пункт 1 раздела «Что ещё сделать» в `docs/personvern.md`).
- «Berre dei tre tilsette i Vardahei IT har tilgang» — подтвердить строкой `access` (роли в Console). «Forslag … etter 12 månader» — класс `proposal` в `varde/config/retention.json`.
- Уведомление респондентам v2 (`notice.common.ai_processing`, 0.18) уже говорит, что модель получает только сводные цифры; передачу в США оно не называет — решить, нужна ли правка текста уведомления.
- Семинары (запись выше, 3a): для них Vardahei IT — behandlingsansvarleg (свои мероприятия), а не databehandlar клиента, как в опросах. Проверь, так ли вы это видите. Основание — согласие двумя галочками (решение 16.10). Строку «Lagring» допиши сам: провайдер VPS и страна. Тексты согласия `pamelding-v1` и `invitasjon-v1` (в коде runner; список — `evidence/stage-3/3a-evidence.md`) ждут утверждения, в том числе обещание «vi deler dei ikkje med andre».
- Samtalar и документы клиентов (две записи выше, 14.12): раньше их в реестре не было, хотя беседы идут с 07.11, а банк документов в проде с 13.12. Проверь роль «databehandlar»: беседу ведёт Vardahei по своей инициативе, и если договор с клиентом её не покрывает, роль может быть другой (вместе с Asbjørn).
- Срок у обеих записей описывает то, что Varde делает на деле: хранит до запроса на удаление. GDPR ждёт критерия («пока действует договор», «три месяца после конца договора»); выбрать и подставить нужно тебе, потом обновить `docs/varde/RETENTION.md`.
- В документы клиента могут попасть сведения о здоровье или другие особые категории. Технического запрета нет; нужно внутреннее правило «такие файлы не загружаем».
- Копии VPS у Hostinger (раз в неделю, весь сервер) тоже содержат эти данные: удалённое по запросу остаётся в них, пока копию не сменит следующая.
