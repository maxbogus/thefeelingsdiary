import type { IDBPDatabase } from 'idb';
import type { Entry, Mood, TipTapDoc, TipTapNode } from '@/entities/entry/schema';
import { draftPlaintext, draftRawToTipTap } from '@/features/migration/draft-to-tiptap';
import { moodFromLegacyColor } from '@/features/migration/legacy-mood';
import { DraftRawSchema, type LegacyEntry } from '@/features/migration/legacy.schema';
import { META_KEYS, getMeta, setMeta, type TfdDatabase } from '@/storage/db';
import { createEntryId, type EntriesRepo } from '@/storage/entries-repo';
import { withQuotaGuard } from '@/storage/quota';

/**
 * План и применение миграции (SPEC §4, TFD-1.4).
 *
 * Порядок жёсткий: сначала dry-run (`buildMigrationPlan`, без записи), затем
 * `applyMigration`, затем — при необходимости — `rollbackMigration`.
 * `localStorage` только читается: ключ `entries` не удаляется и не
 * перезаписывается ни на одном шаге (ADR-004).
 */

export type MigrationItemStatus = 'ready' | 'needs-attention' | 'already-migrated';

export interface MigrationPlanItem {
  readonly legacyIndex: number;
  readonly title: string;
  readonly mood: Mood | null;
  /** Plaintext старой записи — то, что пользователь видит в предпросмотре. */
  readonly plaintext: string;
  readonly status: MigrationItemStatus;
  readonly issues: readonly string[];
  /** Готовая запись; `null`, если запись требует решения пользователя. */
  readonly entry: Entry | null;
}

export interface MigrationReport {
  readonly total: number;
  readonly ready: number;
  /** Фатальные проблемы: такие записи не мигрируются автоматически. */
  readonly needsAttention: number;
  readonly alreadyMigrated: number;
  /** Записи с любыми пометками — включая нефатальные предупреждения. */
  readonly withIssues: number;
  /** Записи, у которых кроме абзацев есть форматирование (marks, списки, …). */
  readonly withFormatting: number;
}

export interface MigrationPlan {
  readonly items: readonly MigrationPlanItem[];
  readonly report: MigrationReport;
}

/** Ключ идемпотентности. Числовой `id` переиспользуется, поэтому без `created` нельзя. */
export function legacyKey(legacyId: number | null, legacyCreated: string): string {
  return `${legacyId === null ? 'no-id' : String(legacyId)}|${legacyCreated}`;
}

/** Ключи уже мигрированных записей — по ним повторный запуск ничего не дублирует. */
export function existingLegacyKeys(entries: readonly Entry[]): Set<string> {
  const keys = new Set<string>();
  for (const entry of entries) {
    if (entry.legacyCreated === undefined) continue;
    keys.add(legacyKey(entry.legacyId ?? null, entry.legacyCreated));
  }
  return keys;
}

const MONTHS: Readonly<Record<string, number>> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

/**
 * `created` старого дневника — `(new Date).toString()`, например
 * `"Mon Dec 07 2026 00:20:04 GMT+0300 (Moscow Standard Time)"`.
 * V8 разбирает такой формат вместе с локализованным хвостом, но в других
 * движках хвост может помешать — поэтому есть собственный разбор.
 */
export function parseLegacyDate(value: string): Date | null {
  const direct = new Date(value);
  if (!Number.isNaN(direct.getTime())) return direct;

  const match =
    /^[A-Za-z]{3} ([A-Za-z]{3}) (\d{1,2}) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT([+-])(\d{2})(\d{2})/.exec(
      value,
    );
  if (match === null) return null;

  const [, monthName, day, year, hours, minutes, seconds, sign, offsetHours, offsetMinutes] = match;
  if (
    monthName === undefined ||
    day === undefined ||
    year === undefined ||
    hours === undefined ||
    minutes === undefined ||
    seconds === undefined ||
    sign === undefined ||
    offsetHours === undefined ||
    offsetMinutes === undefined
  ) {
    return null;
  }

  const month = MONTHS[monthName.toLowerCase()];
  if (month === undefined) return null;

  const offset =
    (sign === '-' ? -1 : 1) * (Number(offsetHours) * 60 + Number(offsetMinutes)) * 60 * 1000;
  const utc = Date.UTC(
    Number(year),
    month,
    Number(day),
    Number(hours),
    Number(minutes),
    Number(seconds),
  );
  const date = new Date(utc - offset);
  return Number.isNaN(date.getTime()) ? null : date;
}

