import type { Entry } from '@/entities/entry/schema';
import type { Tag } from '@/entities/tag/schema';
import { groupByMonth } from '@/entities/entry/group';
import { downloadTextFile } from '@/features/backup/export';
import { formatDate } from '@/features/list/entry-format';
import { moodLabel } from '@/features/mood/moods';
import { t } from '@/i18n';

/**
 * Markdown-экспорт дневника (TFD-1.8).
 *
 * Группировка повторяет ленту: месяц (`## Декабрь 2026`) → день
 * (`### 09.12.2026`) → записи. Это человекочитаемая копия рядом с JSON:
 * JSON — для точного восстановления, Markdown — чтобы прочитать в любом
 * редакторе и закоммитить в git.
 */

/** Имя файла: `thefeelingsdiary-YYYY-MM-DD.md` (UTC-дата, как у JSON). */
export function markdownFileName(now: Date = new Date()): string {
  return `thefeelingsdiary-${now.toISOString().slice(0, 10)}.md`;
}

/** Собирает Markdown из записей (новые сверху, как в ленте). */
export function buildDiaryMarkdown(
  entries: readonly Entry[],
  exportedAt: Date = new Date(),
  tags: readonly Tag[] = [],
): string {
  const displayOf = new Map(tags.map((tag) => [tag.key, tag.display]));
  const lines: string[] = [
    '# The Feelings Diary',
    '',
    t('export.exportedAt', { date: formatDate(exportedAt.toISOString()) }),
    '',
  ];

  for (const month of groupByMonth(entries)) {
    lines.push(`## ${month.label}`, '');
    let currentDay = '';
    for (const entry of month.entries) {
      const day = formatDate(entry.createdAt);
      if (day !== currentDay) {
        lines.push(`### ${day}`, '');
        currentDay = day;
      }

      const heading = entry.title.trim() === '' ? t('export.untitled') : entry.title.trim();
      lines.push(`**${heading}**`, '');
      if (entry.mood !== null) {
        lines.push(t('export.mood', { mood: moodLabel(entry.mood) }), '');
      }

      // Теги записи (ADR-008): display из словаря, fallback — ключ.
      if (entry.tags !== undefined && entry.tags.length > 0) {
        const labels = entry.tags.map((key) => displayOf.get(key) ?? key);
        lines.push(t('export.tags', { tags: labels.join(', ') }), '');
      }

      // Ссылки записи (diploma-2020:R1) — отдельными строками, без бинарных файлов.
      if (entry.links !== undefined && entry.links.length > 0) {
        lines.push(entry.links.map((link) => `- [${link}](${link})`).join('\n'), '');
      }

      const text = entry.text.trim();
      if (text !== '') lines.push(text, '');
      lines.push('---', '');
    }
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

/** Скачивает Markdown-копию дневника. */
export function downloadDiaryMarkdown(entries: readonly Entry[], tags: readonly Tag[] = []): void {
  downloadTextFile(
    markdownFileName(),
    buildDiaryMarkdown(entries, new Date(), tags),
    'text/markdown;charset=utf-8',
  );
}
