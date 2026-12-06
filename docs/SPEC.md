# SPEC — The Feelings Diary (пересборка)

Версия: 0.1 (фаза 0). Владелец: Max Boguslavskiy. Источник поведения —
исходный сайт `thefeelingsdiary.ru` (восстановлено по бандлу `main.29b9ecaa.js`).

## 1. Цель

Анонимный дневник настроения, который (а) сохраняет записи только в браузере
пользователя, (б) помогает увидеть динамику настроения, (в) делает анализ текста
на устройстве, (г) не требует аккаунта, сервера и сети.

## 2. Пользовательские истории (MVP)

| ID | История | Приёмка |
|---|---|---|
| US-1 | Как пользователь, я пишу запись с форматированием и настроением, и она сохраняется без кнопки «Сохранить» | запись переживает reload; форматирование (B/I/U/code, H1–H6, quote, codeblock, списки) сохраняется |
| US-2 | Как пользователь со старым дневником, я переношу записи одной кнопкой и вижу отчёт | N записей перенесено, plaintext совпадает побайтно, есть откат |
| US-3 | Как пользователь, я отмечаю настроение одним касанием, даже без текста | тап по настроению создаёт запись с пустым телом; текст можно добавить позже |
| US-4 | Как пользователь, я нахожу запись по слову из заголовка или тела | поиск находит по подстроке, подсвечивает совпадение |
| US-5 | Как пользователь, я вижу записи по месяцам и листаю их | месячные заголовки, подгрузка при скролле |
| US-6 | Как пользователь, я забираю свои данные | экспорт JSON (полный), Markdown, печать в PDF |
| US-7 | Как пользователь, я не теряю дневник при очистке кэша | предупреждение + напоминание о бэкапе + `navigator.storage.persist()` |
| US-8 | Как пользователь, я вижу подсказку настроения, но решаю сам | подсказка T0/модели помечена источником, отключается, не перезаписывает выбор |
| US-9 | Как пользователь, я работаю офлайн | приложение стартует офлайн, запись создаётся офлайн |

## 3. Модель данных

```ts
type Mood = 'good' | 'normal' | 'terrible';           // зелёный / жёлтый / красный

interface Entry {
  id: string;              // uuid v4 (старый числовой id сохраняется в legacyId)
  createdAt: string;       // ISO 8601
  updatedAt: string;
  title: string;           // может быть пустым (US-3)
  mood: Mood | null;       // null = пользователь ещё не выбрал
  doc: TipTapJSON;         // документ редактора
  text: string;            // производный plaintext: поиск, статистика, ML
  legacyId?: number;       // id из localStorage["entries"] (число, может повторяться)
  legacyCreated?: string;  // created как есть: (new Date).toString() из старого дневника
  analysis?: Analysis;     // кэш ML по версии текста
}

interface Analysis {
  textHash: string;        // sha256(text)
  source: 'rules' | 'model';
  mood: Mood | null;
  confidence: number;
  provenance: { model?: string; revision?: string; dtype?: string;
                device?: 'webgpu' | 'wasm'; truncated?: boolean };
  createdAt: string;
}
```

Хранилище: IndexedDB `tfd` v1 — `entries` (keyPath `id`, индексы `createdAt`,
`mood`), `meta` (`schemaVersion`, `settings`, `mlState`, `legacyBackup`,
`lastMigration`).

## 4. Миграция (обязательна)

Источник: `localStorage["entries"]` — JSON-массив записей вида

```ts
interface LegacyEntry {
  color: 'red' | 'green' | 'yellow' | null;  // enum темы, НЕ 'Good'/'Terrible'/'Normal'
  id: number;                                // id = entry?.id ?? entries.length → повторяется
  content: string;                           // JSON.stringify(RawDraftContentState), т.е. СТРОКА
  created: string;                           // (new Date).toString(), напр.
                                             // "Mon Dec 07 2026 00:20:04 GMT+0300 (Moscow Standard Time)"
  title: string;
}
```

Факты подтверждены по живому бандлу `main.29b9ecaa.js` (см. `ADR-004`):
`Good`/`Terrible`/`Normal` — отдельный enum **подписей**; в `color` лежит
`red`/`green`/`yellow`; `content` — строка JSON; `created` — локализованный
`Date.toString()`; `id` — число и переиспользуется после удаления.

1. Авто-бэкап сырой строки в `meta.legacyBackup` + предложение скачать JSON.
2. Dry-run экран: количество записей, сколько с форматированием, предпросмотр 3
   записей до/после.
3. Конвертация `RawDraftContentState → TipTap JSON` (`JSON.parse(content)`):
   `unstyled→paragraph`, `header-one…six→heading(level)`,
   `blockquote→blockquote`, `code-block→codeBlock`,
   `unordered-list-item/ordered-list-item→bulletList/orderedList`,
   inline `BOLD/ITALIC/UNDERLINE/CODE→bold/italic/underline/code`,
   `atomic` и `entityMap` — в отчёт как неподдержанные.
   Настроение: `green→good`, `yellow→normal`, `red→terrible`;
   терпимые алиасы (`Good`/`Terrible`/`Normal`, `#A3D84D`/`#E9C056`/`#F66C63`)
   приводятся к тем же значениям; `null` остаётся `null`; прочее — `mood: null`
   и запись попадает в отчёт «требует внимания» (молча не угадываем).
   Время: `createdAt` — ISO из `new Date(created)` с regex-фолбэком на
   локализованный хвост; исходная строка сохраняется в `legacyCreated`.
   Группировка по месяцам — по локальной дате, как в старом сайте.
