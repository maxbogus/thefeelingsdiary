import { useState, type ReactElement } from 'react';
import { parseLegacyPayload, type LegacyReadResult } from '@/features/migration/legacy-source';
import { buildMigrationPlan, type MigrationPlan } from '@/features/migration/migrate';

/**
 * Экран миграции (TFD-1.4, TFD-1.16).
 *
 * Всегда dry-run до записи: пользователь видит количество записей, сколько с
 * форматированием, что не переносится и предпросмотр «до/после». Кнопка
 * «Перенести» пишет только готовые записи; «Откатить» удаляет перенесённые.
 * Старый `localStorage` не удаляется ни на одном шаге (ADR-004).
 */

export interface MigrationScreenProps {
  readonly existingKeys: ReadonlySet<string>;
  readonly initial: LegacyReadResult | null;
  readonly foreignOrigin: boolean;
  readonly onApply: (plan: MigrationPlan) => Promise<void>;
  readonly onRollback: () => Promise<void>;
  readonly onClose: () => void;
}

const PREVIEW_COUNT = 3;

export function MigrationScreen({
  existingKeys,
  initial,
  foreignOrigin,
  onApply,
  onRollback,
  onClose,
}: MigrationScreenProps): ReactElement {
  const [source, setSource] = useState<LegacyReadResult | null>(
    initial?.status === 'ok' ? initial : null,
  );
  const [plan, setPlan] = useState<MigrationPlan | null>(() =>
    initial?.status === 'ok' ? buildMigrationPlan(initial.entries, existingKeys) : null,
  );
  const [rawInput, setRawInput] = useState('');
  const [issues, setIssues] = useState<readonly string[]>(initial?.issues ?? []);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const prepare = (result: LegacyReadResult): void => {
    if (result.status !== 'ok') {
      setSource(null);
      setPlan(null);
      setIssues(result.issues);
      setMessage(result.status === 'empty' ? 'В этом браузере нет старых записей.' : null);
      return;
    }

    setSource(result);
    setPlan(buildMigrationPlan(result.entries, existingKeys));
    setIssues(result.issues);
    setMessage(null);
  };

  const run = async (operation: () => Promise<void>, success: string): Promise<void> => {
    setBusy(true);
    setMessage(null);
    try {
      await operation();
      setMessage(success);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Не удалось выполнить операцию');
    } finally {
      setBusy(false);
    }
  };

  const ready = plan?.report.ready ?? 0;

  return (
    <main className="migration">
      <h1 className="migration__title">Перенос старого дневника</h1>

      {foreignOrigin ? (
        <p className="banner">
          Вы открыли дневник по другому адресу. Старые записи живут на{' '}
          <code>https://thefeelingsdiary.ru</code> — откройте его, выполните в консоли{' '}
          <code>copy(localStorage.getItem(&apos;entries&apos;))</code> и вставьте строку ниже.
          Данные никуда не отправляются.
        </p>
      ) : null}

      {plan === null ? (
        <>
          <p className="migration__lead">
            {source !== null
              ? 'Найдены старые записи. Покажем, что будет перенесено.'
              : 'Вставьте JSON из старого дневника или выберите файл.'}
          </p>

          <label className="field">
            <span className="field__label">JSON из localStorage[&quot;entries&quot;]</span>
            <textarea
              className="field__input"
              rows={6}
              value={rawInput}
              onChange={(event) => {
                setRawInput(event.target.value);
              }}
              placeholder='[{"color":"green","id":0,"content":"{...}","created":"…","title":"…"}]'
            />
          </label>

          <div className="migration__row">
            <button
              type="button"
              className="button"
              disabled={rawInput.trim() === ''}
              onClick={() => {
                prepare(parseLegacyPayload(rawInput));
              }}
            >
              Проверить и показать отчёт
            </button>
            <label className="button button--ghost">
              Выбрать файл
              <input
                type="file"
                accept="application/json,.json,.txt"
                className="visually-hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file === undefined) return;
                  void file.text().then((text) => {
                    setRawInput(text);
                    prepare(parseLegacyPayload(text));
                  });
                }}
              />
            </label>
            <button type="button" className="link" onClick={onClose}>
              Пропустить
            </button>
          </div>

          {issues.length > 0 ? (
            <ul className="issues" aria-label="Проблемы с данными">
              {issues.slice(0, 6).map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <>
          <p className="migration__summary">
            Всего: <strong>{plan.report.total}</strong> · к переносу:{' '}
            <strong>{plan.report.ready}</strong> · уже перенесено:{' '}
            <strong>{plan.report.alreadyMigrated}</strong> · с форматированием:{' '}
            <strong>{plan.report.withFormatting}</strong> · требуют внимания:{' '}
            <strong>{plan.report.needsAttention}</strong>
          </p>

          <ul className="preview" aria-label="Предпросмотр переноса">
            {plan.items.slice(0, PREVIEW_COUNT).map((item) => (
              <li key={`${String(item.legacyIndex)}-${item.title}`} className="preview__item">
                <p className="preview__title">{item.title === '' ? 'Без названия' : item.title}</p>
                <p className="preview__text">
                  <span className="preview__label">было:</span> {clip(item.plaintext)}
                </p>
                <p className="preview__text">
                  <span className="preview__label">стало:</span> {clip(item.entry?.text ?? '')}
                </p>
                <p className="preview__meta">
                  статус: {item.status}
                  {item.issues.length > 0 ? ` · ${item.issues.join(', ')}` : ''}
                </p>
              </li>
            ))}
          </ul>

          <div className="migration__row">
            <button
              type="button"
              className="button"
              disabled={busy || ready === 0}
              onClick={() => {
                void run(() => onApply(plan), `Перенесено записей: ${String(ready)}`);
              }}
            >
              {ready === 0 ? 'Нечего переносить' : `Перенести ${String(ready)}`}
            </button>
            <button
              type="button"
              className="button button--ghost"
              disabled={busy}
              onClick={() => {
                void run(onRollback, 'Перенесённые записи удалены, старые данные на месте');
              }}
            >
              Откатить миграцию
            </button>
            <button type="button" className="link" onClick={onClose}>
              Продолжить без переноса
            </button>
          </div>

          <p className="migration__note">
            Старые записи остаются в браузере: приложение только читает их и никогда не удаляет.
            Сырая строка сохранена в резервной копии внутри IndexedDB.
          </p>
        </>
      )}

      {message !== null ? (
        <p className="migration__message" role="status">
          {message}
        </p>
      ) : null}
    </main>
  );
}

function clip(text: string): string {
  const singleLine = text.replaceAll('\n', ' ⏎ ');
  return singleLine.length > 120 ? `${singleLine.slice(0, 119)}…` : singleLine;
}
