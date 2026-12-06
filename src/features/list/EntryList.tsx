import type { ReactElement, MouseEvent } from 'react';
import { groupByMonth } from '@/entities/entry/group';
import type { Entry, Mood } from '@/entities/entry/schema';
import { formatDate, preview } from '@/features/list/entry-format';
import { MoodPicker } from '@/features/mood/MoodPicker';
import { MOODS, MOOD_LABELS } from '@/features/mood/moods';

/**
 * Список записей с месячными заголовками (TFD-1.6).
 *
 * Пагинации нет намеренно: записи грузятся целиком, а «бесконечная лента»
 * получается лимитом отрисовки на группу. Для 2 000 записей этого достаточно
 * (ADR-002), а поиск и группировка выполняются в памяти.
 */

/** Строк в группе до подписи «и ещё …». */
const INITIAL_VISIBLE = 30;

export interface EntryListProps {
  readonly entries: readonly Entry[];
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;
  readonly onCreate: (mood: Mood | null) => void;
  readonly onDelete: (id: string) => void;
}

export function EntryList({
  entries,
  selectedId,
  onSelect,
  onCreate,
  onDelete,
}: EntryListProps): ReactElement {
  const groups = groupByMonth(entries);

  const confirmAndDelete = (event: MouseEvent<HTMLButtonElement>, entry: Entry): void => {
    event.stopPropagation();
    const name = entry.title === '' ? 'без названия' : `«${entry.title}»`;
    if (globalThis.confirm(`Удалить запись ${name}? Действие необратимо.`)) onDelete(entry.id);
  };

  return (
    <section className="list" aria-label="Записи">
      <header className="list__header">
        <h1 className="list__title">Дневник чувств</h1>
        <button
          type="button"
          className="button"
          onClick={() => {
            onCreate(null);
          }}
        >
          Новая запись
        </button>
      </header>

      <div className="quick">
        <p className="quick__label">Отметить настроение одним касанием</p>
        <MoodPicker
          value={null}
          onChange={(mood) => {
            onCreate(mood);
          }}
        />
      </div>

      {groups.length === 0 ? (
        <p className="empty">
          Записей пока нет. Коснитесь настроения или нажмите «Новая запись» — всё сохранится в этом
          браузере и никуда не уйдёт.
        </p>
      ) : (
        groups.map((group) => (
          <section key={group.key} className="month">
            <h2 className="month__title">
              {group.label}
              <span className="month__count">{group.entries.length}</span>
            </h2>
            <ul className="month__entries">
              {group.entries.slice(0, INITIAL_VISIBLE).map((entry) => (
                <li
                  key={entry.id}
                  className={`entry${entry.id === selectedId ? ' entry--active' : ''}`}
                >
                  <button
                    type="button"
                    className="entry__open"
                    aria-label={`Открыть запись ${entry.title === '' ? 'без названия' : entry.title}`}
                    onClick={() => {
                      onSelect(entry.id);
                    }}
                  >
                    <span
                      className={`dot dot--${entry.mood ?? 'none'}`}
                      aria-label={
                        entry.mood === null ? 'Настроение не выбрано' : MOOD_LABELS[entry.mood]
                      }
                    />
                    <span className="entry__title">
                      {entry.title === '' ? 'Без названия' : entry.title}
                    </span>
                    <span className="entry__text">{preview(entry.text)}</span>
                  </button>
                  <div className="entry__meta">
                    <time dateTime={entry.createdAt}>{formatDate(entry.createdAt)}</time>
                    <button
                      type="button"
                      className="link"
                      onClick={(event) => {
                        confirmAndDelete(event, entry);
                      }}
                    >
                      Удалить
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            {group.entries.length > INITIAL_VISIBLE ? (
              <p className="month__more">
                и ещё {group.entries.length - INITIAL_VISIBLE} в этом месяце
              </p>
            ) : null}
          </section>
        ))
      )}

      <p className="list__hint">
        Настроения: {MOODS.map((item) => item.label).join(' · ')}. Записи хранятся только в этом
        браузере (IndexedDB).
      </p>
    </section>
  );
}
