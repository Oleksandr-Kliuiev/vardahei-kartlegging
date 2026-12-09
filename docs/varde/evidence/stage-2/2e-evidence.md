# 2e — Kundeinnsikt: evidence

## 2.23 — «Innsikt» и «Høgdepunkt»

Ветка `varde/kundeinnsikt-1` (от `main` 637789c), изменения в рабочем дереве, без коммита. Концепт — `design/kundeinnsikt/index.html` (принят 08.12). Скриншоты — `evidence/stage-2/2e/`.

### Что сделано

- Миграция `20261208120000_client_highlight` с `down.sql`:
  - `client_highlight`: клиент (FK, `ON DELETE CASCADE`), вид (`theme`, `finding`, `interview`, `document`, `manual`), `source` — канонический ключ ссылки, `ref` (jsonb-объект), уровень (`kritisk`, `bor`, `ok`), кто и когда;
  - уникальность `(client_id, kind, source)` — повторная отметка того же факта не создаёт вторую строку;
  - CHECK на вид, уровень, `ref` — объект, `source` не пустой.
  - Хранится только ссылка: ни чисел, ни текста ответа, ни имён. Заголовок и числа читаются из источника при каждом просмотре.
- Чтение раунда — в модуле `reports` (`round-insight.ts`, класс `RoundInsight`), потому что lint `varde/round-client-exits` разрешает собственные клетки клиента и сохранённые funn только там. Правило не ослаблено. Модуль `insight` получает уже собранный блок:
  - последний закрытый или архивный раунд клиента (не живой опрос) по `closed_at`, у которого есть выпущенные собственные клетки;
  - темы с баллом и зоной; скрытая тема (клетка меньше k) приходит без числа;
  - сохранённые funn раунда (тот же порядок, что в отчёте, но все, не три);
  - число ответов, зона, изменение к предыдущему раунду (то же сравнение, что в отчёте клиенту), скрытые группы (маркер роли под подавлением);
  - `pending`: более новый открытый раунд или закрытый без публикации.
- Чтение беседы — в модуле `interviews` (`interview-insight.ts`): последняя завершённая беседа (по `held_on`, затем `done_at`), счёт оценок, роли участников, вопросы с оценкой в порядке guide'а. Ответ, вывод, заметки и имена не выходят. Тест границ `test/interviews/boundary.test.ts` дополнен.
- Модуль API `insight`:
  - `GET /api/admin/clients/:id/insight` — плитки, раунд, беседа, отметки с заголовками из источника (`null`, если источника больше нет);
  - `POST /api/admin/clients/:id/highlights` `{kind, ref}` — проверка ссылки против источника; идемпотентно (повтор → тот же id, `created: false`; гонка ловится по P2002); уровень ставит сервер: funn high → kritisk, medium → bor; зона темы [ok, bor, bor, kritisk]; оценка manglar → kritisk, forbetring → bor, ivaretatt → ok;
  - `DELETE /api/admin/clients/:id/highlights/:highlight`;
  - `document` и `manual` → 400 (зарезервированы для 2.24–2.25); ошибки ссылки → 400/404 на нюношке;
  - AuditLog `insight.highlight.create` / `.delete`: цель `client:<id>`, в деталях только id, вид, ссылка и уровень;
  - событие SSE `innsikt`; админка обновляет вкладку и на `rounds` / `samtalar`.
- Класс данных `innsikt` (ADR-017, `RETENTION.md`, `config/retention.json`, схема `retention.config.ts`): бессрочно, удаление по запросу клиента.
  - `retention.forget` области client удаляет отметки, пишет число в AuditLog (`details.highlights`), dry run считает;
  - `deletion_request` перечисляет id отметок, `DeletionLedger` удаляет их снова после restore;
  - handover: `hogdepunkt.csv` (тип, уровень, ссылка, кто, дата) и строка в LES-MEG.
- Админка:
  - вкладки страницы клиента «Oversikt» (`/admin/clients/<id>`, прежняя страница без изменений) и «Innsikt» (`/admin/clients/<id>/innsikt`), `Faner` с меткой «Kundesider»; `?runde=` и `?funn` работают как раньше;
  - «Innsikt» по концепту: три плитки во всю строку (зона последнего раунда со словом и цветом, балл и изменение; ответы в раунде; последняя беседа), карточки «Rundar» (Tema, Funn frå svara, скрытые темы и группы строкой «Skjult … Kan ikkje takast med» без кнопки) и «Samtalar» (распределение, легенда, вопросы с оценкой), панель «Høgdepunkt» (счёт, уровни, список с KJELDE, липкая на широком экране, первой на узком);
  - кнопка «Høgdepunkt» — `aria-pressed`, `aria-label` «Høgdepunkt: <заголовок>»; состояние меняется сразу, при ошибке — toast с текстом сервера и откат;
  - пустые состояния: нет закрытого раунда; раунд ещё открыт или не опубликован; нет завершённой беседы; беседа не завершена;
  - `innsikt.css` на токенах `@varde/ui`, светлая и тёмная тема; переиспользованы `Faner`, `Fordeling`, `kort`, `talkort`, `chip`, `ErrorMessage`, `useToast`.

