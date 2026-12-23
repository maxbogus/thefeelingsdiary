import { t } from '@/i18n';

/** Представление записи в списке (TFD-1.6). */

/** Первая строка для карточки: без переносов, не длиннее 140 символов. */
export function preview(text: string): string {
  const singleLine = text.replaceAll('\n', ' ').trim();
  if (singleLine === '') return t('entry.emptyPreview');
  return singleLine.length > 140 ? `${singleLine.slice(0, 139)}…` : singleLine;
}

/** Локальная дата `дд.мм.гггг` — детерминированно, без зависимости от локали. */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';

  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${String(date.getFullYear())}`;
}

/** Локальные дата и время `дд.мм.гггг чч:мм` — подпись выбранной записи (TFD-2.15). */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';

  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day}.${month}.${String(date.getFullYear())} ${hours}:${minutes}`;
}
