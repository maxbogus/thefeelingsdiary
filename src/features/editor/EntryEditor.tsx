import { Placeholder } from '@tiptap/extensions/placeholder';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { Analysis, Entry, Mood, TipTapDoc } from '@/entities/entry/schema';
import { LinksField } from '@/features/editor/LinksField';
import { TagField } from '@/features/editor/TagField';
import { MoodHint } from '@/features/insights/MoodHint';
import { useMoodHint } from '@/features/insights/useMoodHint';
import { MoodPicker } from '@/features/mood/MoodPicker';
import type { MlConsent } from '@/ml/consent';
import type { MlTier } from '@/ml/probe';
import { DEFAULT_SETTINGS, type MlSettings } from '@/ml/settings';

/**
 * Редактор записи (TFD-1.5): паритет тулбара старого сайта
 * (bold, italic, underline, code, H1–H6, blockquote, codeBlock, списки,
 * undo/redo), inline-переименование заголовка и автосейв с debounce 500 мс.
 *
 * Компонент грузится ленивым чанком, чтобы первый экран остался в бюджете.
 */

const AUTOSAVE_DELAY = 500;
const HEADING_LEVELS = [1, 2, 3, 4, 5, 6] as const;

export interface EntryEditorPatch {
  title?: string;
  mood?: Mood | null;
  doc?: TipTapDoc;
  links?: string[];
  people?: string[];
  situations?: string[];
  goals?: string[];
  analysis?: Analysis;
}

export interface EntryEditorProps {
  readonly entry: Entry;
  readonly onSave: (patch: EntryEditorPatch) => void;
  readonly onClose: () => void;
  /** Явный вход «новая запись» из открытой записи; без него кнопки нет. */
  readonly onNew?: () => void;
  readonly onDelete: () => void;
  /** Согласие на локальный ML (TFD-2.4); `null` — ещё не спрашивали. */
  readonly consent?: MlConsent | null;
  /** Ступень compute-лестницы устройства (из `meta.mlState`). */
  readonly tier?: MlTier;
  /** Настройки ML: порог θ и режим «не предлагать» (TFD-3.4). */
  readonly settings?: MlSettings;
}

interface ToolbarAction {
  readonly label: string;
  readonly title: string;
  readonly run: (editor: Editor) => void;
  readonly isActive: (editor: Editor) => boolean;
}

const ACTIONS: readonly ToolbarAction[] = [
  {
    label: 'B',
    title: 'Жирный',
    run: (editor) => editor.chain().focus().toggleBold().run(),
    isActive: (editor) => editor.isActive('bold'),
  },
  {
    label: 'I',
    title: 'Курсив',
    run: (editor) => editor.chain().focus().toggleItalic().run(),
    isActive: (editor) => editor.isActive('italic'),
  },
  {
    label: 'U',
    title: 'Подчёркнутый',
    run: (editor) => editor.chain().focus().toggleUnderline().run(),
    isActive: (editor) => editor.isActive('underline'),
  },
  {
    label: '</>',
    title: 'Код в строке',
    run: (editor) => editor.chain().focus().toggleCode().run(),
    isActive: (editor) => editor.isActive('code'),
  },
  {
    label: '❝',
    title: 'Цитата',
    run: (editor) => editor.chain().focus().toggleBlockquote().run(),
    isActive: (editor) => editor.isActive('blockquote'),
  },
  {
    label: '{ }',
    title: 'Блок кода',
    run: (editor) => editor.chain().focus().toggleCodeBlock().run(),
    isActive: (editor) => editor.isActive('codeBlock'),
  },
  {
    label: '•',
    title: 'Маркированный список',
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
    isActive: (editor) => editor.isActive('bulletList'),
  },
  {
    label: '1.',
    title: 'Нумерованный список',
    run: (editor) => editor.chain().focus().toggleOrderedList().run(),
    isActive: (editor) => editor.isActive('orderedList'),
  },
];