function numericLegacyId(value: LegacyEntry['id']): number | null {
  if (typeof value === 'number') return Number.isInteger(value) ? value : null;
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

/** Типы, которые не считаются форматированием. Всё остальное — да. */
const PLAIN_NODE_TYPES = new Set(['doc', 'paragraph', 'text']);

/** Есть ли в документе что-то кроме простого текста: marks, списки, цитаты… */
export function hasFormatting(doc: TipTapDoc): boolean {
  return containsFormatting(doc);
}

function containsFormatting(node: TipTapNode): boolean {
  if (node.marks !== undefined && node.marks.length > 0) return true;
  if (node.type !== undefined && !PLAIN_NODE_TYPES.has(node.type)) return true;
  return (node.content ?? []).some((child) => containsFormatting(child));
}

interface ConvertedContent {
  doc: TipTapDoc;
  plaintext: string;
}

function convertContent(content: string, issues: string[]): ConvertedContent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    issues.push('content-unparsable:json');
    return null;
  }

  const raw = DraftRawSchema.safeParse(parsed);
  if (!raw.success) {
    issues.push('content-unparsable:schema');
    return null;
  }

  const result = draftRawToTipTap(raw.data);
  const legacyPlaintext = draftPlaintext(raw.data);

  // Побайтовая сверка: если текст изменился, запись не мигрируем молча.
  if (legacyPlaintext !== result.plaintext) issues.push('plaintext-mismatch');
  issues.push(...result.unsupported);

  return { doc: result.doc, plaintext: legacyPlaintext };
}

function isFatalIssue(issue: string): boolean {
  return (
    issue.startsWith('content-unparsable') ||
    issue === 'plaintext-mismatch' ||
    issue === 'unparsable-date'
  );
}

/** Dry-run: ничего не пишет, только описывает, что произойдёт. */
export function buildMigrationPlan(
  legacyEntries: readonly LegacyEntry[],
  existingKeys: ReadonlySet<string>,
): MigrationPlan {
  const seen = new Set(existingKeys);
  const items: MigrationPlanItem[] = [];

  legacyEntries.forEach((legacy, legacyIndex) => {
    const issues: string[] = [];
    const title = legacy.title ?? '';
    const legacyId = numericLegacyId(legacy.id);
    const key = legacyKey(legacyId, legacy.created);

    if (seen.has(key)) {
      items.push({
        legacyIndex,
        title,
        mood: null,
        plaintext: '',
        status: 'already-migrated',
        issues: [],
        entry: null,
      });
      return;
    }

    const moodMapping = moodFromLegacyColor(legacy.color);
    const mood = moodMapping.kind === 'mapped' ? moodMapping.mood : null;
    if (moodMapping.kind === 'unknown') issues.push(`unknown-color:${moodMapping.raw}`);

    const created = parseLegacyDate(legacy.created);
    if (created === null) issues.push('unparsable-date');

    const converted = convertContent(legacy.content, issues);
    const fatal = issues.some((issue) => isFatalIssue(issue));

    if (fatal || created === null || converted === null) {
      items.push({
        legacyIndex,
        title,
        mood,
        plaintext: converted?.plaintext ?? '',
        status: 'needs-attention',
        issues,
        entry: null,
      });
      return;
    }

    const iso = created.toISOString();
    const entry: Entry = {
      id: createEntryId(),
      createdAt: iso,
      updatedAt: iso,
      title,
      mood,
      doc: converted.doc,
      text: converted.plaintext,
      legacyCreated: legacy.created,
      ...(legacyId === null ? {} : { legacyId }),
    };

    seen.add(key);
    items.push({
      legacyIndex,
      title,
      mood,
      plaintext: converted.plaintext,
      status: 'ready',
      issues,
      entry,
    });
  });

  return { items, report: summarize(items) };
}

