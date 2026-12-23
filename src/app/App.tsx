import type { IDBPDatabase } from 'idb';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useDiary } from '@/app/store';
import { withUsage } from '@/entities/tag/usage';
import alphaFunctionLogo from '@/app/assets/alpha-function-logo.svg';
import githubLogo from '@/app/assets/github-logo.svg';
import vkLogo from '@/app/assets/vk-logo.svg';
import { EntryList } from '@/features/list/EntryList';
import { formatDateTime } from '@/features/list/entry-format';
import { MigrationScreen } from '@/features/migration/MigrationScreen';
import {
  isForeignOrigin,
  LEGACY_BACKUP_URL,
  readLegacyFromStorage,
} from '@/features/migration/legacy-source';
import type { LegacyReadResult } from '@/features/migration/legacy-source';
import { InsightsPanel } from '@/features/insights/InsightsPanel';
import { MlPanel } from '@/features/insights/MlPanel';
import { MlSettingsPanel } from '@/features/insights/MlSettingsPanel';
import { TagsManagerPanel } from '@/features/tags/TagsManagerPanel';
import {
  applyAnalyticsConsent,
  loadAnalyticsConsent,
  saveAnalyticsConsent,
  type AnalyticsConsent,
} from '@/features/analytics/consent';
import { AnalyticsPanel } from '@/features/analytics/AnalyticsPanel';
import { ConsentBanner } from '@/features/analytics/ConsentBanner';
import { loadConsent, saveConsent, type MlConsent } from '@/ml/consent';
import { PACK_SIZE_LABEL, ORT_RUNTIME_LABEL } from '@/ml/packs';
import { UpdatePrompt } from '@/features/pwa/UpdatePrompt';
import { DevPanel } from '@/ml/DevPanel';
import { BenchPanel } from '@/ml/BenchPanel';
import { ensureMlState, type MlState } from '@/ml/state';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type MlSettings } from '@/ml/settings';
import {
  applyTheme,
  loadTheme,
  saveTheme,
  watchSystemTheme,
  type Theme,
} from '@/features/theme/theme';
import { ThemePicker } from '@/features/theme/ThemePicker';
import { useLocale, loadLocale, saveLocale, setLocale, t, type Locale } from '@/i18n';
import { LanguagePicker } from '@/features/locale/LanguagePicker';
import {
  applyMigration,
  backupLegacyRaw,
  buildMigrationPlan,
  existingLegacyKeys,
  rollbackMigration,
  type MigrationPlan,
} from '@/features/migration/migrate';
import { openTfdDatabase, type TfdDatabase } from '@/storage/db';
import { createEntriesRepo, type EntriesRepo } from '@/storage/entries-repo';
import { createTagsRepo, type TagsRepo } from '@/storage/tags-repo';
import { loadTagAliases } from '@/storage/tag-aliases';
import { mergeTags } from '@/storage/merge-tags';
import {
  describeStorage,
  formatBytes,
  requestPersistence,
  type QuotaEstimate,
} from '@/storage/quota';
import { downloadDiaryJson } from '@/features/backup/export';
import { importDiary, importTags, parseDiaryImport } from '@/features/backup/import';
import { downloadDiaryMarkdown } from '@/features/backup/markdown';
import './styles/app.css';

/**
 * Одноэкранное приложение (роутера нет намеренно).
 *
 * Порядок загрузки важен: сначала открываем IndexedDB и читаем записи, затем
 * проверяем `localStorage["entries"]`. Если там есть неперенесённые записи —
 * показываем экран миграции, а не пустой дневник (ADR-004, «Решение 2»).
 */

const EntryEditor = lazy(async () => {
  const module = await import('@/features/editor/EntryEditor');
  return { default: module.EntryEditor };
});

type Stage = 'booting' | 'migration' | 'diary' | 'error';

/** Сколько живёт тост «Запись удалена — Отменить» (TFD-1.22). */
const UNDO_TIMEOUT = 10_000;

