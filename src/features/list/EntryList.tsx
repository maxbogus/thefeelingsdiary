import type { MouseEvent, ReactElement } from 'react';
import { groupByDay, groupByMonth } from '@/entities/entry/group';
import type { Entry, Mood } from '@/entities/entry/schema';
import { formatDate, preview } from '@/features/list/entry-format';
import { MoodPicker } from '@/features/mood/MoodPicker';
import { MOOD_LABELS } from '@/features/mood/moods';

/**
 * Список записей: месяцы → дни → карточки (TFD-1.6, TFD-1.23).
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
  /**
   * Настроение выбранной записи: быстрая панель показывает актуальный выбор,
   * а не всегда «ничего не выбрано» (TFD-1.20).
   */
  readonly selectedMood: Mood | null;
  readonly onSelect: (id: string) => void;
  /** Тап по настроению: применяет его к открытой записи или создаёт новую (US-3). */
  readonly onQuickMood: (mood: Mood) => void;
  readonly onDelete: (id: string) => void;
}

function titleOf(entry: Entry): string {
  return entry.title === '' ? 'без названия' : `«${entry.title}»`;
}

function moodOf(entry: Entry): string {
  return entry.mood === null ? 'не выбрано' : MOOD_LABELS[entry.mood];
}

interface EntryRowProps {
  readonly entry: Entry;
  readonly selected: boolean;
  readonly onSelect: (id: string) => void;
  readonly onDelete: (id: string) => void;
}

/** Одна карточка: кликабельна целиком, удаление — отдельная зона (TFD-1.21). */
function EntryRow({ entry, selected, onSelect, onDelete }: EntryRowProps): ReactElement {
  return (
    <li className={`entry${selected ? ' entry--active' : ''}`}>
      {/*
       * Вся карточка — одна кнопка: дата тоже внутри, поэтому целиться в строку
       * проще, чем в узкий прямоугольник текста.
       */}
      <button
        type="button"
        className="entry__open"
        aria-label={`Открыть запись ${titleOf(entry)}. Настроение: ${moodOf(entry)}`}
        onClick={() => {
          onSelect(entry.id);
        }}
      >
        <span className={`dot dot--${entry.mood ?? 'none'}`} aria-hidden="true" />
        <span className="entry__title">{entry.title === '' ? 'Без названия' : entry.title}</span>
        <span className="entry__text">{preview(entry.text)}</span>
        <span className="entry__meta">
          <time dateTime={entry.createdAt}>{formatDate(entry.createdAt)}</time>
        </span>
      </button>
      {/* Промах по «Удалить» не должен открывать запись. */}
      <button
        type="button"
        className="entry__delete"
        aria-label={`Удалить запись ${titleOf(entry)}`}
        onClick={(event: MouseEvent<HTMLButtonElement>) => {
          event.stopPropagation();
          onDelete(entry.id);
        }}
      >
        Удалить
      </button>
    </li>
  );
}

export function EntryList({
  entries,
  selectedId,
  selectedMood,
  onSelect,
  onQuickMood,
  onDelete,
}: EntryListProps): ReactElement {
  const groups = groupByMonth(entries);

  return (
    <section className="list" aria-label="Записи">
      <header className="list__header">
        <h1 className="list__title">Дневник чувств</h1>
      </header>

      <div className="quick">
        <p className="quick__label">Отметить настроение одним касанием</p>
        <MoodPicker value={selectedMood} onChange={onQuickMood} />
        <p className="quick__hint">Записи хранятся на этом устройстве и никуда не отправляются.</p>
      </div>

      {groups.length === 0 ? (
        <p className="empty">
          Записей пока нет. Начните с настроения выше — запись создастся сама, текст добавите потом.
        </p>
      ) : (
        groups.map((group) => {
          const visible = group.entries.slice(0, INITIAL_VISIBLE);

          return (
            <section key={group.key} className="month">
              <h2 className="month__title">
                {group.label}
                <span className="month__count">{group.entries.length}</span>
              </h2>
              {groupByDay(visible).map((day) => (
                <div key={day.key} className="day">
                  <h3 className="day__title">
                    {day.label}
                    <span className="day__count">{day.entries.length}</span>
                  </h3>
                  <ul className="month__entries">
                    {day.entries.map((entry) => (
                      <EntryRow
                        key={entry.id}
                        entry={entry}
                        selected={entry.id === selectedId}
                        onSelect={onSelect}
                        onDelete={onDelete}
                      />
                    ))}
                  </ul>
                </div>
              ))}
              {group.entries.length > INITIAL_VISIBLE ? (
                <p className="month__more">
                  и ещё {group.entries.length - INITIAL_VISIBLE} в этом месяце
                </p>
              ) : null}
            </section>
          );
        })
      )}
    </section>
  );
}