### Проверки

Все прогоны на Node 22 (движок проекта). На Node 25 (системный по умолчанию на этой машине) 4 файла unit-тестов админки (`samtale-*`) падают на `localStorage.clear is not a function` — это несовместимость Node 25 с jsdom, к 2.23 не относится.

- `pnpm check` (lint, unit, build всех пакетов) — зелёный, EXIT 0:
  - api unit 43 файла / 330 тестов; admin unit 44 / 283 (в том числе новый `test/kunde-innsikt.test.tsx`, 4 теста); runner 115; schema 70; rules 81; eslint-rules 135; docs 23 (+1 skip, был); прочие пакеты зелёные.
- `pnpm budget` — 825 файлов, 0 больше 700 строк; предупреждения > 500 только у старых тестов (`actions.test.ts`, `subtraction-attack.test.ts`, `participants.test.ts`, `editor.test.ts`). Новые файлы ≤ 373 строк.
- `pnpm lint:privacy:selfcheck` — «bypass rejected (tx.response, include responses, registration, as ReleasedSnapshot, round_client exits, saved findings, interviews imports)».
- API integration на чистой базе `varde_rehearsal_innsikt` (создана и смигрирована под эту задачу):
  - `test/insight/insight.test.ts` (6 тестов) и `insight-retention.test.ts` (2 теста) — 8/8;
  - полный набор `pnpm test:integration` — 82 файла (+2 skip) / 575 тестов (+9 skip, были и раньше), EXIT 0, 814 с.
- Admin e2e `e2e/innsikt.spec.ts` — зелёный: клиент из фикстуры «kunde» получает завершённую беседу; страница → вкладка «Innsikt» (адрес `/innsikt`) → отметить тему, funn и ответ беседы → перезагрузка → все три нажаты, в панели «3 valde» → снять все три → «Ingen høgdepunkt enno.» → перезагрузка → не нажаты. Полный набор e2e админки: первый прогон на той же базе после нескольких моих прогонов — 57/61, 4 падения (`live`, `samtale`, `seminar-day`, `seminar`) на strict mode: три клиента «Syntetisk admin kunde» от прошлых прогонов. Уборка фикстуры (`e2e/server.cjs`) не может удалить клиента с беседой (`interview.client_id` — `ON DELETE RESTRICT`), так что каждый прогон с беседами оставляет клиентов. Повтор на заново созданной и смигрированной базе — 61/61, EXIT 0.
- `ui-layout-audit` (`auditPage` из временного спека, после прогона удалён): 1440 / 768 / 390 / 320, светлая и тёмная тема; страницы «Innsikt» с данными, «Innsikt» клиента без беседы, «Oversikt».
  - Первый прогон: `overflow-x` на 390 и 320 (чип с длинным именем раунда без пробелов) и отступ списков от браузерного `ul`. Исправлено: чип и подписи переносятся, у списков сброшены отступы. Легенда распределения получила «Ikkje vurdert N», потому что полоса `Fordeling` показывает и неоценённые вопросы.
  - Второй прогон: 0 ошибок; остались только предупреждения `raw-id-in-text` — имена тестовых раундов и guide'ов из фикстуры с UUID (`e2e-admin-…`), в настоящих данных их нет.

### Инварианты

- Скрытую тему нельзя отметить ни из UI (нет кнопки), ни прямым запросом (400 «Temaet er skjult: færre enn tre svar. Det kan ikkje takast med.»). Число скрытой темы не уходит в ответ API (отрицательный тест ищет его в JSON).
- Funn другого клиента → 404; funn раунда, который клиенту не опубликован, → 404; тема раунда без публикации → 400.
- Вопрос незавершённой беседы → 400; вопрос без оценки → 400; текст ответа из беседы не попадает ни в ответ API, ни в AuditLog (тест ищет сохранённый маркер `ZZSVARTEKST…`).
- Повторная отметка — та же строка; вторая сессия админа видит отметку; снятие пишет AuditLog.
- forget клиента удаляет отметки, dry run их только считает, ledger повторяет удаление; handover только своего клиента.

### Сверка с концептом (1440 / 768 / 390)

Скриншоты: `2e/innsikt-*.png`, `2e/tom-*.png` (клиент без беседы), `2e/konsept-*.png`.

Совпадает: шапка клиента, вкладки, плитки, «Rundar» (чип раунда «… · avslutta 14. nov.», вводная строка, Tema с зоной, баллом и полосой, Funn frå svara с уровнем, скрытая строка с замком), «Samtalar» (чип даты, строка «роль · guiden «…» · N spørsmål», полоса и легенда, строки с уровнем), панель «Høgdepunkt» (чип «N valde», счёт по уровням, список с KJELDE, пустой текст), на узком экране панель первой, строки в одну колонку.

