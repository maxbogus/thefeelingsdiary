import { Placeholder } from '@tiptap/extensions/placeholder';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { Analysis, Entry, Mood, TipTapDoc } from '@/entities/entry/schema';
import { resolveTagKey, type TagAliases } from '@/entities/tag/aliases';
import type { GhostTag } from '@/entities/tag/ghost';
import type { Tag } from '@/entities/tag/schema';
import { TagsField } from '@/features/editor/TagsField';
import { MoodHint } from '@/features/insights/MoodHint';
import { useMoodHint } from '@/features/insights/useMoodHint';
import { useTagCandidates } from '@/features/insights/useTagCandidates';
import { MoodPicker } from '@/features/mood/MoodPicker';
import type { MlConsent } from '@/ml/consent';
import type { MlTier } from '@/ml/probe';
import { DEFAULT_SETTINGS, type MlSettings } from '@/ml/settings';
import { t, type MessageKey } from '@/i18n';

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
  tags?: string[];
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
  /** Словарь тегов (ADR-008) для отображения display по ключу. */
  readonly tags?: readonly Tag[];
  /** Убедиться, что тег есть в словаре (при добавлении). */
  readonly onEnsureTag?: (tag: Tag) => void;
  /** Ключи тегов, отклонённых в этой сессии (не предлагать снова, Фаза 4). */
  readonly rejectedTags?: readonly string[];
  /** Отклонить подсказку-призрака (в сессию). */
  readonly onRejectTag?: (key: string) => void;
  /** Алиасы слияния тегов (Фаза 5): старый ключ резолвится в канон. */
  readonly aliases?: TagAliases;
  /** Ghost подтверждён кликом (метрика Фазы 6). */
  readonly onGhostConfirmed?: () => void;
}

interface ToolbarAction {
  readonly label: string;
  readonly titleKey: MessageKey;
  readonly run: (editor: Editor) => void;
  readonly isActive: (editor: Editor) => boolean;
}

