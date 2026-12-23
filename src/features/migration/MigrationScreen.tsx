import { useState, type ReactElement } from 'react';
import { parseLegacyPayload, type LegacyReadResult } from '@/features/migration/legacy-source';
import { buildMigrationPlan, type MigrationPlan } from '@/features/migration/migrate';
import { t } from '@/i18n';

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
      setMessage(result.status === 'empty' ? t('migrate.noLegacy') : null);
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
      setMessage(error instanceof Error ? error.message : t('migrate.operationFailed'));
    } finally {
      setBusy(false);
    }
  };

  const ready = plan?.report.ready ?? 0;

  return (
    <main className="migration">
      <h1 className="migration__title">{t('migrate.title')}</h1>

      {foreignOrigin ? (
        <p className="banner">
          {t('migrate.foreign.part1')} <code>https://thefeelingsdiary.ru</code>{' '}
          {t('migrate.foreign.part2')} <code>copy(localStorage.getItem(&apos;entries&apos;))</code>{' '}
          {t('migrate.foreign.part3')}
        </p>
      ) : null}

      {plan === null ? (
        <>
          <p className="migration__lead">
            {source !== null ? t('migrate.foundLegacy') : t('migrate.pasteJson')}
          </p>

          <label className="field">
            <span className="field__label">{t('migrate.jsonLabel')}</span>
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
              {t('migrate.checkReport')}
            </button>
            <label className="button button--ghost">
              {t('migrate.chooseFile')}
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
              {t('migrate.skip')}
            </button>
          </div>

          {issues.length > 0 ? (
            <ul className="issues" aria-label={t('migrate.issuesAria')}>
              {issues.slice(0, 6).map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <>
          <p className="migration__summary">
            {t('migrate.summary.total')} <strong>{plan.report.total}</strong> ·{' '}
            {t('migrate.summary.ready')} <strong>{plan.report.ready}</strong> ·{' '}
            {t('migrate.summary.already')} <strong>{plan.report.alreadyMigrated}</strong> ·{' '}
            {t('migrate.summary.formatting')} <strong>{plan.report.withFormatting}</strong> ·{' '}
            {t('migrate.summary.attention')} <strong>{plan.report.needsAttention}</strong>
          </p>

          <ul className="preview" aria-label={t('migrate.previewAria')}>
            {plan.items.slice(0, PREVIEW_COUNT).map((item) => (
              <li key={`${String(item.legacyIndex)}-${item.title}`} className="preview__item">
                <p className="preview__title">
                  {item.title === '' ? t('list.untitledTitle') : item.title}
                </p>
                <p className="preview__text">
                  <span className="preview__label">{t('migrate.preview.before')}</span>{' '}
                  {clip(item.plaintext)}
                </p>
                <p className="preview__text">
                  <span className="preview__label">{t('migrate.preview.after')}</span>{' '}
                  {clip(item.entry?.text ?? '')}
                </p>
                <p className="preview__meta">
                  {t('migrate.preview.status', { status: item.status })}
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
                void run(() => onApply(plan), t('migrate.migratedNotice', { count: ready }));
              }}
            >
              {ready === 0
                ? t('migrate.nothingToMigrate')
                : t('migrate.migrateCount', { count: ready })}
            </button>
            <button
              type="button"
              className="button button--ghost"
              disabled={busy}
              onClick={() => {
                void run(onRollback, t('migrate.rolledBack'));
              }}
            >
              {t('migrate.rollback')}
            </button>
            <button type="button" className="link" onClick={onClose}>
              {t('migrate.continueWithout')}
            </button>
          </div>

          <p className="migration__note">{t('migrate.note')}</p>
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