Обещания текста концепта: «Samla tal frå publiserte resultat. Grupper under tre personar blir aldri viste.» — числа только из выпущенных клеток, скрытые группы и темы строкой без числа; «Merk fakta i listene med «Høgdepunkt», så hamnar dei her.» — отметка сразу в панели; «Høgdepunkt» отмечает факт как важный — отметка сохраняется на сервере и видна после перезагрузки.

Расхождения:
- Нет вкладок «Dokument» и «Rapport», плитки «Rapportbank», карточки «Frå rapportbanken» и кнопки «Bygg rapporten» — согласованное промежуточное решение (2.24–2.25); три плитки занимают строку.
- «Svar i runden»: «6 svar» вместо «14 av 17» — число приглашённых в собственных клетках клиента не хранится; под числом — скрытые группы или имя раунда.
- Строка под ответом беседы: «Vurdering: Manglar» без цитаты ответа — ответ клиента за пределы модуля `interviews` не выходит (ADR-021/025, решение 08.12 «Samtalar только обезличенно»).
- Вопросы беседы — все с оценкой, сначала «Må følgjast opp», затем «Bør rettast», «I orden» (в концепте выборка).
- Полоса беседы показывает и неоценённые вопросы (общий виджет `Fordeling`), в легенде «Ikkje vurdert N».
- В панели у отметки, чьего факта нет на странице (старый раунд, источник пропал), есть «Ta bort» — иначе её нельзя снять.
- На узком экране список в панели виден (в концепте скрыт): иначе «Ta bort» недоступен.
- Изменение балла: «ned frå 1,71 i «Vår 2026»» — имя прошлого раунда вместо «i vår».

### Новые строки на нюношке (нет в концепте) — на вычитку Oleksandr

UI:
- «Kundesider» (метка вкладок), «Hentar innsikt …»
- «Runden har inga samla sone», «Ingen avslutta runde enno», «Ingen fullført samtale enno», «svar»
- «{группы} er ikkje viste: færre enn tre svar»
- «ned frå X i «раунд»» / «opp frå X i «раунд»» / «same som i «раунд»»
- ««Раунд» er open. Tala kjem når runden er avslutta og resultatet publisert.»
- ««Раунд» er avslutta, men resultatet er ikkje publisert for kunden enno.»
- «Kunden har ikkje vore med i ei avslutta runde enno.»
- «Runden har ingen tema med risikoscore.», «Ingen funn i dette resultatet.»
- «Færre enn tre svar på dette temaet», «Svar frå gruppa «X»», «Færre enn tre svar i gruppa» (в концепте «Svar frå leiarar»)
- «X % av svara · funn-regel F12» (в концепте тот же вид)
- «Samtalen i «рунда» er ikkje fullført enno.», «Ingen fullført samtale med kunden enno.», «Ingen spørsmål i samtalen har ei vurdering.»
- «Vurdering: …», «Ikkje vurdert», «Fordeling av vurderingane» (aria)
- «Kjelda er ikkje tilgjengeleg lenger», «Ta bort», «Ta bort høgdepunkt: …» (aria)
- «Høgdepunktet vart ikkje lagra.» (toast без текста сервера)
- журнал: «Høgdepunkt merkt», «Høgdepunkt teke bort»

API:
- «Kunden finst ikkje.», «Kontroller opplysningane.», «Høgdepunkt frå dokument og eigne høgdepunkt kjem seinare.»
- «Runden finst ikkje for denne kunden.», «Runden har ingen publiserte tal for kunden enno.», «Temaet finst ikkje i runden.», «Temaet er skjult: færre enn tre svar. Det kan ikkje takast med.»
- «Funnet finst ikkje for denne kunden.», «Funnet er ikkje med i det publiserte resultatet for kunden.»
- «Spørsmålet finst ikkje i ein samtale med denne kunden.», «Samtalen er ikkje fullført.», «Spørsmålet har inga vurdering.», «Høgdepunktet finst ikkje.»
- заголовок темы в панели: «<тема>: <зона> sone»

Handover:
- `hogdepunkt.csv`: «Type;Nivå;Referanse;Merkt av;Dato»; типы «Tema i ei runde», «Funn i ei runde», «Spørsmål i ein samtale», «Utdrag frå eit dokument», «Eige høgdepunkt»
- LES-MEG: «Det Vardahei IT har merkt som høgdepunkt, er i hogdepunkt.csv.»

### Открыто

- Уборка e2e-фикстуры не удаляет клиентов с беседами (`ON DELETE RESTRICT`); так было и до 2.23 (`samtale.spec.ts`), `innsikt.spec.ts` добавляет беседу клиенту «kunde». Повторный прогон e2e на той же базе падает на дублях клиентов.
- Страница удаления по запросу (`deletion-page.tsx`) в тексте не упоминает отметки, хотя forget их удаляет и считает.
- Выкатка, вычитка нюношка и приёмка — за Oleksandr; в коммит не вошло ничего.

### Проверка оркестратора (08.12, после кодера)

