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
