# Vardahei kartlegging и Varde — с чего начать

| Что нужно | Где |
| --- | --- |
| Контекст проекта и правила | `CLAUDE.md`; для Codex — `AGENTS.md` |
| Что открыто сейчас | `docs/BACKLOG.md`, первый раздел |
| Статус каждой задачи Varde | `docs/varde/STAGES.md` |
| Решения с датами и причинами | `docs/BESLUTNINGER.md` |
| Какие файлы читать под задачу | `docs/varde/AI_CONTEXT_MAP.md` |
| Выкатка, бэкап, VPS | `varde/infra/README.md` |
| Эксплуатация и качество | `docs/varde/IMPROVEMENT-PLAN.md` |

Прод Varde: https://varde.vardahei.tech. Версия — в `/health`.

## Запуск проверок

Нужны Node 22, pnpm 11 и Docker (Postgres для интеграционных тестов).

```bash
cd varde
pnpm install
pnpm check        # lint, test, build во всех пакетах
pnpm budget       # размер файлов
pnpm ci:local     # тот же набор, что в GitHub Actions: infra/ops/LOCAL-CI.md
```

`kartlegging/` — старое приложение, остановлено после cutover 16.10. Как оно устроено — `docs/kartlegging-teknisk.md`.

Всё, что видят клиенты, — на нюношке. Документы и общение — по-русски.
