import type { Entry } from '@/entities/entry/schema';

/**
 * Месячная группировка списка (TFD-1.6).
 *
 * Месяц считается по ЛОКАЛЬНОЙ дате — ровно как это делал старый сайт
 * (`new Date(created).getMonth()`). Иначе записи, созданные около полуночи,
 * «переезжали» бы в соседний месяц после миграции (ADR-004).
 */

export interface MonthGroup {
  /** Ключ сортировки: `2026-12`. */
  readonly key: string;
  /** Подпись для заголовка: `Декабрь 2026`. */
  readonly label: string;
  readonly entries: readonly Entry[];
}

/** Группа записей одного года (TFD-2.13). */
export interface YearGroup {
  /** Ключ сортировки: `2026`. */
  readonly key: string;
  /** Подпись: `2026`. */
  readonly label: string;
  readonly entries: readonly Entry[];
}

/** Группа записей одного дня внутри месяца (TFD-1.23). */
export interface DayGroup {
  /** Ключ сортировки: `2026-12-07`. */
  readonly key: string;
  /** Подпись: `Сегодня`, `Вчера` или `7 декабря`. */
  readonly label: string;
  readonly entries: readonly Entry[];
}

const MONTH_NAMES_GENITIVE = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
] as const;

const MONTH_NAMES = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
] as const;

export function monthKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${String(date.getFullYear())}-${month}`;
}

export function monthLabel(date: Date): string {
  const name = MONTH_NAMES[date.getMonth()] ?? '';
  return `${name} ${String(date.getFullYear())}`.trim();
}

/** Ключ года по локальной дате: `2026`. */
export function yearKey(date: Date): string {
  return String(date.getFullYear());
}

/** Подпись года: `2026`. */
export function yearLabel(date: Date): string {
  return yearKey(date);
}

/**
 * Группирует записи по месяцам, сохраняя порядок входа (новые сверху).
 * Некорректная дата не выбрасывает запись — она попадает в группу «Без даты».
 */
export function groupByMonth(entries: readonly Entry[]): MonthGroup[] {
  const groups = new Map<string, { label: string; entries: Entry[] }>();

  for (const entry of entries) {
    const createdAt = new Date(entry.createdAt);
    const valid = !Number.isNaN(createdAt.getTime());
    const key = valid ? monthKey(createdAt) : 'unknown';
    const label = valid ? monthLabel(createdAt) : 'Без даты';

    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, { label, entries: [entry] });
    } else {
      group.entries.push(entry);
    }
  }

  const ordered = [...groups.entries()];

  // «Без даты» — всегда последняя группа. Иначе повреждённая запись оказывалась
  // в середине хронологии и разрывала месячные полосы.
  const unknownIndex = ordered.findIndex(([key]) => key === 'unknown');
  if (unknownIndex !== -1 && unknownIndex !== ordered.length - 1) {
    const [unknown] = ordered.splice(unknownIndex, 1);
    if (unknown !== undefined) ordered.push(unknown);
  }

  return ordered.map(([key, group]) => ({
    key,
    label: group.label,
    entries: group.entries,
  }));
}

/**
 * Группирует записи по годам (TFD-2.13), сохраняя порядок входа (новые сверху).
 * Некорректная дата не выбрасывает запись — она попадает в группу «Без даты»,
 * которая, как и в `groupByMonth`, всегда последняя.
 */
export function groupByYear(entries: readonly Entry[]): YearGroup[] {
  const groups = new Map<string, { label: string; entries: Entry[] }>();

  for (const entry of entries) {
    const createdAt = new Date(entry.createdAt);
    const valid = !Number.isNaN(createdAt.getTime());
    const key = valid ? yearKey(createdAt) : 'unknown';
    const label = valid ? yearLabel(createdAt) : 'Без даты';

    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, { label, entries: [entry] });
    } else {
      group.entries.push(entry);
    }
  }

  const ordered = [...groups.entries()];
  const unknownIndex = ordered.findIndex(([key]) => key === 'unknown');
  if (unknownIndex !== -1 && unknownIndex !== ordered.length - 1) {
    const [unknown] = ordered.splice(unknownIndex, 1);
    if (unknown !== undefined) ordered.push(unknown);
  }

  return ordered.map(([key, group]) => ({
    key,
    label: group.label,
    entries: group.entries,
  }));
}

/** `2026-12-07` по локальной дате: сравнение дней не должно зависеть от TZ. */
function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${String(date.getFullYear())}-${month}-${day}`;
}

function dayLabel(date: Date, now: Date): string {
  const key = dayKey(date);
  if (key === dayKey(now)) return 'Сегодня';

  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (key === dayKey(yesterday)) return 'Вчера';

  return `${String(date.getDate())} ${MONTH_NAMES_GENITIVE[date.getMonth()] ?? ''}`.trim();
}

/**
 * Группирует записи одного месяца по дням (TFD-1.23).
 *
 * Подписи «Сегодня»/«Вчера» считаются по локальной дате относительно `now`
 * (параметр нужен тестам: иначе результат зависел бы от дня прогона).
 */
export function groupByDay(entries: readonly Entry[], now: Date = new Date()): DayGroup[] {
  const groups = new Map<string, { label: string; entries: Entry[] }>();

  for (const entry of entries) {
    const createdAt = new Date(entry.createdAt);
    const valid = !Number.isNaN(createdAt.getTime());
    const key = valid ? dayKey(createdAt) : 'unknown';
    const label = valid ? dayLabel(createdAt, now) : 'Без даты';

    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, { label, entries: [entry] });
    } else {
      group.entries.push(entry);
    }
  }

  return [...groups.entries()].map(([key, group]) => ({
    key,
    label: group.label,
    entries: group.entries,
  }));
}
