import type { Mood } from '@/entities/entry/schema';

/**
 * Golden-фикстуры миграции (TFD-1.4).
 *
 * Форма повторяет реальные данные `localStorage["entries"]` (сверено с живым
 * бандлом `main.29b9ecaa.js` и записью владельца от 2026-12-07):
 * `content` — строка JSON, `created` — `Date.toString()`, `color` — enum темы.
 * Тексты записей нейтральные: содержимое дневника в репозитории не живёт.
 *
 * `expected*` заполнены руками — независимо от конвертера, иначе тест проверял
 * бы сам себя.
 */

export interface LegacyFixture {
  readonly name: string;
  /** Массив записей ровно в том виде, в каком он лежит в localStorage. */
  readonly payload: readonly unknown[];
  /** Ожидаемый plaintext каждой записи. */
  readonly expectedPlaintext: readonly string[];
  /** Ожидаемое настроение каждой записи. */
  readonly expectedMood: readonly (Mood | null)[];
  /** Пометки о неподдержанном, которые обязан вернуть конвертер. */
  readonly expectedUnsupported: readonly string[];
  /**
   * Пометки уровня плана миграции: к конвертеру добавляется, например,
   * неизвестный цвет настроения. По умолчанию совпадает с `expectedUnsupported`.
   */
  readonly expectedIssues?: readonly string[];
}

const raw = (blocks: readonly unknown[], entityMap: Record<string, unknown> = {}): string =>
  JSON.stringify({ blocks, entityMap });

const draftBlock = (
  text: string,
  type: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> => ({
  key: 'a4cvk',
  text,
  type,
  depth: 0,
  inlineStyleRanges: [],
  entityRanges: [],
  data: {},
  ...extra,
});

const entry = (fields: Record<string, unknown>): Record<string, unknown> => ({
  color: 'green',
  id: 0,
  created: 'Mon Dec 07 2026 00:20:04 GMT+0300 (Moscow Standard Time)',
  title: 'Запись',
  ...fields,
});

export const LEGACY_FIXTURES: readonly LegacyFixture[] = [
  {
    // Ровно форма записи владельца: id 0, color green, дата с локализованным хвостом.
    name: 'simple',
    payload: [
      entry({
        content: raw([draftBlock('hello diary', 'unstyled')]),
      }),
    ],
    expectedPlaintext: ['hello diary'],
    expectedMood: ['good'],
    expectedUnsupported: [],
  },
  {
    name: 'formatting',
    payload: [
      entry({
        color: 'yellow',
        content: raw([
          draftBlock('жирный и курсив и код', 'unstyled', {
            inlineStyleRanges: [
              { offset: 0, length: 13, style: 'BOLD' },
              { offset: 0, length: 6, style: 'ITALIC' },
              { offset: 18, length: 3, style: 'CODE' },
            ],
          }),
          draftBlock('подчёркнутый', 'unstyled', {
            inlineStyleRanges: [{ offset: 0, length: 12, style: 'UNDERLINE' }],
          }),
        ]),
      }),
    ],
    expectedPlaintext: ['жирный и курсив и код\nподчёркнутый'],
    expectedMood: ['normal'],
    expectedUnsupported: [],
  },
  {
    name: 'headers',
    payload: [
      entry({
        content: raw([
          draftBlock('первый уровень', 'header-one'),
          draftBlock('второй уровень', 'header-two'),
          draftBlock('третий уровень', 'header-three'),
          draftBlock('четвёртый', 'header-four'),
          draftBlock('пятый', 'header-five'),
          draftBlock('шестой', 'header-six'),
          draftBlock('цитата', 'blockquote'),
          draftBlock('обычный абзац', 'unstyled'),
        ]),
      }),
    ],
    expectedPlaintext: [
      [
        'первый уровень',
        'второй уровень',
        'третий уровень',
        'четвёртый',
        'пятый',
        'шестой',
        'цитата',
        'обычный абзац',
      ].join('\n'),
    ],
    expectedMood: ['good'],
    expectedUnsupported: [],
  },
  {
    name: 'lists',
    payload: [
      entry({
        color: 'red',
        content: raw([
          draftBlock('маркер один', 'unordered-list-item'),
          draftBlock('вложенный', 'unordered-list-item', { depth: 1 }),
          draftBlock('ещё глубже', 'unordered-list-item', { depth: 2 }),
          draftBlock('маркер два', 'unordered-list-item'),
          draftBlock('нумерованный', 'ordered-list-item'),
          draftBlock('нумерованный два', 'ordered-list-item'),
        ]),
      }),
    ],
    expectedPlaintext: [
      'маркер один\nвложенный\nещё глубже\nмаркер два\nнумерованный\nнумерованный два',
    ],
    expectedMood: ['terrible'],
    expectedUnsupported: [],
  },
  {
    name: 'code',
    payload: [
      entry({
        content: raw([
          draftBlock('', 'unstyled'),
          draftBlock('строка 1\nстрока 2', 'code-block'),
          draftBlock('', 'code-block'),
        ]),
      }),
    ],
    expectedPlaintext: ['\nстрока 1\nстрока 2\n'],
    expectedMood: ['good'],
    expectedUnsupported: [],
  },
  {
    // Самая «грязная» запись: null/неизвестный цвет, русская локаль даты,
    // строковый id, atomic-блок, entityRanges и неизвестный тип блока.
    name: 'edge',
    payload: [
      entry({
        id: '7',
        color: null,
        created: 'Mon Dec 07 2026 00:20:04 GMT+0300 (Москва, стандартное время)',
        content: raw([
          draftBlock('', 'atomic'),
          draftBlock('со ссылкой', 'unstyled', {
            entityRanges: [{ offset: 3, length: 7, key: 0 }],
          }),
          draftBlock('неизвестный блок', 'text-align-center'),
        ]),
      }),
      entry({
        id: 7,
        color: 'pink',
        created: 'Tue Dec 08 2026 10:00:00 GMT+0300 (Moscow Standard Time)',
        content: raw([draftBlock('вторая запись с тем же id', 'unstyled')]),
      }),
    ],
    expectedPlaintext: ['\nсо ссылкой\nнеизвестный блок', 'вторая запись с тем же id'],
    expectedMood: [null, null],
    expectedUnsupported: ['atomic-block', 'entity-range', 'unknown-block-type:text-align-center'],
    expectedIssues: [
      'atomic-block',
      'entity-range',
      'unknown-block-type:text-align-center',
      'unknown-color:pink',
    ],
  },
];