- Прочитан diff модуля `insight`, `reports/round-insight.ts`, `interviews/interview-insight.ts`, миграции и правок retention: числа раунда идут только через `ReportService.side` (`privacy.ownCells`, выпущенные клетки клиента), из модуля `interviews` выходят текст вопроса guide'а, оценка, день и роли — ответ, вывод, заметки и имена не выходят.
- Правка: скрытые темы больше не идут строкой на каждую — одна строка «N tema · Færre enn tre svar på kvart av dei» (одна скрытая тема — по имени, как раньше). На тестовом клиенте 13 строк «Skjult» выталкивали с экрана то, что можно отметить. Тест добавлен в `test/kunde-innsikt.test.tsx`.
- Повторные прогоны на Node 22: `pnpm check` — EXIT 0 (admin 44 файла / 284 теста, api 43 / 330); на чистой базе `varde_rehearsal_innsikt2` — `test/insight`, `retention/forget`, `retention/handover`, `migrations`, `interviews/boundary`: 5 файлов / 34 теста; `e2e/innsikt.spec.ts` зелёный; `auditPage` на 1440/768/390/320 в обеих темах — 0 ошибок, предупреждения только `raw-id-in-text` на тестовых именах. Скриншоты `innsikt-*` пересняты после правки. База удалена.
- Не перепроверялось оркестратором: полный `pnpm test:integration` и полный e2e админки (прогоны кодера: 575 тестов и 61/61).

### Открытые вопросы к Oleksandr

1. **Решено 08.12: остаются вопросы** (`BESLUTNINGER.md`). «Tema» в концепте — шесть тем («Passord og innlogging» …). В шаблоне тем нет: балл риска есть у каждого вопроса с баллами, и сейчас «Tema» показывает эти вопросы (у tryggleik — около двадцати строк). Тема как среднее по разделу шаблона была бы новой метрикой вне контракта ADR-020.
2. Строка беседы показывает вопрос guide'а и оценку. В концепте заголовок — вывод («Ingen plan for drift …»): он лежит в поле «Konklusjon og tiltak» и выйдет из модуля `interviews` в 2.24 вместе с отчётом (решение 08.12, приёмка xhigh).
3. Вычитка новых строк на нюношке (список выше), плюс «N tema» и «Færre enn tre svar på kvart av dei».

## 2.24 — «Rapport»

Ветка `varde/kundeinnsikt-1` (после 2.23 = `509b643`), изменения в рабочем дереве, без коммита. Концепт — `design/kundeinnsikt/index.html` (`teiknRapport`, `teiknBygg`, `byggKort`, `teiknKlar`, `teiknArk`). Скриншоты и PDF — `evidence/stage-2/2e/rapport-*`.

### Что сделано

- Миграция `20261209100000_client_report` с `down.sql`:
  - `client_report` (один на клиента): шесть разделов, длина `kort|lang`, отметка «Eg har lese gjennom» (кто/когда), кто/когда сохранил PDF, `rev`, `updated_by/at`;
  - `client_report_item` (один на отметку, каскад с отметкой и отчётом): «med», область (6 из концепта + `anna`), срок, своё название (null = название источника), «Tilrådd oppfølging», комментарий клиенту, заметка «Til oss», статус `tom|utkast|godkjend`, происхождение `eige|mal`, длина черновика, кто/когда утвердил;
  - CHECK на тон, пару read_by/read_at, статус, происхождение, область, срок, длину; «godkjend» только с непустым комментарием и автором.
- API `api/admin/clients/:id/report` (модуль `insight`): GET (пункты создаются лениво для новых отметок; уровень по умолчанию из отметки, срок: kritisk → «Så snart som mogleg», bør → «Innan tre månader»), PUT поля отчёта и PUT поля пункта с `expect` и 409 (`current`, `updated_by`), approve, draft одного / всех пустых, export. Правка утверждённого комментария, названия или «Tilrådd oppfølging» возвращает пункт в «utkast» и снимает «прочитано»; заметка «Til oss» ничего не снимает. Export: ворота на сервере (есть пункты, нет пустых, нет черновиков, отмечено «прочитано», все источники доступны) — иначе 409 по-нюношкски; ставит `exported_by/at`, AuditLog `insight.report.export` (id отчёта, rev, число пунктов) и возвращает лист для печати (только утверждённое, без «Utkast»).
- «Skriv forslag» без LLM (`report-draft.ts`): находка — «{доля} {текст}. {действие правила}» (+ описание связанной меры каталога в «Utfyllande»), «Tilrådd oppfølging» = действие правила; тема — фразы зон из концепта плюс новая красная; беседа — только оценка, «Konklusjon og tiltak» и выбранные меры каталога. Черновик не перезаписывает чужое молча: `expect` = текущий комментарий, иначе 409. Заметка «Til oss» получает источник (`Funn-regel F12 · Seminartema: «…»`, `Henta frå publiserte samla tal. Ingen svar per person.`).
- Граница беседа → отчёт: `interviews/interview-draft.ts` читает только `rating`, `action` и выбранные меры; в лист идёт «ein samtale med leiinga» и дата; название пункта по умолчанию — текст вопроса guide'а. Имя, роль, ответ, заметки, summary/agreed/note беседы в отчёт, лист, AuditLog и `rapport.csv` не попадают (тесты `report-samtale.test.ts` ищут их и не находят; `boundary.test.ts` дополнен).
- Retention: forget по клиенту удаляет отчёты (dry run считает `report_items`), `deletion_request` перечисляет id отчётов, журнал удаляет их снова после restore; handover — `rapport.csv` и строка в LES-MEG.
- Админка: третья вкладка «Rapport» (`/admin/clients/<id>/rapport`) со счётчиком отметок; «Bygg rapporten» в панели «Høgdepunkt»; пустое состояние «Ingen høgdepunkt er valde enno.» + «Gå til Innsikt»; слева конструктор (разделы, «Lengd på forslaga», «Skriv forslag til alle (N)», карточки по областям, «Dette fungerer bra», блок «klar»), справа живой лист A4 (sticky); на узком экране сначала конструктор. Все тексты листа правятся в карточке (область, уровень, срок, название, «Tilrådd oppfølging», комментарий), заметка «Til oss» всегда видна. Фокус в поле карточки подсвечивает и прокручивает блок листа. Сохранение по полям (текст — через 700 мс, выбор — сразу), конфликт 409 — выбор «Behald mitt / Bruk deira». «Lagre som PDF» — сначала export на сервере, затем печать браузера только листа, который вернул сервер (`@media print`).
- Снятие отметки с комментарием в «Innsikt» спрашивает в диалоге приложения («Ta bort høgdepunktet frå rapporten?», «Behald» / «Ta bort»).
- AuditLog-подписи: `insight.report.draft|approve|read|export`.