export function EntryEditor({
  entry,
  onSave,
  onClose,
  onNew,
  onDelete,
  consent = null,
  tier = 'T0',
  settings = DEFAULT_SETTINGS,
}: EntryEditorProps): ReactElement {
  const [title, setTitle] = useState(entry.title);
  const [mood, setMood] = useState<Mood | null>(entry.mood);
  // Мета записи (diploma-2020:R1,R11-12,R34-35): ссылки, люди, ситуации, цели.
  const [links, setLinks] = useState<string[]>(entry.links ?? []);
  const [people, setPeople] = useState<string[]>(entry.people ?? []);
  const [situations, setSituations] = useState<string[]>(entry.situations ?? []);
  const [goals, setGoals] = useState<string[]>(entry.goals ?? []);
  // `idle` — ничего не показываем: «Сохранено» на старте не сообщает ничего нового
  // локальному дневнику (TFD-1.26). Статус появляется только по делу.
  const [status, setStatus] = useState<'idle' | 'pending' | 'saved'>('idle');
  const [revision, setRevision] = useState(0);
  // Подсказка настроения по сохранённой версии текста (TFD-2.4). Кэш анализа
  // пишется отдельным патчем `{ analysis }` без debounce — это не правка текста.
  const { hint } = useMoodHint({
    entry,
    consent,
    tier,
    thresholds: settings.thresholds,
    noSuggest: settings.noSuggest,
    onAnalysis: (analysis) => {
      onSave({ analysis });
    },
  });
  const pending = useRef<EntryEditorPatch>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Через ref, а не напрямую: слушатели и cleanup ниже живут с пустыми зависимостями,
  // иначе они видели бы `onSave` первого рендера (TFD-1.19).
  const flushRef = useRef<() => void>(() => undefined);

  const flush = (): void => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const patch = pending.current;
    pending.current = {};
    if (Object.keys(patch).length === 0) return;
    onSave(patch);
    setStatus('saved');
  };

  useEffect(() => {
    flushRef.current = flush;
  });

  const schedule = (patch: EntryEditorPatch): void => {
    pending.current = { ...pending.current, ...patch };
    setStatus('pending');
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      flushRef.current();
    }, AUTOSAVE_DELAY);
  };

  /**
   * Незаписанный патч терять нельзя: «← К списку», переключение записи (размонтирование)
   * и уход вкладки в фон/на закрытие обязаны дописать его до конца.
   * Раньше таймер просто гасился, и последние 500 мс ввода исчезали (TFD-1.19).
   */
  useEffect(() => {
    const flushNow = (): void => {
      flushRef.current();
    };
    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden') flushNow();
    };

    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flushNow();
    };
  }, []);

  const close = (): void => {
    flushRef.current();
    onClose();
  };

  /** Новая запись из редактора (баг: из открытой записи не было явного входа). */
  const newEntry = (): void => {
    flushRef.current();
    onNew?.();
  };

  const editor = useEditor({
    extensions: [
      StarterKit,
      Placeholder.configure({ placeholder: 'Опишите ситуацию и свои чувства' }),
    ],
    content: entry.doc,
    editorProps: { attributes: { class: 'prose', 'aria-label': 'Текст записи' } },
    onUpdate: ({ editor: current }) => {
      // getJSON() отдаёт JSONContent (type?: string), а модель требует type: 'doc'.
      schedule({ doc: current.getJSON() as TipTapDoc });
    },
    onBlur: () => {
      // Blur — один из триггеров анализа (ADR-002): допишем патч до конца,
      // чтобы подсказка считалась по сохранённой версии текста.
      flushRef.current();
    },
    onSelectionUpdate: () => {
      setRevision((value) => value + 1);
    },
  });

  const headingLevel = HEADING_LEVELS.find((level) => editor.isActive('heading', { level }));

  return (
    <section className="editor" aria-label="Редактор записи" data-revision={revision}>
      <header className="editor__header">
        <button type="button" className="link" onClick={close}>
          ← К списку
        </button>
        <div className="editor__header-right">
          {onNew === undefined ? null : (
            <button
              type="button"
              className="link"
              onClick={newEntry}
              aria-label="Создать новую запись"
              title="Создать новую запись"
            >
              Новая
            </button>
          )}
          <button type="button" className="link editor__delete" onClick={onDelete}>
            Удалить
          </button>
          <span className={`editor__status editor__status--${status}`} role="status">
            {status === 'pending' ? 'Сохраняю…' : status === 'saved' ? 'Сохранено' : ''}
          </span>
        </div>
      </header>

      <input
        className="editor__title"
        value={title}
        placeholder="Заголовок"
        aria-label="Заголовок записи"
        onChange={(event) => {
          setTitle(event.target.value);
          schedule({ title: event.target.value });
        }}
      />

      <MoodPicker
        value={mood}
        onChange={(next) => {
          setMood(next);
          schedule({ mood: next });
        }}
      />

      {hint !== null ? (
        <MoodHint
          mood={hint.mood}
          source={hint.source}
          selected={mood}
          onApply={() => {
            const next = hint.mood;
            setMood(next);
            schedule({ mood: next });
          }}
        />
      ) : null}

      <div className="editor__meta">
        <LinksField
          value={links}
          onChange={(next) => {
            setLinks(next);
            schedule({ links: next });
          }}
        />
        <TagField
          label="Люди"
          value={people}
          onChange={(next) => {
            setPeople(next);
            schedule({ people: next });
          }}
        />
        <TagField
          label="Ситуации"
          value={situations}
          onChange={(next) => {
            setSituations(next);
            schedule({ situations: next });
          }}
        />
        <TagField
          label="Цели"
          value={goals}
          onChange={(next) => {
            setGoals(next);
            schedule({ goals: next });
          }}
        />
      </div>

      <div className="toolbar" role="toolbar" aria-label="Форматирование">
        {ACTIONS.map((action) => (
          <button
            key={action.title}
            type="button"
            className="toolbar__button"
            title={action.title}
            aria-label={action.title}
            aria-pressed={action.isActive(editor)}
            onClick={() => {
              action.run(editor);
            }}
          >
            {action.label}
          </button>
        ))}
        <select
          className="toolbar__select"
          aria-label="Уровень заголовка"
          value={headingLevel ?? 0}
          onChange={(event) => {
            const level = Number(event.target.value);
            if (level === 0) editor.chain().focus().setParagraph().run();
            else
              editor
                .chain()
                .focus()
                .toggleHeading({ level: level as 1 | 2 | 3 | 4 | 5 | 6 })
                .run();
          }}
        >
          <option value={0}>Абзац</option>
          {HEADING_LEVELS.map((level) => (
            <option key={level} value={level}>{`H${String(level)}`}</option>
          ))}
        </select>
        <button
          type="button"
          className="toolbar__button"
          title="Отменить"
          aria-label="Отменить"
          onClick={() => {
            editor.chain().focus().undo().run();
          }}
        >
          ↶
        </button>
        <button
          type="button"
          className="toolbar__button"
          title="Повторить"
          aria-label="Повторить"
          onClick={() => {
            editor.chain().focus().redo().run();
          }}
        >
          ↷
        </button>
      </div>
      <EditorContent editor={editor} className="editor__content" />
    </section>
  );
}