function summarize(items: readonly MigrationPlanItem[]): MigrationReport {
  let ready = 0;
  let needsAttention = 0;
  let alreadyMigrated = 0;
  let withIssues = 0;
  let withFormattingCount = 0;

  for (const item of items) {
    if (item.status === 'ready') {
      ready += 1;
      if (item.entry !== null && hasFormatting(item.entry.doc)) withFormattingCount += 1;
    }
    if (item.status === 'needs-attention') needsAttention += 1;
    if (item.status === 'already-migrated') alreadyMigrated += 1;
    if (item.issues.length > 0) withIssues += 1;
  }

  return {
    total: items.length,
    ready,
    needsAttention,
    alreadyMigrated,
    withIssues,
    withFormatting: withFormattingCount,
  };
}

export interface AppliedMigration extends MigrationReport {
  readonly migratedAt: string;
  readonly migrated: number;
}

/**
 * Применяет план: пишет готовые записи одной транзакцией и сохраняет отчёт в
 * `meta.lastMigration`. Переполнение квоты превращается в `StorageQuotaError`
 * (см. `withQuotaGuard`), поэтому UI показывает сообщение, а не молчит.
 */
export async function applyMigration(
  db: IDBPDatabase<TfdDatabase>,
  repo: EntriesRepo,
  plan: MigrationPlan,
): Promise<AppliedMigration> {
  const entries = plan.items.flatMap((item) =>
    item.status === 'ready' && item.entry !== null ? [item.entry] : [],
  );

  await withQuotaGuard(() => repo.putMany(entries));

  const applied: AppliedMigration = {
    ...plan.report,
    migratedAt: new Date().toISOString(),
    migrated: entries.length,
  };
  await setMeta(db, META_KEYS.lastMigration, applied);
  return applied;
}

/**
 * Откат: удаляет только записи, пришедшие из старого дневника
 * (`legacyId`/`legacyCreated`), не трогая новые и не трогая `localStorage`.
 */
export async function rollbackMigration(
  db: IDBPDatabase<TfdDatabase>,
  repo: EntriesRepo,
): Promise<number> {
  const all = await repo.listAll();
  const migrated = all.filter(
    (entry) => entry.legacyId !== undefined || entry.legacyCreated !== undefined,
  );

  await withQuotaGuard(() => Promise.all(migrated.map((entry) => repo.remove(entry.id))));

  const previous = await getMeta<Record<string, unknown>>(db, META_KEYS.lastMigration);
  await setMeta(db, META_KEYS.lastMigration, {
    ...(previous ?? {}),
    rolledBackAt: new Date().toISOString(),
    rolledBack: migrated.length,
  });

  return migrated.length;
}

/**
 * Сохраняет сырую строку старого дневника в `meta.legacyBackup`.
 *
 * По умолчанию не перезаписывает уже сохранённый бэкап: если пользователь
 * импортировал тестовый JSON, продовый бэкап не должен исчезнуть.
 * Возвращает `true`, если запись действительно произошла.
 */
export async function backupLegacyRaw(
  db: IDBPDatabase<TfdDatabase>,
  raw: string,
  options: { overwrite?: boolean } = {},
): Promise<boolean> {
  const existing = await getMeta<string>(db, META_KEYS.legacyBackup);
  if (existing === raw) return false;
  if (existing !== undefined && options.overwrite !== true) return false;

  await setMeta(db, META_KEYS.legacyBackup, raw);
  return true;
}

/** Отчёт о последней миграции (для экрана «что уже перенесено»). */
export async function readLastMigration(
  db: IDBPDatabase<TfdDatabase>,
): Promise<Record<string, unknown> | undefined> {
  return getMeta<Record<string, unknown>>(db, META_KEYS.lastMigration);
}