4. Сверка: `plaintext(doc) === plaintext(raw)` побайтно, иначе запись помечается
   «требует внимания» и не мигрируется молча.
5. `localStorage` не удаляется до подтверждения; откат одной кнопкой; повторный
   запуск идемпотентен (ключ — `legacyId` + `created`).

## 5. Паритет с исходным сайтом

Обязательно в 1.0: список по месяцам, floating add, просмотр/редактирование
записи, inline-переименование заголовка, пикер настроения (3 состояния),
поиск, тулбар редактора, экспорт в PDF, PWA-манифест, светлая тема.

Осознанно меняем: Draft.js → TipTap; JSS → CSS-переменные (файлы
`src/app/styles/`); `localStorage` → IndexedDB; jsPDF+html2canvas (~1 МБ) →
печать через `@media print`; Яндекс.Метрика/Webvisor → удалены.

### 5.1 Типографика и каркас (TFD-1.17)

Типографика и «скелет» экрана переносятся 1:1 из инлайн-стилей исходного сайта
(`<style data-meta="Themed">` + компонентные JSS):

| Элемент | Значение legacy | Где |
|---|---|---|
| `body` / `p` | Nunito 400 16/24 · 14/24 | `global.css` `--type-body` / `--type-p` |
| `h1…h6` | 96/112 300 · 60/72 300 · 48/56 400 · 34/36 400 · 24/24 400 · 20/24 500 | `--type-h1…h6` |
| `sub` / `button` | 16/24 400 · 14/16 500 | `--type-sub` / `--type-button` |
| Бренд, месяц | Nunito 800 20/24, `rgba(70,70,70,.3)`, tracking .15px | `--type-brand`, `--type-month`, `--color-month` |
| Заголовок записи | Nunito 700 14px, margin-top 12 | `--type-entry-title` |
| Текст записи | Nunito 400 13.2/19.2, `#717885` | `--type-entry-text` |
| Дата | Roboto 400 12/24, `#B8BCC2` | `--type-date`, `--color-text-faint` |
| Поле заголовка | Roboto 500 20/28, ls .15, placeholder .3 | `--type-field` |
| Шапка / FAB / соц-иконки | 56px · 56px + иконка 24px · 32px | `--size-toolbar`, `--size-fab`, `--size-social` |
| Футер (TFD-1.18) | две полосы: статус справа + соц-строка `#F6F6F6`, иконки 32×32 (VK, Alpha Function) | `.app-footer`, `--size-social` |

Шрифты — только локальные `@fontsource/nunito` + `@fontsource/roboto` 5.3.0
(OFL-1.1), подмножества cyrillic + latin, импорты в `src/main.tsx`. Контракт
значений проверяет `make styles-check` (`scripts/check-styles.mjs`), он же
запрещает `url(http…)` в CSS и требует `.woff2` в `dist`.

## 6. Нефункциональные требования

| Свойство | Требование | Как проверяем |
|---|---|---|
| Приватность | 0 запросов к сторонним origin | Playwright перехватывает все запросы, тест падает при чужом origin |
| Приватность | нет Webvisor/аналитики, шрифты локальные | `make styles-check`: нет `url(http…)`, woff2 только из `dist/assets` |
| Приватность | шрифты: cyrillic+latin, только нужные веса (14 файлов, ~188 КиБ в сборке) | `make styles-check` печатает count/КиБ, браузер грузит лишь совпавшие `unicode-range` |
| Офлайн | старт и создание записи без сети | e2e с `context.setOffline(true)` |
| Производительность | первый экран < 150 КБ gzip JS | `vite build` + budget-check |
| Производительность | поиск по 2 000 записям p95 < 20 мс | бенч в 1.15 |
| Надёжность | данные не теряются при миграции | 6 фикстур + побайтовая сверка |
| Доступность | клавиатурная навигация, `aria-label` у иконочных кнопок | axe-проверка в e2e |

## 7. Вне scope 1.0

Синхронизация между устройствами, аккаунты, шаринг, шифрование паролем
(Фаза 3), колесо эмоций (Фаза 3), мультиязычный UI, импорт из сторонних
дневников (Фаза 3), серверная аналитика (не будет никогда).

## 8. Критерии приёмки релиза 1.0

- `make ci-critical` и `make e2e` зелёные на Node 24.
- Миграция на 6 фикстурах: 100% записей, plaintext побайтно, откат работает.
- e2e: 0 cross-origin запросов, офлайн-старт, CRUD + reload.
- Бандл первого экрана < 150 КБ gzip; PDF печатается штатным диалогом.
- T0-подсказка: согласие с метками пользователя ≥ 0.70 macro на 60 записях,
  иначе выключена флагом по умолчанию.
