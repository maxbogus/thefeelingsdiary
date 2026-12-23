import { create } from 'zustand';
import { EMPTY_FILTER, type EntryFilter } from '@/entities/entry/filter';
import type { Analysis, Entry, Mood, TipTapDoc } from '@/entities/entry/schema';
import type { TagAliases } from '@/entities/tag/aliases';
import type { Tag } from '@/entities/tag/schema';
import type { GhostStats } from '@/entities/tag/usage';
import type { EntriesRepo } from '@/storage/entries-repo';
import { StorageQuotaError, withQuotaGuard } from '@/storage/quota';
import type { TagsRepo } from '@/storage/tags-repo';
import { t } from '@/i18n';

/**
 * Состояние экрана (ADR-001: Zustand на 4 поля, без Redux).
 *
 * Все записи живут в памяти: при 2 000 записей поиск и группировка на клиенте
 * дешевле курсоров IndexedDB (ADR-002). Репозиторий — единственный источник
 * правды на диске, стор лишь отражает его состояние после каждой операции.
 */

export interface EntryPatch {
  title?: string;
  mood?: Mood | null;
  doc?: TipTapDoc;
  links?: string[];
  tags?: string[];
  analysis?: Analysis;
}

export interface DiaryState {
  readonly repo: EntriesRepo | null;
  readonly tagsRepo: TagsRepo | null;
  readonly entries: readonly Entry[];
  /** Словарь тегов (ADR-008) для отображения display/kind. */
  readonly tags: readonly Tag[];
  /** Ключи тегов, отклонённых пользователем в этой сессии (Фаза 4), не персистятся. */
  readonly rejectedTags: readonly string[];
  /** Алиасы слияния тегов (Фаза 5): sourceKey → targetKey. */
  readonly tagAliases: TagAliases;
  /** Счётчики ghost-подсказок за сессию (Фаза 6, метрики), не персистятся. */
  readonly ghostStats: GhostStats;
  readonly loading: boolean;
  readonly error: string | null;
  readonly selectedId: string | null;
  /**
   * id записи, созданной кнопкой «Новая запись», в которую ещё ничего не ввели.
   * Нужен, чтобы закрытие редактора убирало пустой черновик, а не плодило карточки.
   */
  readonly draftId: string | null;
  /**
   * Последняя удалённая запись — живёт до `dismissDeleted()` (TFD-1.22).
   * Храним целиком, а не id: undo восстанавливает запись тем же `put`, что и миграция,
   * и не требует похода в IndexedDB до нажатия «Отменить».
   */
  readonly lastDeleted: Entry | null;
  /**
   * Активный фильтр списка (TFD-1.31). Живёт только в сессии: между
   * перезагрузками не сохраняется — дневник не должен «открываться» пустым
   * из-за фильтра, о котором пользователь забыл.
   */
  readonly filter: EntryFilter;
  /**
   * Экран одноколоночного (мобильного) каркаса (TFD-1.40). `editor` при
   * `selectedId === null` — экран создания с пикером настроения. На десктопе
   * (split) обе панели видны, но `data-screen` всё равно отражает намерение.
   */
  readonly screen: 'list' | 'editor';
  /**
   * Верхнеуровневый раздел (TFD-2.13/2.14/2.17): `diary` — лента + редактор,
   * `insights` — анализ настроения по месяцам/годам, `settings` — ML-настройки,
   * `data` — хранение и копия дневника (импорт/экспорт/печать). Ортогонален
   * `screen` (мобильный list↔editor), поэтому живёт отдельным полем.
   */
  readonly view: 'diary' | 'insights' | 'settings' | 'data';

  // Свойства-функции, а не методы: иначе strictTypeChecked ругается на
  // unbound-method при передаче `store.init` в эффект.
  readonly init: (repo: EntriesRepo, tagsRepo?: TagsRepo | null) => Promise<void>;
  readonly refresh: () => Promise<void>;
  readonly refreshTags: () => Promise<void>;
  /** Возвращает канонический тег; новый добавляет в словарь (оптимистично). */
  readonly ensureTag: (tag: Tag) => Promise<Tag>;
  /** Отклонить подсказку-тег до конца сессии (Фаза 4). */
  readonly rejectTag: (key: string) => void;
  /** Записать подтверждение ghost-подсказки (метрика Фазы 6). */
  readonly recordGhostConfirmed: () => void;
  /** Установить карту алиасов слияния (после загрузки/мержа, Фаза 5). */
  readonly setTagAliases: (aliases: TagAliases) => void;
  /** Сохранить группу тега (пустая строка → null); в матчинге не участвует. */
  readonly setTagGroup: (key: string, group: string | null) => Promise<void>;
  readonly select: (id: string | null) => void;
  readonly openCreate: () => Promise<string | null>;
  readonly closeEditor: () => Promise<void>;
  readonly discardEmptyDraft: () => Promise<void>;
  readonly setFilter: (filter: EntryFilter) => void;
  readonly setView: (view: 'diary' | 'insights' | 'settings' | 'data') => void;
  /** Полноэкранный экран внутри «Дневника»: список или запись (TFD-2.15). */
  readonly setScreen: (screen: 'list' | 'editor') => void;
  readonly createEntry: (mood: Mood | null) => Promise<string | null>;
  readonly saveEntry: (id: string, patch: EntryPatch) => Promise<void>;
  readonly removeEntry: (id: string) => Promise<void>;
  readonly resetAnalysisCache: () => Promise<number>;
  readonly restoreLastDeleted: () => Promise<string | null>;
  readonly dismissDeleted: () => void;
  readonly setError: (message: string | null) => void;
}