### Проверки

Все прогоны на Node 22.

- `pnpm check` — EXIT 0: api unit 43 файла / 332 теста, admin unit 45 / 292 (новый `test/kunde-rapport.test.tsx`, 8 тестов: `aktive`/`klar`, лист, пустое состояние, группировка по областям, правка утверждённого → черновик и закрытые ворота, «прочитано», печать листа из export), runner 115, schema 70, rules 81, eslint-rules 135. Первый прогон `pnpm check`, шедший параллельно с integration, дал 1 падение `kunde-slett.test.tsx` по таймингу; отдельно 3/3 раза зелёный, повторный `pnpm check` — зелёный.
- `pnpm budget` — 847 файлов, 0 больше 700; новых файлов больше 500 строк нет (`report.test.ts` ужат до 494 выносом очистки в `report-support.ts`).
- `pnpm lint:privacy:selfcheck` — «bypass rejected (…)», без изменений.
- API integration, полный `pnpm test:integration` на чистой `varde_rehearsal_rapportfin` — 85 файлов (+2 skip) / 589 тестов (+9 skip), EXIT 0, 376 с. Новые: `test/insight/report.test.ts` (9), `report-samtale.test.ts` (3), `report-retention.test.ts` (2). Первый полный прогон упал на `1c-no-leak-routes` (см. «Инварианты»), после исправления — зелёный.
- Admin e2e, полный набор на чистой `varde_rehearsal_rapportfe2e` — 62/62 passed (2,4 мин). Новый `e2e/rapport.spec.ts`: отметить 3 → «Bygg rapporten» → вкладка «Rapport» (счётчик 3) → «Skriv forslag til alle (3)» → правка одного комментария (видна на листе сразу) → «Godkjenn» ×3 → «Eg har lese gjennom rapporten» → «Lagre som PDF» активна → export + `window.print` (заглушка) ровно 1 раз; лист печати без «Utkast»; `emulateMedia('print')`: лист виден, конструктор, вкладки и меню скрыты; `page.pdf()` → `rapport-utskrift.pdf`; роль, ответ и заметка беседы на листе отсутствуют; правка после export снова закрывает PDF; снятие отметки с комментарием в «Innsikt» спрашивает, «Behald» оставляет.
- `ui-layout-audit` (`auditPage` из временного спека, удалён): вкладка «Rapport» с 6 отметками во всех состояниях (godkjend, utkast, tom), 1440 / 768 / 390 / 320, светлая и тёмная.
  - Первый прогон: таблица «Prioriterte tiltak» шире листа (глобальный `table { min-width: 900px }` — видно и в PDF, текст обрезан), контраст «Skriv forslag» в тёмной теме 3,81:1, «Når» обрезано на 390. Исправлено: `.kr-ark .a-tabell { min-width: 0 }`, кнопка на `--lyng-600`, «Når» на всю строку.
  - Второй прогон: 0 находок, кроме `off-scale-spacing` (размеры из концепта) и `raw-id-in-text` (имя раунда фикстуры `e2e-admin-<uuid>`).
- Базы `varde_rehearsal_rapport*` удалены после прогонов.

### Инварианты