const ACTIONS: readonly ToolbarAction[] = [
  {
    label: 'B',
    titleKey: 'editor.toolbar.bold',
    run: (editor) => editor.chain().focus().toggleBold().run(),
    isActive: (editor) => editor.isActive('bold'),
  },
  {
    label: 'I',
    titleKey: 'editor.toolbar.italic',
    run: (editor) => editor.chain().focus().toggleItalic().run(),
    isActive: (editor) => editor.isActive('italic'),
  },
  {
    label: 'U',
    titleKey: 'editor.toolbar.underline',
    run: (editor) => editor.chain().focus().toggleUnderline().run(),
    isActive: (editor) => editor.isActive('underline'),
  },
  {
    label: '</>',
    titleKey: 'editor.toolbar.code',
    run: (editor) => editor.chain().focus().toggleCode().run(),
    isActive: (editor) => editor.isActive('code'),
  },
  {
    label: '❝',
    titleKey: 'editor.toolbar.blockquote',
    run: (editor) => editor.chain().focus().toggleBlockquote().run(),
    isActive: (editor) => editor.isActive('blockquote'),
  },
  {
    label: '{ }',
    titleKey: 'editor.toolbar.codeBlock',
    run: (editor) => editor.chain().focus().toggleCodeBlock().run(),
    isActive: (editor) => editor.isActive('codeBlock'),
  },
  {
    label: '•',
    titleKey: 'editor.toolbar.bulletList',
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
    isActive: (editor) => editor.isActive('bulletList'),
  },
  {
    label: '1.',
    titleKey: 'editor.toolbar.orderedList',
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
  tags = [],
  onEnsureTag,
  rejectedTags = [],
  onRejectTag,
  aliases = {},
  onGhostConfirmed,
}: EntryEditorProps): ReactElement {
  const [title, setTitle] = useState(entry.title);
  const [mood, setMood] = useState<Mood | null>(entry.mood);
  // Мета записи: единый список тегов (ADR-008).
  const [tagKeys, setTagKeys] = useState<string[]>(entry.tags ?? []);
  // `idle` — ничего не показываем: «Сохранено» на старте не сообщает ничего нового
  // локальному дневнику (TFD-1.26). Статус появляется только по делу.
  const [status, setStatus] = useState<'idle' | 'pending' | 'saved'>('idle');
  const [revision, setRevision] = useState(0);
  // Подсказка настроения по сохранённой версии текста (TFD-2.4). Кэш анализа
  // пишется отдельным патчем `{ analysis }` без debounce — это не правка текста.
  const { hint, warmup } = useMoodHint({
    entry,
    consent,
    tier,
    thresholds: settings.thresholds,
    noSuggest: settings.noSuggest,
    onAnalysis: (analysis) => {
      onSave({ analysis });
    },
  });
  // Кандидаты-призраки тегов из тела (Фаза 3–4): только предлагаем, не добавляем.
  const ghosts = useTagCandidates({
    text: entry.text,
    dictionary: tags,
    appliedKeys: tagKeys,
    rejectedKeys: rejectedTags,
    aliases,
    enabled: !settings.noSuggest,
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

  /** Подтверждение призрака кликом (Фаза 4): единственный путь добавить тег. */
  const confirmGhost = (ghost: GhostTag): void => {
    if (tagKeys.includes(ghost.key)) return;
    onEnsureTag?.({
      key: ghost.key,
      display: ghost.display,
      group: null,
      kind: ghost.kind,
      createdAt: Date.now(),
    });
    const next = [...tagKeys, ghost.key];
    setTagKeys(next);
    schedule({ tags: next });
    onGhostConfirmed?.();
  };

  /** Отклонение призрака (×): не предлагать ключ до конца сессии. */
  const rejectGhost = (ghost: GhostTag): void => {
    onRejectTag?.(ghost.key);
  };

  const editor = useEditor({
    extensions: [
      StarterKit,
      Placeholder.configure({ placeholder: t('editor.descriptionPlaceholder') }),
    ],
    content: entry.doc,
    editorProps: { attributes: { class: 'prose', 'aria-label': t('editor.textAria') } },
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
    <section className="editor" aria-label={t('editor.regionAria')} data-revision={revision}>
      <header className="editor__header">
        <button type="button" className="link" onClick={close}>
          {t('editor.back')}
        </button>
        <div className="editor__header-right">
          {onNew === undefined ? null : (
            <button
              type="button"
              className="link"
              onClick={newEntry}
              aria-label={t('editor.newAria')}
              title={t('editor.newAria')}
            >
              {t('editor.new')}
            </button>
          )}
          <button type="button" className="link editor__delete" onClick={onDelete}>
            {t('editor.delete')}
          </button>
          <span
            className={`editor__status editor__status--${status}`}
            role="status"
            data-testid="save-status"
          >
            {status === 'pending'
              ? t('editor.saving')
              : status === 'saved'
                ? t('editor.saved')
                : ''}
          </span>
        </div>
      </header>

      <input
        className="editor__title"
        value={title}
        placeholder={t('editor.titlePlaceholder')}
        aria-label={t('editor.titleAria')}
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
        <TagsField
          value={tagKeys}
          tags={tags}
          onChange={(next) => {
            setTagKeys(next);
            schedule({ tags: next });
          }}
          ghosts={ghosts}
          onConfirmGhost={confirmGhost}
          onRejectGhost={rejectGhost}
          resolveKey={(key) => resolveTagKey(key, aliases)}
          onFirstFocus={warmup}
          {...(onEnsureTag === undefined ? {} : { onEnsureTag })}
        />
      </div>

      <div className="toolbar" role="toolbar" aria-label={t('editor.toolbarAria')}>
        {ACTIONS.map((action) => (
          <button
            key={action.titleKey}
            type="button"
            className="toolbar__button"
            title={t(action.titleKey)}
            aria-label={t(action.titleKey)}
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
          aria-label={t('editor.headingLevelAria')}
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
          <option value={0}>{t('editor.paragraph')}</option>
          {HEADING_LEVELS.map((level) => (
            <option key={level} value={level}>{`H${String(level)}`}</option>
          ))}
        </select>
        <button
          type="button"
          className="toolbar__button"
          title={t('editor.undo')}
          aria-label={t('editor.undo')}
          onClick={() => {
            editor.chain().focus().undo().run();
          }}
        >
          ↶
        </button>
        <button
          type="button"
          className="toolbar__button"
          title={t('editor.redo')}
          aria-label={t('editor.redo')}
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
