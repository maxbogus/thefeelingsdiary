import type { IDBPDatabase } from 'idb';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useDiary } from '@/app/store';
import type { Mood } from '@/entities/entry/schema';
import alphaFunctionLogo from '@/app/assets/alpha-function-logo.svg';
import vkLogo from '@/app/assets/vk-logo.svg';
import { EntryList } from '@/features/list/EntryList';
import { MigrationScreen } from '@/features/migration/MigrationScreen';
import { isForeignOrigin, readLegacyFromStorage } from '@/features/migration/legacy-source';
import type { LegacyReadResult } from '@/features/migration/legacy-source';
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
import {
  describeStorage,
  formatBytes,
  requestPersistence,
  type QuotaEstimate,
} from '@/storage/quota';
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

export function App(): ReactElement {
  const entries = useDiary((state) => state.entries);
  const selectedId = useDiary((state) => state.selectedId);
  const error = useDiary((state) => state.error);
  const lastDeleted = useDiary((state) => state.lastDeleted);
  const init = useDiary((state) => state.init);
  const select = useDiary((state) => state.select);
  const createEntry = useDiary((state) => state.createEntry);
  const saveEntry = useDiary((state) => state.saveEntry);
  const removeEntry = useDiary((state) => state.removeEntry);
  const restoreLastDeleted = useDiary((state) => state.restoreLastDeleted);
  const dismissDeleted = useDiary((state) => state.dismissDeleted);

  const [stage, setStage] = useState<Stage>('booting');
  const [legacy, setLegacy] = useState<LegacyReadResult | null>(null);
  const [bootMessage, setBootMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<QuotaEstimate | null>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const dbRef = useRef<IDBPDatabase<TfdDatabase> | null>(null);
  const repoRef = useRef<EntriesRepo | null>(null);
  const cancellationRef = useRef<boolean>(false);

  useEffect(() => {
    cancellationRef.current = false;
    // Читаем флаг через функцию: прямое сравнение `ref.current` TS сужает до
    // литерала `false` и объявляет проверку бессмысленной.
    const isCancelled = (): boolean => cancellationRef.current;

    void (async () => {
      try {
        const db = await openTfdDatabase();
        const repo = createEntriesRepo(db);
        dbRef.current = db;
        repoRef.current = repo;
        await init(repo);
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
          failure instanceof Error ? failure.message : 'Не удалось открыть хранилище браузера',
        );
        setStage('error');
      }
    })();

    return () => {
      cancellationRef.current = true;
    };
  }, [init]);

  const existingKeys = useMemo(() => existingLegacyKeys(entries), [entries]);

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
    setNotice(`Перенесено записей: ${String(applied.migrated)}. Старые данные не тронуты.`);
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
        <p>Открываю дневник…</p>
      </main>
    );
  }

  if (stage === 'error') {
    return (
      <main className="boot boot--error" role="alert">
        <h1>Не удалось открыть хранилище</h1>
        <p>{bootMessage ?? 'Неизвестная ошибка'}</p>
        <p>
          Приложение не будет писать в браузер, пока проблема не решена: так записи не потеряются
          молча.
        </p>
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

  /**
   * Тап по настроению: если запись открыта — это её настроение (иначе выбор
   * оставался невидимым и плодил пустые копии), если нет — создаём запись (US-3).
   */
  const handleQuickMood = (mood: Mood): void => {
    if (selected !== null) {
      void saveEntry(selected.id, { mood });
      return;
    }
    void createEntry(mood);
  };

  return (
    <div className="app">
      {/* Шапка старого сайта: 56px, #F6F6F6, «Feelings diary» 20/24 Nunito 800. */}
      <header className="app-bar">
        <p className="app-bar__brand">Feelings diary</p>
        <button
          type="button"
          className="link app-bar__action"
          onClick={() => {
            setStage('migration');
          }}
        >
          Импорт старого дневника
        </button>
      </header>

      <main className="shell">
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

        <div className="shell__body">
          <EntryList
            entries={entries}
            selectedId={selectedId}
            selectedMood={selected?.mood ?? null}
            onSelect={select}
            onQuickMood={handleQuickMood}
            onDelete={(id) => {
              void removeEntry(id);
            }}
          />

          <div className="shell__editor">
            {selected === null ? (
              <p className="empty">Выберите запись слева или создайте новую.</p>
            ) : (
              <Suspense fallback={<p className="empty">Загружаю редактор…</p>}>
                <EntryEditor
                  key={selected.id}
                  entry={selected}
                  onSave={(patch) => {
                    void saveEntry(selected.id, patch);
                  }}
                  onClose={() => {
                    select(null);
                  }}
                  onDelete={() => {
                    void removeEntry(selected.id);
                  }}
                />
              </Suspense>
            )}
          </div>
        </div>

        {/* Floating add: 56px чёрный круг, иконка 24px (legacy `.addBackground`). */}
        <button
          type="button"
          className="fab"
          aria-label="Новая запись"
          title="Новая запись"
          onClick={() => {
            void createEntry(null);
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" fill="currentColor" />
          </svg>
        </button>

        {/* После удаления: тост вместо модального confirm (TFD-1.22). */}
        {lastDeleted === null ? null : (
          <div className="toast" role="status">
            <span className="toast__text">Запись удалена</span>
            <button
              type="button"
              className="toast__action"
              onClick={() => {
                void restoreLastDeleted();
              }}
            >
              Отменить
            </button>
            <button
              type="button"
              className="toast__close"
              aria-label="Скрыть уведомление"
              onClick={dismissDeleted}
            >
              ×
            </button>
          </div>
        )}
      </main>

      <footer className="app-footer">
        <div className="app-footer__row">
          <p className="app-footer__status">
            {persisted === true
              ? 'Дневник хранится на этом устройстве и защищён от автоматической очистки'
              : 'Дневник хранится на этом устройстве. Сохраните копию — браузер может удалить данные'}
            {estimate?.usage == null ? '' : ` · Занято ${formatBytes(estimate.usage)}`}
          </p>
        </div>

        {/* Legacy `.footerSecondRow`: #F6F6F6, ссылки 32×32 по краям. */}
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
            href="https://alpha-function.ru/"
            aria-label="Alpha Function"
            target="_blank"
            rel="noopener noreferrer"
          >
            <img src={alphaFunctionLogo} alt="Alpha Function" width={32} height={32} />
          </a>
        </div>
      </footer>
    </div>
  );
}