- Заметка «Til oss» не попадает ни в вид листа, ни в export (тест).
- Скрытая тема: нельзя ни написать черновик (400), ни включить, ни увидеть на листе; число скрытой темы не выходит ни в одном ответе.
- Черновик находки и темы содержит только числа из выпущенного результата (тест сравнивает все числа текста с выпущенными).
- Утверждение пустого комментария — 400; export с любым недостающим шагом — 409 с текстом шага; вторая сессия админа получает 409 с текущим значением.
- `1c-no-leak-routes`: первый полный прогон нашёл ключ `"answers"` в `sheet.tal` нового маршрута — переименован в `respondents` (инвариант не ослаблялся).

### Сверка с концептом (1440 / 768 / 390)

`rapport-konsept-{1440,768,390}.png` против `rapport-{1440,768,390}-light.png`: та же раскладка (конструктор слева, sticky лист справа; на 768/390 — одна колонка), те же разделы и подписи, чипы статуса, блок «klar» с тремя строками, отметкой «Eg har lese gjennom rapporten» и «Lagre som PDF», лист: шапка с логотипом, «IT-status for …», мета, Samandrag, Nøkkeltal (три плитки), таблица «Prioriterte tiltak», funn по областям, «Dette fungerer bra», «Grunnlaget for rapporten», подвал. Отличия — в разделе «Отклонения».

### Отклонения от концепта

- В концепте область, срок, название и строка действия уже готовы; в реальных источниках их нет, поэтому в карточке есть поля «Område», «Nivå», «Når» (не для «I orden»), «Tittel», «Tilrådd oppfølging». Область по умолчанию — «Anna».
- Ассистента (LLM) нет: чип черновика — «Utkast» (не «Utkast frå assistenten»), во время записи — «Skriv …»; подписи «assistenten» в плейсхолдере заменены.
- «Svar frå tilsette» — только число ответов (без «av 17»: численности сотрудников в Varde нет).
- Nøkkeltal — из последнего выпущенного раунда клиента.
- Предложение «N punkt må følgjast opp, M bør rettast, og K er i orden» опускает нулевые части («2 punkt må følgjast opp og 1 er i orden»).

### Новые строки на нюношке (нет в концепте) — на вычитку Oleksandr

UI:
- «Rapport» (вкладка), «Bygg rapporten», «Hentar rapporten …», «Ingen høgdepunkt av denne typen er valde.», «{N} tiltak, sorterte etter kor mykje det hastar.»
- карточка: «Område», «Nivå», «Når», «Ikkje sett», «Tittel», «Tilrådd oppfølging», «Anna», «Ikkje med», «Utkast», «Skriv …», «Skriv eit forslag» (для скринридера), плейсхолдер «Skriv kommentaren til kunden, eller trykk «Skriv forslag».», «Kommentar til kunden: …», «Til oss: …» (имена полей)
- конфликт: «Ein annan skjerm endra dette samtidig. Det som står no, er lagra.», «Vel kva som skal stå i feltet som er endra.»
- диалог: «Ta bort høgdepunktet frå rapporten?», ««…» har ein kommentar i rapporten. Kommentaren og notatet til oss blir borte saman med høgdepunktet.», «Behald», «Ta bort»
- лог: «Forslag til rapport skrive», «Kommentar i rapport godkjend», «Rapport lesen gjennom», «Rapport lagra som PDF»

Черновики и лист:
- красная зона: «Her er risikoen høg, og vi tilrår å setje i gang tiltak så snart som mogleg.» / «Vardahei IT kan hjelpe med å velje kva som bør gjerast først.»
- беседа: «I samtalen med leiinga vart dette vurdert som «…».»; заметки «Funn-regel F12», «Seminartema: «…»», «Henta frå publiserte samla tal. Ingen svar per person.»
- лист: «Rapporten byggjer på svar frå N tilsette og ein samtale med leiinga.», «N samtalar med leiinga», «Det viktigaste først: …», грунн: «Kartlegginga «…» blant dei tilsette (N svar, avslutta d. månad) og ein samtale med leiinga d. månad år. Svar frå tilsette er viste samla. Grupper under tre personar er ikkje med.», «Ingen høgdepunkt er med i rapporten enno.»

API:
- «PDF-en kan lagrast når alle kommentarane er skrivne og godkjende.», «Hak av at du har lese gjennom, så kan du lagre.», «Kjelda er ikkje tilgjengeleg lenger, så punktet kan ikkje takast med.», «Rapporten er endra. Last sida på nytt.», «Skriv kommentaren før du godkjenner.», «Skriv dette på éi linje.», «Teksten har teikn som ikkje kan lagrast.», «… er for lang.»

Handover:
- `rapport.csv` (после приёмки, только одобренные комментарии): «Høgdepunkt;Nivå;Med;Område;Når;Tittel;Tilrådd oppfølging;Kommentar;Godkjend av;Godkjend»
- LES-MEG (после приёмки): «Kommentarane Vardahei IT har godkjent til rapporten, er i rapport.csv.»

### Открыто