/**
 * Счётчик Яндекс.Метрики из env (ADR-007). Пусто — аналитика выключена
 * целиком: баннер не показывается, сторонних запросов нет.
 */
const YM_COUNTER_ID = (import.meta.env.VITE_YM_COUNTER_ID ?? '').trim();
const ANALYTICS_CONFIGURED = YM_COUNTER_ID !== '';

export function App(): ReactElement {
  const entries = useDiary((state) => state.entries);
  const selectedId = useDiary((state) => state.selectedId);
  const error = useDiary((state) => state.error);
  const lastDeleted = useDiary((state) => state.lastDeleted);
  const filter = useDiary((state) => state.filter);
  const setFilter = useDiary((state) => state.setFilter);
  const screen = useDiary((state) => state.screen);
  const view = useDiary((state) => state.view);
  const setView = useDiary((state) => state.setView);
  const setScreen = useDiary((state) => state.setScreen);
  const init = useDiary((state) => state.init);
  const refresh = useDiary((state) => state.refresh);
  const select = useDiary((state) => state.select);
  const openCreate = useDiary((state) => state.openCreate);
  const closeEditor = useDiary((state) => state.closeEditor);
  const saveEntry = useDiary((state) => state.saveEntry);
  const removeEntry = useDiary((state) => state.removeEntry);
  const restoreLastDeleted = useDiary((state) => state.restoreLastDeleted);
  const dismissDeleted = useDiary((state) => state.dismissDeleted);
  const resetAnalysisCache = useDiary((state) => state.resetAnalysisCache);
  const tags = useDiary((state) => state.tags);
  const ensureTag = useDiary((state) => state.ensureTag);
  const refreshTags = useDiary((state) => state.refreshTags);
  const rejectedTags = useDiary((state) => state.rejectedTags);
  const rejectTag = useDiary((state) => state.rejectTag);
  const tagAliases = useDiary((state) => state.tagAliases);
  const setTagGroup = useDiary((state) => state.setTagGroup);
  const ghostStats = useDiary((state) => state.ghostStats);
  const recordGhostConfirmed = useDiary((state) => state.recordGhostConfirmed);

  const [stage, setStage] = useState<Stage>('booting');
  const [legacy, setLegacy] = useState<LegacyReadResult | null>(null);
  const [bootMessage, setBootMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<QuotaEstimate | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [mlState, setMlState] = useState<MlState | null>(null);
  // Согласие на локальный ML-анализ (TFD-2.3); null — ещё не спрашивали.
  const [consent, setConsent] = useState<MlConsent | null>(null);
  // Согласие на статистику посещений (ADR-007): undefined — ещё не спрашивали.
  const [analyticsConsent, setAnalyticsConsent] = useState<AnalyticsConsent | undefined>(undefined);
  const [analyticsConsentLoaded, setAnalyticsConsentLoaded] = useState(false);
  // Настройки ML (TFD-3.4): порог θ и режим «не предлагать».
  const [settings, setSettings] = useState<MlSettings>(DEFAULT_SETTINGS);
  // Тема оформления: светлая палитра по умолчанию, тёмная — опт-ин.
  const [theme, setTheme] = useState<Theme>('light');
  // Локаль интерфейса: подписка на смену языка (перерисовывает всё дерево).
  const locale = useLocale();
  const dbRef = useRef<IDBPDatabase<TfdDatabase> | null>(null);
  const repoRef = useRef<EntriesRepo | null>(null);
  const tagsRepoRef = useRef<TagsRepo | null>(null);
  const cancellationRef = useRef<boolean>(false);

  // Настройки ML (TFD-3.4): пишем в meta.settings; смена θ инвалидирует rules-кэш,
  // иначе подсказка на том же тексте осталась бы прежней.
  const persistSettings = (next: MlSettings): void => {
    setSettings(next);
    const currentDb = dbRef.current;
    if (currentDb !== null) void saveSettings(currentDb, next).catch(() => undefined);
  };
  const handleSettingsChange = (next: MlSettings): void => {
    const changed =
      next.thresholds.hi !== settings.thresholds.hi ||
      next.thresholds.lo !== settings.thresholds.lo;
    persistSettings(next);
    if (changed) void resetAnalysisCache();
  };
  const handleResetCache = (): void => {
    void resetAnalysisCache();
  };

  /** Ручной мерж тегов (Фаза 5): перенос записей + алиас + журнал. */
  const handleMergeTags = async (fromKey: string, toKey: string): Promise<void> => {
    const db = dbRef.current;
    const repo = repoRef.current;
    const tagsRepo = tagsRepoRef.current;
    if (db === null || repo === null || tagsRepo === null) return;
    try {
      await mergeTags(db, repo, tagsRepo, fromKey, toKey);
      await refresh();
      await refreshTags();
      useDiary.getState().setTagAliases(await loadTagAliases(db));
      setNotice(t('app.notice.tagsMerged'));
    } catch (failure) {
      setNotice(failure instanceof Error ? failure.message : t('app.notice.tagsMergeFailed'));
    }
  };
  // Тема: применяем сразу и пишем в meta.theme, не дожидаясь записи на диск.
  const handleThemeChange = (next: Theme): void => {
    setTheme(next);
    applyTheme(next);
    const currentDb = dbRef.current;
    if (currentDb !== null) void saveTheme(currentDb, next).catch(() => undefined);
  };
  // Язык: применяем сразу (перерисовка через useLocale) и пишем в meta.locale.
  const handleLocaleChange = (next: Locale): void => {
    setLocale(next);
    const currentDb = dbRef.current;
    if (currentDb !== null) void saveLocale(currentDb, next).catch(() => undefined);
  };
  // Скроллер ленты: окно `.list__scroll` (поиск и фильтры висят над ним) —
  // от него зависят и липкие заголовки дат, и сентинел инфинити-скролла.
  const [scrollRoot, setScrollRoot] = useState<HTMLElement | null>(null);
  const savedScroll = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    cancellationRef.current = false;
    // Читаем флаг через функцию: прямое сравнение `ref.current` TS сужает до
    // литерала `false` и объявляет проверку бессмысленной.
    const isCancelled = (): boolean => cancellationRef.current;

    void (async () => {
      try {
        const db = await openTfdDatabase();
        const repo = createEntriesRepo(db);
        const tagsRepo = createTagsRepo(db);
        dbRef.current = db;
        repoRef.current = repo;
        tagsRepoRef.current = tagsRepo;
        // Проба возможностей устройства (TFD-1.12): один раз, не блокирует
        // старт. Повторный запуск прочитает `meta.mlState` и прогу не повторит.
        void ensureMlState(db)
          .then((state) => {
            if (!isCancelled()) setMlState(state);
          })
          .catch((failure: unknown) => {
            console.warn('[ml] capability probe failed:', failure);
          });
        // Согласие на ML (TFD-2.3): читаем один раз, не блокируя старт.
        void loadConsent(db)
          .then((stored) => {
            if (!isCancelled()) setConsent(stored ?? null);
          })
          .catch(() => undefined);
        // Согласие на статистику (ADR-007): читаем один раз, не блокируя старт.
        void loadAnalyticsConsent(db)
          .then((stored) => {
            if (isCancelled()) return;
            setAnalyticsConsent(stored);
            setAnalyticsConsentLoaded(true);
          })
          .catch(() => {
            if (!isCancelled()) setAnalyticsConsentLoaded(true);
          });
        // Настройки ML (TFD-3.4): θ и «не предлагать», не блокируя старт.
        void loadSettings(db)
          .then((stored) => {
            if (!isCancelled()) setSettings(stored);
          })
          .catch(() => undefined);
        // Тема оформления: читаем и сразу применяем к документу.
        void loadTheme(db)
          .then((stored) => {
            if (isCancelled()) return;
            setTheme(stored);
            applyTheme(stored);
          })
          .catch(() => undefined);
        // Язык интерфейса: читаем и применяем; дефолт — русский.
        void loadLocale(db)
          .then((stored) => {
            if (isCancelled()) return;
            setLocale(stored);
          })
          .catch(() => undefined);
        await init(repo, tagsRepo);
        useDiary.getState().setTagAliases(await loadTagAliases(db));
        if (isCancelled()) return;

        const [persistedResult, storage] = await Promise.all([
          requestPersistence(),
          describeStorage(),
        ]);
        if (isCancelled()) return;
        setPersisted(persistedResult);
        setEstimate(storage);

        const read = readLegacyFromStorage();
        setLegacy(read);

        if (read.status === 'ok') {
          const keys = existingLegacyKeys(await repo.listAll());
          if (buildMigrationPlan(read.entries, keys).report.ready > 0) {
            setStage('migration');
            return;
          }
        }

        setStage('diary');
      } catch (failure) {
        if (isCancelled()) return;
        setBootMessage(
          failure instanceof Error ? failure.message : t('app.notice.storageOpenFailed'),
        );
        setStage('error');
      }
    })();

    return () => {
      cancellationRef.current = true;
    };
  }, [init]);

  // Системная тема (system): при смене prefers-color-scheme перекрашиваем
  // документ, не трогая сохранённый выбор пользователя.
  useEffect(() => {
    if (theme !== 'system') return undefined;
    return watchSystemTheme((prefersDark) => {
      applyTheme('system', prefersDark);
    });
  }, [theme]);

  // Применяем согласие на статистику (ADR-007): granted → лениво грузим Метрику,
  // иначе — чистим оставшиеся следы. На монтировании consent ещё undefined,
  // поэтому первый прогон просто убирает возможные куки прошлой сессии.
  useEffect(() => {
    void applyAnalyticsConsent(analyticsConsent, YM_COUNTER_ID);
  }, [analyticsConsent]);

  // Счётчик места — не стартовый снимок: обновляем после любого изменения
  // записей и при возврате к вкладке, чтобы размер в «Сохранить копию» не отставал.
  useEffect(() => {
    if (stage !== 'diary') return undefined;
    let cancelled = false;
    const refresh = (): void => {
      void describeStorage().then((next) => {
        if (!cancelled) setEstimate(next);
      });
    };
    refresh();
    window.addEventListener('focus', refresh);
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [entries, stage]);

  // Мобильная история (TFD-1.33): системная «назад» должна закрывать запись,
  // а не приложение. Состояние записи не растёт: pushState только на переходе
  // «список → запись».
  const previousSelected = useRef<string | null>(null);
  useEffect(() => {
    const previous = previousSelected.current;
    previousSelected.current = selectedId;
    if (selectedId !== null && previous === null) {
      window.history.pushState({ entry: selectedId }, '');
    }
  }, [selectedId]);

  useEffect(() => {
    const handlePop = (): void => {
      select(null);
    };
    window.addEventListener('popstate', handlePop);
    return () => {
      window.removeEventListener('popstate', handlePop);
    };
  }, [select]);

  const existingKeys = useMemo(() => existingLegacyKeys(entries), [entries]);
  // useCount/lastUsedAt тегов выводятся из записей (ADR-008, Фаза 2).
  const tagsWithUsage = useMemo(() => withUsage(tags, entries), [tags, entries]);

  // Тост живёт ограниченно: удаление уже применено, «Отменить» — окно возможностей,
  // а не второй диалог подтверждения.
  useEffect(() => {
    if (lastDeleted === null) return undefined;
    const timer = setTimeout(() => {
      dismissDeleted();
    }, UNDO_TIMEOUT);
    return () => {
      clearTimeout(timer);
    };
  }, [lastDeleted, dismissDeleted]);

  const handleApply = async (plan: MigrationPlan): Promise<void> => {
    const db = dbRef.current;
    const repo = repoRef.current;
    if (db === null || repo === null) return;

    if (legacy?.raw !== null && legacy?.raw !== undefined) {
      await backupLegacyRaw(db, legacy.raw);
    }
    const applied = await applyMigration(db, repo, plan);
    await useDiary.getState().refresh();
    setNotice(t('app.notice.migrationApplied', { count: applied.migrated }));
    setStage('diary');
  };

  const handleRollback = async (): Promise<void> => {
    const db = dbRef.current;
    const repo = repoRef.current;
    if (db === null || repo === null) return;

    await rollbackMigration(db, repo);
    await useDiary.getState().refresh();
  };

  if (stage === 'booting') {
    return (
      <main className="boot" aria-busy="true">
        <p>{t('app.boot.loading')}</p>
      </main>
    );
  }

  if (stage === 'error') {
    return (
      <main className="boot boot--error" role="alert">
        <h1>{t('app.error.title')}</h1>
        <p>{bootMessage ?? t('app.error.unknown')}</p>
        <p>{t('app.error.body')}</p>
      </main>
    );
  }

  if (stage === 'migration') {
    return (
      <MigrationScreen
        existingKeys={existingKeys}
        initial={legacy}
        foreignOrigin={isForeignOrigin()}
        onApply={handleApply}
        onRollback={handleRollback}
        onClose={() => {
          setStage('diary');
        }}
      />
    );
  }

  const selected = entries.find((entry) => entry.id === selectedId) ?? null;

  /** Сохраняет согласие на ML и запоминает его в сторе (TFD-2.3). */
  const persistConsent = (value: MlConsent): void => {
    setConsent(value);
    const db = dbRef.current;
    if (db !== null) void saveConsent(db, value);
  };

  /** Сохраняет согласие на статистику; эффект выше применит/снимет Метрику. */
  const persistAnalyticsConsent = (value: AnalyticsConsent): void => {
    setAnalyticsConsent(value);
    const db = dbRef.current;
    if (db !== null) void saveAnalyticsConsent(db, value).catch(() => undefined);
  };

  /** Запоминаем позицию ленты до открытия записи: возврат не должен прыгать. */
  const handleSelect = (id: string): void => {
    if (selectedId === null && scrollRoot !== null) savedScroll.current = scrollRoot.scrollTop;
    select(id);
  };

  const handleClose = (): void => {
    void closeEditor();
    requestAnimationFrame(() => {
      if (scrollRoot !== null && typeof scrollRoot.scrollTo === 'function') {
        scrollRoot.scrollTo({ top: savedScroll.current });
      }
    });
  };

  /** Бэкап в Markdown (TFD-1.8): человекочитаемая копия рядом с JSON. */
  const handleExportMarkdown = (): void => {
    downloadDiaryMarkdown(entries, tags);
  };

  /** Печать в PDF штатным диалогом; вёрстку для бумаги готовит `@media print`. */
  const handlePrint = (): void => {
    window.print();
  };

  /** Импорт JSON-копии (TFD-1.8): валидация схемы и отчёт о конфликтах. */
  const handleImportFile = async (file: File | undefined): Promise<void> => {
    if (file === undefined) return;
    const repo = repoRef.current;
    if (repo === null) {
      setNotice(t('app.notice.notReadyImport'));
      return;
    }

    const text = await file.text();
    const parsed = parseDiaryImport(text);
    if (!parsed.ok) {
      setNotice(t('app.notice.importFailed', { errors: parsed.errors.slice(0, 3).join('; ') }));
      return;
    }

    const existing = new Set(entries.map((entry) => entry.id));
    const report = await importDiary(repo, parsed.entries, existing);
    const tagsRepo = tagsRepoRef.current;
    const importedTags = [...parsed.tags, ...report.tags];
    if (tagsRepo !== null && importedTags.length > 0) {
      await importTags(tagsRepo, importedTags);
    }
    await refresh();
    await refreshTags();

    const parts = [t('app.import.added', { imported: report.imported, total: report.total })];
    if (report.skipped > 0) parts.push(t('app.import.duplicates', { count: report.skipped }));
    if (report.invalid > 0) parts.push(t('app.import.errors', { count: report.invalid }));
    setNotice(t('app.import.summary', { parts: parts.join(', ') }));
  };

  return (
    <div className="app">
      {/* Шапка — только бренд: статус хранения и действия бэкапа переехали в
          таб «Данные» (TFD-2.17). */}
      <header className="app-bar">
        <h1 className="app-bar__brand">Feelings diary</h1>
      </header>

      <main className="shell">
        <div className="shell__ear" aria-hidden="true" />
        <div className="shell__content">
          {notice !== null ? (
            <p className="banner banner--ok" role="status">
              {notice}
            </p>
          ) : null}
          {error !== null ? (
            <p className="banner banner--error" role="alert">
              {error}
            </p>
          ) : null}

          {/* Согласие на статистику (ADR-007): спрашиваем один раз и только если
              счётчик Метрики сконфигурирован на сборке. Баннер — только на списке
              «Дневника»: в редакторе он съедает высоту фиксированного горизонта
              и перекрывает `.prose` (аналитика без согласия и так не грузится). */}
          {ANALYTICS_CONFIGURED &&
          analyticsConsentLoaded &&
          analyticsConsent === undefined &&
          view === 'diary' &&
          screen === 'list' ? (
            <ConsentBanner
              onAccept={() => {
                persistAnalyticsConsent('granted');
              }}
              onDecline={() => {
                persistAnalyticsConsent('denied');
              }}
            />
          ) : null}

          <nav className="tabs" role="tablist" aria-label={t('app.tabs.label')}>
            <button
              type="button"
              role="tab"
              id="tab-diary"
              className="tabs__tab"
              aria-selected={view === 'diary' && screen === 'list'}
              aria-controls="panel-diary"
              onClick={() => {
                setView('diary');
                setScreen('list');
              }}
            >
              {t('app.tabs.diary')}
            </button>
            {/* Таб записи (TFD-2.15): без выбора — «Новая запись» (пикер), со
                выбором — «Запись» с датой и временем. Открывается на весь экран. */}
            <button
              type="button"
              role="tab"
              id="tab-entry"
              className="tabs__tab"
              aria-selected={view === 'diary' && screen === 'editor'}
              aria-controls="panel-diary"
              onClick={() => {
                if (selected === null) {
                  void openCreate();
                } else {
                  setView('diary');
                  setScreen('editor');
                }
              }}
            >
              {selected === null ? (
                t('app.tabs.newEntry')
              ) : (
                <>
                  {t('app.tabs.entry')}{' '}
                  <span className="tabs__date">{formatDateTime(selected.createdAt)}</span>
                </>
              )}
            </button>
            <button
              type="button"
              role="tab"
              id="tab-insights"
              className="tabs__tab"
              aria-selected={view === 'insights'}
              aria-controls="panel-insights"
              onClick={() => {
                setView('insights');
              }}
            >
              {t('app.tabs.insights')}
            </button>
            <button
              type="button"
              role="tab"
              id="tab-data"
              className="tabs__tab"
              aria-selected={view === 'data'}
              aria-controls="panel-data"
              onClick={() => {
                setView('data');
              }}
            >
              {t('app.tabs.data')}
            </button>
            <button
              type="button"
              role="tab"
              id="tab-settings"
              className="tabs__tab"
              aria-selected={view === 'settings'}
              aria-controls="panel-settings"
              onClick={() => {
                setView('settings');
              }}
            >
              {t('app.tabs.settings')}
            </button>
          </nav>

          {view === 'insights' ? (
            <div
              id="panel-insights"
              role="tabpanel"
              aria-labelledby="tab-insights"
              className="insights"
            >
              <InsightsPanel entries={entries} tags={tagsWithUsage} ghostStats={ghostStats} />
            </div>
          ) : view === 'settings' ? (
            <div
              id="panel-settings"
              role="tabpanel"
              aria-labelledby="tab-settings"
              className="settings"
            >
              <ThemePicker theme={theme} onChange={handleThemeChange} />
              <LanguagePicker locale={locale} onChange={handleLocaleChange} />
              {ANALYTICS_CONFIGURED ? (
                <AnalyticsPanel
                  consent={analyticsConsent}
                  onEnable={() => {
                    persistAnalyticsConsent('granted');
                  }}
                  onDisable={() => {
                    persistAnalyticsConsent('denied');
                  }}
                />
              ) : null}
              <MlPanel
                consent={consent}
                sizeLabel={PACK_SIZE_LABEL}
                runtimeLabel={ORT_RUNTIME_LABEL}
                onAllow={() => {
                  persistConsent('granted');
                }}
                onRefuse={() => {
                  persistConsent('refused');
                }}
                onDisable={() => {
                  persistConsent('disabled');
                }}
              />
              <MlSettingsPanel
                settings={settings}
                mlState={mlState}
                onChange={handleSettingsChange}
                onResetCache={handleResetCache}
              />
              <TagsManagerPanel
                tags={tags}
                onSetGroup={(key, group) => {
                  void setTagGroup(key, group);
                }}
                onMerge={(fromKey, toKey) => {
                  void handleMergeTags(fromKey, toKey);
                }}
              />
            </div>
          ) : view === 'data' ? (
            <div id="panel-data" role="tabpanel" aria-labelledby="tab-data" className="data">
              <section className="ml-panel" aria-label={t('app.data.title')}>
                <p className="ml-panel__title">{t('app.data.title')}</p>
                <p
                  className="ml-panel__text"
                  title={persisted === true ? t('app.data.persistedHint') : undefined}
                >
                  {t('app.data.storedLocally')}
                </p>
                <div className="ml-panel__actions">
                  <button
                    type="button"
                    className="link"
                    title={t('app.data.importTitle')}
                    onClick={() => {
                      fileInputRef.current?.click();
                    }}
                  >
                    {t('app.data.importJson')}
                  </button>
                  <button type="button" className="link" onClick={handleExportMarkdown}>
                    {t('app.data.downloadMarkdown')}
                  </button>
                  <button type="button" className="link" onClick={handlePrint}>
                    {t('app.data.printPdf')}
                  </button>
                  <button
                    type="button"
                    className="link"
                    title={t('app.data.saveTitle')}
                    onClick={() => {
                      downloadDiaryJson(entries, tags);
                    }}
                  >
                    {t('app.data.saveBackup')}
                    {estimate?.usage == null ? '' : ` (${formatBytes(estimate.usage)})`}
                  </button>
                </div>
                {/* Ссылка на старую версию — только в прод-сборке: на localhost/в
                    dev она бы вела на живой прод, а не на локальный дневник. */}
                {import.meta.env.PROD ? (
                  <p className="ml-panel__text">
                    <a
                      className="link"
                      href={LEGACY_BACKUP_URL}
                      title={t('app.data.legacyTitle')}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t('app.data.legacyLink')}
                    </a>
                  </p>
                ) : null}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  hidden
                  data-testid="import-file"
                  onChange={(event) => {
                    void handleImportFile(event.target.files?.[0]);
                    event.target.value = '';
                  }}
                />
              </section>
            </div>
          ) : (
            <div
              id="panel-diary"
              role="tabpanel"
              aria-labelledby={screen === 'editor' ? 'tab-entry' : 'tab-diary'}
              className="shell__body"
              data-layout="single"
              data-screen={screen}
            >
              <EntryList
                entries={entries}
                selectedId={selectedId}
                filter={filter}
                tags={tags}
                onFilterChange={setFilter}
                onCreate={() => {
                  void openCreate();
                }}
                onSelect={handleSelect}
                scrollRoot={scrollRoot}
                listRef={setScrollRoot}
                onDelete={(id) => {
                  void removeEntry(id);
                }}
              />

              <div className="shell__editor">
                {selected === null ? (
                  <p className="empty">{t('app.diary.empty')}</p>
                ) : (
                  <Suspense fallback={<p className="empty">{t('app.diary.loadingEditor')}</p>}>
                    <EntryEditor
                      key={selected.id}
                      entry={selected}
                      consent={consent}
                      tier={mlState?.tier ?? 'T0'}
                      settings={settings}
                      tags={tagsWithUsage}
                      rejectedTags={rejectedTags}
                      onRejectTag={rejectTag}
                      aliases={tagAliases}
                      onGhostConfirmed={recordGhostConfirmed}
                      onEnsureTag={(tag) => {
                        void ensureTag(tag);
                      }}
                      onSave={(patch) => {
                        void saveEntry(selected.id, patch);
                      }}
                      onClose={handleClose}
                      onNew={() => {
                        void openCreate();
                      }}
                      onDelete={() => {
                        void removeEntry(selected.id);
                      }}
                    />
                  </Suspense>
                )}
              </div>
            </div>
          )}
        </div>
        <div className="shell__ear" aria-hidden="true" />

        {/* После удаления: тост вместо модального confirm (TFD-1.22). */}
        {lastDeleted === null ? null : (
          <div className="toast" role="status" data-testid="toast">
            <span className="toast__text">{t('app.toast.deleted')}</span>
            <button
              type="button"
              className="toast__action"
              onClick={() => {
                void restoreLastDeleted();
              }}
            >
              {t('app.toast.undo')}
            </button>
            <button
              type="button"
              className="toast__close"
              aria-label={t('app.toast.dismiss')}
              onClick={dismissDeleted}
            >
              ×
            </button>
          </div>
        )}
      </main>

      <footer className="app-footer">
        {/* Статус и действия бэкапа переехали в шапку; в футере остаётся
            legacy `.footerSecondRow` — соц-ссылки 32×32 и ссылка на репозиторий. */}
        <div className="app-footer__social">
          <a
            href="https://vk.com/thefeelingsdiary"
            aria-label="VK"
            target="_blank"
            rel="noopener noreferrer"
          >
            <img src={vkLogo} alt="VK" width={32} height={32} />
          </a>
          <a
            href="https://github.com/maxbogus/thefeelingsdiary"
            aria-label="GitHub"
            title={t('app.footer.openSource')}
            target="_blank"
            rel="noopener noreferrer"
          >
            <img src={githubLogo} alt="GitHub" width={32} height={32} />
          </a>
          <a
            href="https://alpha-function.ru/"
            aria-label="Alpha Function"
            target="_blank"
            rel="noopener noreferrer"
          >
            <img src={alphaFunctionLogo} alt="Alpha Function" width={32} height={32} />
          </a>
        </div>
        {/* Обратная связь (TFD-3.11): статические ссылки, без сервера и запросов. */}
        <div className="app-footer__feedback">
          <span className="app-footer__feedback-label">{t('app.footer.feedback')}</span>
          <a href="mailto:maxbogus@vk.com" aria-label={t('app.footer.email')}>
            maxbogus@vk.com
          </a>
          <a
            href="https://t.me/maxbogus"
            aria-label={t('app.footer.telegram')}
            target="_blank"
            rel="noopener noreferrer"
          >
            @maxbogus
          </a>
        </div>
      </footer>

      <UpdatePrompt />

      {/* Dev-панели (capability probe + бенч инференса) — только в dev. */}
      {import.meta.env.DEV ? (
        <>
          <DevPanel mlState={mlState} />
          <BenchPanel />
        </>
      ) : null}
    </div>
  );
}
