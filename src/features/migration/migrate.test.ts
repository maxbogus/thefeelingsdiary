import { describe, expect, it } from 'vitest';
import { LEGACY_FIXTURES } from '@/features/migration/__fixtures__/legacy';
import { LegacyEntriesSchema } from '@/features/migration/legacy.schema';
import {
  buildMigrationPlan,
  existingLegacyKeys,
  hasFormatting,
  legacyKey,
  parseLegacyDate,
} from '@/features/migration/migrate';

describe('parseLegacyDate', () => {
  it('разбирает Date.toString() с английским хвостом локали', () => {
    const date = parseLegacyDate('Mon Dec 07 2026 00:20:04 GMT+0300 (Moscow Standard Time)');
    expect(date?.toISOString()).toBe('2026-12-06T21:20:04.000Z');
  });

  it('разбирает русский хвост локали', () => {
    const date = parseLegacyDate('Mon Dec 07 2026 00:20:04 GMT+0300 (Москва, стандартное время)');
    expect(date?.toISOString()).toBe('2026-12-06T21:20:04.000Z');
  });

  it('принимает ISO как есть', () => {
    expect(parseLegacyDate('2026-12-07T09:00:00.000Z')?.toISOString()).toBe(
      '2026-12-07T09:00:00.000Z',
    );
  });

  it('возвращает null на мусоре', () => {
    expect(parseLegacyDate('вчера')).toBeNull();
    expect(parseLegacyDate('')).toBeNull();
  });
});

describe('legacyKey', () => {
  it('различает записи с одинаковым id, но разной датой', () => {
    expect(legacyKey(7, 'a')).not.toBe(legacyKey(7, 'b'));
    expect(legacyKey(null, 'a')).toBe('no-id|a');
  });
});

describe('buildMigrationPlan — golden-фикстуры', () => {
  for (const fixture of LEGACY_FIXTURES) {
    it(`${fixture.name}: тексты и настроения совпадают с ожидаемыми`, () => {
      const legacy = LegacyEntriesSchema.parse(fixture.payload);
      const plan = buildMigrationPlan(legacy, new Set());

      const ready = plan.items.filter((item) => item.status === 'ready');
      expect(ready).toHaveLength(legacy.length);

      ready.forEach((item, index) => {
        expect(item.plaintext).toBe(fixture.expectedPlaintext[index]);
        expect(item.entry?.text).toBe(fixture.expectedPlaintext[index]);
        expect(item.mood).toBe(fixture.expectedMood[index]);
      });

      const issues = plan.items.flatMap((item) => item.issues);
      expect(issues).toEqual([...(fixture.expectedIssues ?? fixture.expectedUnsupported)]);
    });
  }
});

describe('buildMigrationPlan — отчёт и статусы', () => {
  const simpleContent = JSON.stringify({
    blocks: [{ key: 'k', text: 'текст', type: 'unstyled', depth: 0 }],
    entityMap: {},
  });

  const legacy = (overrides: Record<string, unknown> = {}) => ({
    id: 1,
    color: 'green',
    content: simpleContent,
    created: 'Mon Dec 07 2026 00:20:04 GMT+0300 (Moscow Standard Time)',
    title: 'Запись',
    ...overrides,
  });

  it('считает форматирование и предупреждения отдельно от фатальных проблем', () => {
    const boldContent = JSON.stringify({
      blocks: [
        {
          key: 'k',
          text: 'жирный',
          type: 'unstyled',
          depth: 0,
          inlineStyleRanges: [{ offset: 0, length: 6, style: 'BOLD' }],
        },
      ],
      entityMap: {},
    });

    const plan = buildMigrationPlan(
      [legacy({ color: 'pink' }), legacy({ id: 2, content: boldContent, color: 'green' })],
      new Set(),
    );

    expect(plan.report).toMatchObject({
      total: 2,
      ready: 2,
      needsAttention: 0,
      alreadyMigrated: 0,
      withIssues: 1,
      withFormatting: 1,
    });
    expect(plan.items[0]?.issues).toEqual(['unknown-color:pink']);
    expect(plan.items[0]?.mood).toBeNull();
    expect(plan.items[1]?.issues).toEqual([]);
  });

  it('битый content не мигрируется молча', () => {
    const plan = buildMigrationPlan([legacy({ content: 'не json' })], new Set());

    expect(plan.items[0]?.status).toBe('needs-attention');
    expect(plan.items[0]?.entry).toBeNull();
    expect(plan.items[0]?.issues).toContain('content-unparsable:json');
    expect(plan.report.needsAttention).toBe(1);
  });

  it('неразборчивая дата не мигрируется молча', () => {
    const plan = buildMigrationPlan([legacy({ created: 'вчера вечером' })], new Set());

    expect(plan.items[0]?.status).toBe('needs-attention');
    expect(plan.items[0]?.issues).toContain('unparsable-date');
  });

  it('повторные записи в одном файле отличаются по created (числовой id переиспользован)', () => {
    const plan = buildMigrationPlan(
      [
        legacy({ id: 5, created: 'Mon Dec 07 2026 00:20:04 GMT+0300 (Moscow Standard Time)' }),
        legacy({ id: 5, created: 'Tue Dec 08 2026 10:00:00 GMT+0300 (Moscow Standard Time)' }),
      ],
      new Set(),
    );

    expect(plan.report.ready).toBe(2);
    expect(plan.items[1]?.status).toBe('ready');
  });

  it('дубликат внутри самого файла становится already-migrated', () => {
    const plan = buildMigrationPlan([legacy(), legacy()], new Set());

    expect(plan.items[0]?.status).toBe('ready');
    expect(plan.items[1]?.status).toBe('already-migrated');
    expect(plan.report.alreadyMigrated).toBe(1);
  });

  it('записи, уже перенесённые раньше, не дублируются', () => {
    const first = buildMigrationPlan([legacy()], new Set());
    const created = first.items[0]?.entry;
    expect(created).not.toBeNull();

    const second = buildMigrationPlan([legacy()], existingLegacyKeys([created!]));

    expect(second.report.ready).toBe(0);
    expect(second.report.alreadyMigrated).toBe(1);
  });

  it('hasFormatting отличает простой текст от форматирования', () => {
    const plan = buildMigrationPlan([legacy()], new Set());
    const entry = plan.items[0]?.entry;
    expect(entry === null || entry === undefined ? false : hasFormatting(entry.doc)).toBe(false);
  });
});