- PDF собирает браузер (печать); Varde хранит только отметку, кто и когда сохранил, не сам файл. Номера страниц и шапка на каждой странице — нет (одна страница в тестах помещается; длинный отчёт переносится по блокам).
- Обновление «Innsikt» после правок в «Rapport» в e2e пришло не через SSE, а только после перечтения: в первом прогоне снятие отметки сразу после возврата на «Innsikt» прошло без вопроса (старый кэш без `has_comment`). Исправлено: каждое сохранение в «Rapport» перечитывает весь ключ `['innsikt', client]`. Причину запоздавшего SSE не искал.
- Дата листа — месяц текущего дня («Desember 2026»), не дата export.
- Выкатка, вычитка нюношка и приёмка — за Oleksandr; в коммит не вошло ничего.

### Проверка оркестратора и приёмка (08.12, после кодера)

Приёмка рискованной части (граница «беседа → отчёт», gate экспорта): чистая сессия Opus xhigh, только чтение. Утечек имени, роли, дословного ответа, заметки к ответу, итога и заметки беседы в GET, черновиках, export, печатном DOM, AuditLog, 409 и `rapport.csv` не найдено. Замечания и что сделано:

| Замечание приёмки | Решение |
|---|---|
| Заметка «Til oss» и неодобренные черновики попадали в handover (`rapport.csv`), который получает клиент | Исправлено: в `rapport.csv` только одобренные комментарии, без «Til oss» и без статуса; LES-MEG, RETENTION.md, ADR-017 обновлены. Решение можно пересмотреть — см. «Открытые вопросы» |
| «Eg har lese gjennom» не привязано к прочитанному: другой экран мог изменить текст, а отметка ставилась | Исправлено: GET отдаёт отпечаток печатного листа (`report.mark`), отметка ставится только с этим отпечатком (`seen`), сервер хранит его (`read_mark`); export печатает лист только с тем же отпечатком, иначе 409 «Rapporten er endra sidan du las han…» и отметка снимается |
| «Godkjenn» сверял только комментарий: заголовок и строка «Tilrådd oppfølging», изменённые с другого экрана, одобрялись не глядя | Исправлено: «Godkjenn» передаёт заголовок и строку, сервер сверяет (409) |
| Источник меняется после одобрения (беседу открыли заново и сменили оценку, раунд выпустили заново, вышел новый раунд, отметку сняли на «Innsikt») — одобрение и отметка оставались | Исправлено: при одобрении сохраняется отпечаток источника (`approved_mark`: заголовок, зона и балл, фраза находки, оценка); если источник говорит другое, комментарий снова «Utkast» с пояснением «Kjelda er endra sidan du godkjende…»; отметку «прочитал» закрывает отпечаток листа |
| Текст из беседы переживал удаление беседы или её перенос другому клиенту | Исправлено: отметка вопроса беседы и её строка отчёта удаляются вместе с беседой (удаление раунда и беседы, перенос «Feil kunde», журнал после restore) — `interviews/interview-highlights.ts` |
| После export лист оставался в странице: повторная печать из меню браузера шла мимо gate и AuditLog; открытая форма «Endre kunden» печаталась над листом | Исправлено: лист убирается по `afterprint`; форма и диалоги скрыты в печати |
| «Skriv på nytt» молча заменял текст, написанный рукой | Исправлено: правка человеком делает комментарий «своим» (`eige`), перед заменой диалог «Skrive over kommentaren?» |
| Тесты не ловили: сброс отметки для «med»/область/срок/уровень/раздел, второй вопрос той же беседы, печать неодобренного пункта | Добавлены `report-stale.test.ts` (7 тестов), `report-draft.test.ts` (8 unit), маркеры второго вопроса в `report-samtale.test.ts` |
| `interview-insight.question` читал всю строку беседы (`include`) | Исправлено: `select` только нужных колонок |
| «Grunnlaget»: год только у последней даты, раунды не по дате; «1 utkast er ikkje godkjende», «1 tiltak, sorterte», счёт tiltak без строки действия | Исправлено |
| Окно в миллисекунды между чтением источника и блокировкой строки (TOCTOU); число ответов в «Samandrag» берётся из раундов пунктов, в «Nøkkeltal» — из последнего раунда | Оставлено: первое закрывает отпечаток листа при export, второе расходится только когда пункты взяты из старого раунда |

Правки оркестратора сверх приёмки:

- Черновик для беседы использует критерий гайда для поставленной оценки («Manglar når …», решение 08.12 называет критерии источником): коротко — оценка и «Konklusjon og tiltak», а пока вывода нет — критерий; «Utfyllande» — оценка, критерий, вывод, описания выбранных мер. Критерий — текст гайда, одинаковый для всех клиентов.
- Заголовок пункта из беседы по умолчанию — короткое имя вопроса из гайда («Kven har IT-ansvaret»), а не весь вопрос; у гайда без коротких имён — сам вопрос.
- Карточка: поле «Tittel i rapporten» открывается карандашом (в концепте заголовок — просто текст), срок не дублируется строкой над выпадающим списком; поля текста подстраивают высоту при изменении ширины.
- Вкладка «Rapport»: счётчик стоял под словом — теперь рядом, как в концепте. На телефоне (≤640 px) панель «klar» не липнет к низу (закрывала половину экрана).