function describeError(error: unknown): string {
  if (error instanceof StorageQuotaError) return error.message;
  if (error instanceof Error) return error.message;
  return t('store.unknownError');
}

/** Пустая запись: ничего не введено (заголовок, текст, настроение, теги, ссылки). */
function isEmptyEntry(entry: Entry): boolean {
  return (
    entry.title === '' &&
    entry.mood === null &&
    entry.text === '' &&
    (entry.tags?.length ?? 0) === 0 &&
    (entry.links?.length ?? 0) === 0
  );
}

export const useDiary = create<DiaryState>()((set, get) => ({
  repo: null,
  tagsRepo: null,
  entries: [],
  tags: [],
  rejectedTags: [],
  tagAliases: {},
  ghostStats: { confirmed: 0, rejected: 0 },
  loading: false,
  error: null,
  selectedId: null,
  draftId: null,
  lastDeleted: null,
  filter: EMPTY_FILTER,
  screen: 'list',
  view: 'diary',

  async init(repo, tagsRepo = null) {
    set({ repo, tagsRepo, loading: true, error: null });
    try {
      const [entries, tags] = await Promise.all([
        repo.listAll(),
        tagsRepo === null ? Promise.resolve<Tag[]>([]) : tagsRepo.listAll(),
      ]);
      set({ entries, tags, loading: false });
    } catch (error) {
      set({ loading: false, error: describeError(error) });
    }
  },

  async refresh() {
    const { repo } = get();
    if (repo === null) return;

    try {
      const entries = await repo.listAll();
      set({ entries });
    } catch (error) {
      set({ error: describeError(error) });
    }
  },

  async refreshTags() {
    const { tagsRepo } = get();
    if (tagsRepo === null) return;

    try {
      const tags = await tagsRepo.listAll();
      set({ tags });
    } catch (error) {
      set({ error: describeError(error) });
    }
  },

  async ensureTag(tag) {
    const { tags, tagsRepo } = get();
    const existing = tags.find((item) => item.key === tag.key);
    if (existing !== undefined) return existing;
    // Оптимистично: чип сразу показывает канонический display, запись — следом.
    set((state) => ({ tags: [...state.tags, tag] }));
    if (tagsRepo !== null) {
      try {
        await tagsRepo.put(tag);
      } catch (error) {
        set({ error: describeError(error) });
      }
    }
    return tag;
  },

  rejectTag(key) {
    set((state) => {
      if (state.rejectedTags.includes(key)) return { rejectedTags: state.rejectedTags };
      return {
        rejectedTags: [...state.rejectedTags, key],
        ghostStats: { ...state.ghostStats, rejected: state.ghostStats.rejected + 1 },
      };
    });
  },

  recordGhostConfirmed() {
    set((state) => ({
      ghostStats: { ...state.ghostStats, confirmed: state.ghostStats.confirmed + 1 },
    }));
  },

  setTagAliases(aliases) {
    set({ tagAliases: aliases });
  },

  async setTagGroup(key, group) {
    const { tags, tagsRepo } = get();
    const current = tags.find((tag) => tag.key === key);
    if (current === undefined) return;
    const trimmed = group === null ? null : group.trim();
    const next: Tag = { ...current, group: trimmed === null || trimmed === '' ? null : trimmed };
    set((state) => ({ tags: state.tags.map((tag) => (tag.key === key ? next : tag)) }));
    if (tagsRepo !== null) {
      try {
        await tagsRepo.put(next);
      } catch (error) {
        set({ error: describeError(error) });
      }
    }
  },

  select(id) {
    // Открыть запись → полноэкранный экран редактора (TFD-2.15); `null` — к списку.
    set({ selectedId: id, screen: id === null ? 'list' : 'editor', view: 'diary' });
  },

  async openCreate() {
    // Создаём запись сразу и открываем редактор — можно печатать без лишнего шага
    // выбора настроения. Пустой неиспользованный черновик перед этим убираем,
    // чтобы не копить карточки «Пустая запись».
    await get().discardEmptyDraft();
    const id = await get().createEntry(null);
    if (id !== null) set({ draftId: id });
    return id;
  },

  async closeEditor() {
    // Уход из редактора к списку: пустой неиспользованный черновик не сохраняем.
    await get().discardEmptyDraft();
    set({ selectedId: null, draftId: null, screen: 'list', view: 'diary' });
  },

  async discardEmptyDraft() {
    const { repo, selectedId, draftId, entries } = get();
    if (repo === null || selectedId === null || selectedId !== draftId) return;
    const current = entries.find((entry) => entry.id === selectedId);
    // draftId снимается при первом же сохранении (см. saveEntry), поэтому сюда
    // попадают только действительно нетронутые черновики.
    if (current === undefined || !isEmptyEntry(current)) return;
    try {
      await repo.remove(selectedId);
      set((state) => ({
        entries: state.entries.filter((entry) => entry.id !== selectedId),
        draftId: null,
      }));
    } catch (error) {
      set({ error: describeError(error) });
    }
  },

  setFilter(filter) {
    set({ filter });
  },

  setView(view) {
    set({ view });
  },

  setScreen(screen) {
    set({ screen });
  },

  async createEntry(mood) {
    const { repo } = get();
    if (repo === null) return null;

    try {
      const entry = await withQuotaGuard(() => repo.create({ mood }));
      set((state) => ({
        entries: [entry, ...state.entries],
        selectedId: entry.id,
        screen: 'editor',
        view: 'diary',
        error: null,
      }));
      return entry.id;
    } catch (error) {
      set({ error: describeError(error) });
      return null;
    }
  },

  async saveEntry(id, patch) {
    // Первое сохранение = запись «тронута»; пустым черновиком она уже не считается
    // (иначе закрытие редактора удалило бы только что введённый текст).
    if (get().draftId === id) set({ draftId: null });
    const { repo } = get();
    if (repo === null) return;

    try {
      const updated = await withQuotaGuard(() => repo.update(id, patch));
      if (updated === undefined) return;
      set((state) => ({
        entries: state.entries.map((entry) => (entry.id === updated.id ? updated : entry)),
        error: null,
      }));
    } catch (error) {
      set({ error: describeError(error) });
    }
  },

  async removeEntry(id) {
    const { repo } = get();
    if (repo === null) return;

    // Запоминаем запись ДО удаления: undo должен вернуть её с тем же id,
    // иначе ссылки из заметок и `legacyId` перестанут совпадать (TFD-1.22).
    const deleted = get().entries.find((entry) => entry.id === id) ?? null;

    try {
      await withQuotaGuard(() => repo.remove(id));
      set((state) => ({
        entries: state.entries.filter((entry) => entry.id !== id),
        selectedId: state.selectedId === id ? null : state.selectedId,
        // Удалили открытую запись — возвращаемся к списку, а не к пустому
        // экрану редактора (TFD-1.40).
        screen: state.selectedId === id ? 'list' : state.screen,
        draftId: state.draftId === id ? null : state.draftId,
        lastDeleted: deleted,
      }));
    } catch (error) {
      set({ error: describeError(error) });
    }
  },

  async restoreLastDeleted() {
    const { repo, lastDeleted } = get();
    if (repo === null || lastDeleted === null) return null;

    try {
      const restored = await withQuotaGuard(() => repo.put(lastDeleted));
      // Восстановленная запись сразу открывается: пользователь нажал
      // «Отменить» — он ждёт увидеть именно её, а не искать в ленте.
      set((state) => ({
        entries: [restored, ...state.entries].sort((left, right) =>
          right.createdAt.localeCompare(left.createdAt),
        ),
        lastDeleted: null,
        selectedId: restored.id,
        screen: 'editor',
        view: 'diary',
        error: null,
      }));
      return restored.id;
    } catch (error) {
      set({ error: describeError(error) });
      return null;
    }
  },

  async resetAnalysisCache() {
    const { repo } = get();
    if (repo === null) return 0;
    try {
      const cleared = await repo.clearAnalyses();
      await get().refresh();
      return cleared;
    } catch (error) {
      set({ error: describeError(error) });
      return 0;
    }
  },

  dismissDeleted() {
    set({ lastDeleted: null });
  },

  setError(message) {
    set({ error: message });
  },
}));
