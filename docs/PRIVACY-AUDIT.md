# PRIVACY-AUDIT — аудит приватности и CSP (TFD-3.6)

Дата: 2026-12-13. Область: сборка `dist/` + исходники. Связанные: `docs/SPEC.md`
§6, `docs/ADR-003-wasm-boundaries.md` §CSP, `docs/MIGRATION.md`; реализовано в
`TFD-1.9`, гейт — `scripts/check-privacy.mjs` (`make privacy-check`).

## Итог

| Проверка | Команда | Результат |
|---|---|---|
| Аналитика (`metrika`/`mc.yandex`) только в `src/features/analytics/`, Webvisor нет | `make privacy-check` | ✅ |
| `<meta name="referrer" content="no-referrer">` | `make privacy-check` | ✅ |
| CSP-meta в `dist/index.html` с обязательными директивами | `make privacy-check` | ✅ |
| Локальные шрифты, 0 cross-origin, `.woff2` в сборке | `make styles-check` | ✅ 14 файлов, 188.0 КиБ |
| PWA: манифест/SW/`link rel=manifest`, без inline `<script>` | `make pwa-check` | ✅ |
| 0 cross-origin в рантайме без согласия + офлайн-старт | `yarn playwright test e2e/privacy.spec.ts` | ✅ 2 passed |
| Согласие на статистику: отказ → 0 запросов, согласие → тег Метрики | `yarn playwright test e2e/consent.spec.ts` | ✅ 2 passed |
| Веса/wasm только со своего origin | `models.manifest.json` (`origin.weights=/models`, `allowRemoteModels=false`), ADR-003 | ✅ |

## CSP в собранном `dist/index.html`

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self';
img-src 'self' data:; style-src 'self' 'unsafe-inline'; base-uri 'self';
form-action 'self'
```

- `script-src 'self' 'wasm-unsafe-eval'` — **без** `'unsafe-inline'`; `'wasm-unsafe-eval'`
  обязателен для `onnxruntime-web` (ADR-003), без него инференс не стартует.
- При сборке с `VITE_YM_COUNTER_ID` (ADR-007) в `script-src` добавляются домены
  Метрики и `'unsafe-eval'` (её `util.js` вызывает `eval`); без счётчика — строгая
  политика `'self'` без eval.
- `connect-src 'self'` + `default-src 'self'` — сеть только на свой origin; чужие
  запросы блокируются и политикой, и e2e (`e2e/privacy.spec.ts`).
- `img-src 'self' data:` — иконки/инлайн `data:` разрешены, сторонние — нет.
- `style-src 'self' 'unsafe-inline'` — **сохранён** в текущей сборке. Снятие
  требует выноса рантайм-инлайн-стилей (Vite/ProseMirror-TipTap) в файлы; это
  отдельный follow-up, а не блокер приватности (inline-стили не исполняют код).

## Что проверили и почему этого достаточно

- **Аналитика только по согласию (ADR-007)**: `check-privacy.mjs` разрешает
  строки `metrika`/`mc.yandex` только в `src/features/analytics/` (consent-модуль
  с ленивым лоадером), в остальных файлах — запрет. Webvisor не подключается;
  без согласия `e2e/privacy.spec.ts` подтверждает 0 сторонних запросов.
- **Referrer не утекает**: `index.html` содержит `no-referrer`; проверяется тем же
  скриптом.
- **CSP в сборке**: плагин `tfd-csp-meta` (`vite.config.ts`, `apply: 'build'`)
  инжектит `<meta http-equiv="Content-Security-Policy">`; наличие и обязательные
  директивы проверяются по `dist/index.html` (Vite сериализует `'` как `&#39;`,
  скрипт декодирует перед сравнением).
- **0 cross-origin в рантайме**: `e2e/privacy.spec.ts` перехватывает ВСЕ запросы
  страницы и падает на любом чужом origin; второй тест — офлайн-старт на precache
  service worker. Прогон: 2 passed.
- **Шрифты локальные**: `@fontsource/nunito` + `@fontsource/roboto` 5.3.0
  бандлятся в `dist/assets`; `check-styles.mjs` запрещает `url(http…)` в CSS,
  печатает count/КиБ woff2 (14 файлов / 188 КиБ) и требует `.woff2` в сборке.
- **Веса/wasm со своего origin**: `models.manifest.json` фиксирует
  `origin.weights=/models` и `allowRemoteModels=false`; ORT-рантайм бандлится с
  контент-хэшем (ADR-003 §Бюджет), внешние CDN запрещены.

## Как воспроизвести

```bash
make build            # собрать dist (CSP инжектится плагином tfd-csp-meta)
make privacy-check    # analytics / referrer / CSP
make styles-check     # локальные шрифты, 0 cross-origin
make pwa-check        # манифест / service worker / link rel=manifest
yarn playwright test e2e/privacy.spec.ts   # 0 cross-origin + офлайн-старт
yarn playwright test e2e/consent.spec.ts   # согласие: отказ/принятие (сборка с VITE_YM_COUNTER_ID)
```

## Остаточные риски / follow-up (вне TFD-3.6)

1. `style-src 'unsafe-inline'` — снять, если сборка позволит (вынести
   рантайм-стили TipTap в файлы); сейчас не блокер (inline-стили не код).
2. `frame-ancestors 'none'` — header-директива, в `<meta>` не работает: выставлять
   на хостинге (nginx, `docs/MIGRATION.md`), вместе с `X-Frame-Options`,
   `Cross-Origin-Opener-Policy`/`Embedder-Policy` (COOP/COEP — для threaded WASM).
3. Телеметрия инструментов сборки — отсутствует; проверено `check-privacy.mjs`.

## Вывод

Приватностный контракт SPEC §6 выполняется, гейт автоматизирован
(`make privacy-check` входит в `make check` и `make ci-critical`). Отдельного
кодового объёма у TFD-3.6 нет: техническая часть сделана в `TFD-1.9`, эта задача
закрывается данным отчётом. С 2026-12-23 добавлена аналитика по согласию
(ADR-007): Яндекс.Метрика — только по `granted`, Webvisor нет, Google Search
Console — meta-верификация без трекинга.
