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

  return [...groups.entries()].map(([key, group]) => ({
    key,
    label: group.label,
    entries: group.entries,
  }));
}
