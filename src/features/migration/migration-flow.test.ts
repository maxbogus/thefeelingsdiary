import { afterEach, describe, expect, it } from 'vitest';
import { LEGACY_FIXTURES } from '@/features/migration/__fixtures__/legacy';
import { LEGACY_STORAGE_KEY, readLegacyFromStorage } from '@/features/migration/legacy-source';
import { LegacyEntriesSchema } from '@/features/migration/legacy.schema';
import {
  applyMigration,
  backupLegacyRaw,
  buildMigrationPlan,
  existingLegacyKeys,
  rollbackMigration,
} from '@/features/migration/migrate';
import { META_KEYS, getMeta, openTfdDatabase } from '@/storage/db';
import { createEntriesRepo, type EntriesRepo } from '@/storage/entries-repo';
import { StorageQuotaError } from '@/storage/quota';

let counter = 0;

async function setup() {
  counter += 1;
  const db = await openTfdDatabase(`tfd-migration-${String(Date.now())}-${String(counter)}`);
  return { db, repo: createEntriesRepo(db) };
}

function fixture(name: string) {
  const found = LEGACY_FIXTURES.find((item) => item.name === name);
  if (found === undefined) throw new Error(`нет фикстуры ${name}`);
  return LegacyEntriesSchema.parse(found.payload);
}

afterEach(() => {
  globalThis.localStorage.removeItem(LEGACY_STORAGE_KEY);
});

describe('миграция не трогает localStorage', () => {
  it('строка entries остаётся байт-в-байт после чтения, плана и применения', async () => {
    const raw = JSON.stringify(LEGACY_FIXTURES[0]?.payload ?? []);
    globalThis.localStorage.setItem(LEGACY_STORAGE_KEY, raw);

    const read = readLegacyFromStorage(globalThis.localStorage);
    const { db, repo } = await setup();
    const plan = buildMigrationPlan(read.entries, new Set());
    const applied = await applyMigration(db, repo, plan);

    expect(applied.migrated).toBe(1);
    expect(globalThis.localStorage.getItem(LEGACY_STORAGE_KEY)).toBe(raw);
    db.close();
  });
});

describe('applyMigration', () => {
  it('пишет записи с legacyId/legacyCreated и сохраняет отчёт', async () => {
    const { db, repo } = await setup();
    const plan = buildMigrationPlan(fixture('simple'), new Set());

    const applied = await applyMigration(db, repo, plan);
    const stored = await repo.listAll();

    expect(applied.migrated).toBe(1);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.legacyId).toBe(0);
    expect(stored[0]?.legacyCreated).toBe(
      'Mon Dec 07 2026 00:20:04 GMT+0300 (Moscow Standard Time)',
    );
    expect(stored[0]?.createdAt).toBe('2026-12-06T21:20:04.000Z');
    expect(stored[0]?.text).toBe('hello diary');

    const report = await getMeta<Record<string, unknown>>(db, META_KEYS.lastMigration);
    expect(report).toMatchObject({ migrated: 1, ready: 1, total: 1 });
    db.close();
  });

  it('повторный запуск не дублирует записи', async () => {
    const { db, repo } = await setup();
    const legacy = fixture('simple');

    await applyMigration(db, repo, buildMigrationPlan(legacy, new Set()));
    const secondPlan = buildMigrationPlan(legacy, existingLegacyKeys(await repo.listAll()));
    const second = await applyMigration(db, repo, secondPlan);

    expect(secondPlan.report.alreadyMigrated).toBe(1);
    expect(second.migrated).toBe(0);
    expect(await repo.count()).toBe(1);
    db.close();
  });

  it('переполнение квоты становится StorageQuotaError, а не молчаливой потерей', async () => {
    const { db, repo } = await setup();
    const failingRepo: EntriesRepo = {
      ...repo,
      putMany: () => Promise.reject(new DOMException('full', 'QuotaExceededError')),
    };
    const plan = buildMigrationPlan(fixture('simple'), new Set());

    await expect(applyMigration(db, failingRepo, plan)).rejects.toBeInstanceOf(StorageQuotaError);
    expect(await repo.count()).toBe(0);
    db.close();
  });
});

describe('rollbackMigration', () => {
  it('удаляет только перенесённые записи и оставляет новые', async () => {
    const { db, repo } = await setup();
    await applyMigration(db, repo, buildMigrationPlan(fixture('lists'), new Set()));
    const manual = await repo.create({ title: 'написано уже в новом приложении' });

    const removed = await rollbackMigration(db, repo);
    const left = await repo.listAll();

    expect(removed).toBe(1);
    expect(left.map((entry) => entry.id)).toEqual([manual.id]);

    const report = await getMeta<Record<string, unknown>>(db, META_KEYS.lastMigration);
    expect(report?.rolledBack).toBe(1);
    expect(typeof report?.rolledBackAt).toBe('string');
    db.close();
  });

  it('после отката миграцию можно повторить', async () => {
    const { db, repo } = await setup();
    const legacy = fixture('simple');

    await applyMigration(db, repo, buildMigrationPlan(legacy, new Set()));
    await rollbackMigration(db, repo);

    const planAgain = buildMigrationPlan(legacy, existingLegacyKeys(await repo.listAll()));
    expect(planAgain.report.ready).toBe(1);
    db.close();
  });
});

describe('backupLegacyRaw', () => {
  it('сохраняет бэкап один раз и не перезаписывает его без разрешения', async () => {
    const { db } = await setup();

    expect(await backupLegacyRaw(db, '[{"id":0}]')).toBe(true);
    expect(await getMeta<string>(db, META_KEYS.legacyBackup)).toBe('[{"id":0}]');

    expect(await backupLegacyRaw(db, '[{"id":0}]')).toBe(false);
    expect(await backupLegacyRaw(db, '[{"id":1}]')).toBe(false);
    expect(await getMeta<string>(db, META_KEYS.legacyBackup)).toBe('[{"id":0}]');

    expect(await backupLegacyRaw(db, '[{"id":1}]', { overwrite: true })).toBe(true);
    expect(await getMeta<string>(db, META_KEYS.legacyBackup)).toBe('[{"id":1}]');
    db.close();
  });
});