Мутации (ломал код, смотрел, ловят ли тесты): ответ собеседника в черновике — поймано (2 теста); export без «прочитал» — поймано; чужой клиент в ссылке на беседу — поймано; заметка не снимает отметку / любое поле не снимает — поймано (3 теста); «Utkast» в печатном листе — поймано; печать неодобренного пункта — не ловилось (закрыто gate), добавлен прямой unit-тест.

Новые строки на нюношке после приёмки — на вычитку: «Rapporten er endra sidan du las han. Les gjennom på nytt og hak av.», «Kjelda er endra sidan du godkjende. Les over og godkjenn på nytt.», «Tittel i rapporten», «Endre tittelen», диалог «Skrive over kommentaren?» — «Kommentaren til «…» er skriven eller endra for hand. Eit nytt forslag kjem i staden for han.», кнопки «Behald teksten» и «Skriv forslag», «1 utkast er ikkje godkjent», «1 tiltak, sortert etter kor mykje det hastar.»

Команды оркестратора после всех правок (Node 22, чистые базы `varde_rehearsal_*`, удалены после прогона):

- `pnpm check`: EXIT 0 (admin 45 файлов / 297 тестов, api unit 44 / 340, runner 115, schema 70, rules 81, eslint-rules 135).
- `pnpm budget`: 850 файлов, 0 больше 700. `pnpm lint:privacy:selfcheck`: «bypass rejected (…)».
- Полный `pnpm test:integration`: 86 файлов (+2 skipped) / 596 тестов (+9 skipped), EXIT 0, 388 с.
- Полный admin e2e: 62/62 (2,2 мин); `rapport.spec.ts` заново записал `rapport-utskrift.pdf`.
- `ui-layout-audit` (`auditPage`) на вкладке «Rapport» во всех состояниях карточки, 1440/768/390/320, светлая и тёмная: ошибок нет; остались `raw-id-in-text` (имя тестового раунда) и `off-scale-spacing` (размеры концепта). По ходу исправлено: поля текста обрезались после сужения окна (`textarea-clipped` на 390 и 320), счётчик на вкладке стоял под словом, панель «klar» на телефоне закрывала половину экрана.
- Не проверено: Safari/WebKit и Firefox (печать и `afterprint`), реальные данные, прод.


## После первого прогона CI на PR #15 (09.12)

CI на `e3da187` не был зелёным по двум причинам; обе исправлены отдельным коммитом.

| Job | Что упало | Причина | Исправление |
|---|---|---|---|
| `image` | `infra/backup/test/roundtrip.sh`: «recipients.txt has 0 age keys» | Не из PR. Образ `varde-backup` собирается из `postgres:17-alpine` без фиксации версий; в Alpine 3.25 пришёл age 1.4.0, где `age-keygen` по умолчанию создаёт post-quantum ключ (`age1pq1…`, около 2000 знаков). `check_recipients` в `backup.sh` принимает только X25519 (`age1` + 58 знаков) | Тест просит классический ключ: `age-keygen -pq=false`, а на старом age (флага нет) — как раньше. `backup.sh` не менялся |
| `e2e` (один прогон из двух) | `rapport.spec.ts`: после клика «Lagre som PDF» печати нет | Дефект страницы, не только теста. Панель «Klar til sending» отключалась на время любого фонового чтения отчёта (`report.isFetching`); клик, попавший в эти ~90 мс, пропадал без сообщения. В trace: чтение началось в 57.882, клик в 57.888, запроса `export` нет | Панель больше не отключается на время чтения. Защита остаётся на сервере: отметка о прочтении принимается только с отпечатком листа (`seen`), export сверяет отпечаток сам |

Проверка: новый unit-тест «keeps «Lagre som PDF» open while the report is read again in the background» падает на прежнем поведении и проходит на новом; `rapport.spec.ts` и `innsikt.spec.ts` 4 раза подряд на чистых базах — 4 из 4; `pnpm check` зелёный (админка 298 тестов); `backup.test.sh` на свежем образе (age 1.4.0) — «roundtrip: 0 failed», помощник проверен и на age 1.2.1.

Открытый вопрос для Oleksandr (§9.1 `infra/README.md`, ключи backup): на машине с age ≥ 1.4 команда `age-keygen -o ~/varde-age.key` из инструкции даст post-quantum ключ, который `backup.sh` отклонит. Либо в инструкции писать `age-keygen -pq=false`, либо разрешить такие ключи в `check_recipients` — решение за ним, код backup не трогал.

Решение по вопросу о ключах (09.12, Oleksandr поручил решить): backup остаётся на X25519. `infra/README.md` §9.1 теперь даёт `age-keygen -pq=false`; `check_recipients` в `backup.sh` отклоняет ключ `age1pq1…` с подсказкой (раньше сообщил бы только «has 2 age keys, 3 needed»); в `roundtrip.sh` на это отдельная проверка. Причина выбора: age отказывается смешивать два вида ключей в одном файле (проверено на 1.4.0: «can't mix post-quantum and classic recipients»), а X25519 читает любая версия age. `backup.test.sh`: «roundtrip: 0 failed».
