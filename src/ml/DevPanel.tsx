import type { ReactElement } from 'react';
import { decidePackPolicy, toDeviceProfile } from '@/ml/device-policy';
import type { MlState } from '@/ml/state';
import { formatBytes } from '@/storage/quota';

/**
 * Dev-панель capability probe (TFD-1.12).
 *
 * Рендерится только в dev-сборке (`import.meta.env.DEV` в `App`), поэтому в
 * прод-бандл не попадает. Показывает ступень, причину спуска и все сырые числа
 * пробы — по ним видно, почему устройство получило T2/T1/T0.
 */

export interface DevPanelProps {
  /** Результат пробы; `null` — проба ещё идёт. */
  readonly mlState: MlState | null;
}

function formatMs(value: number | null): string {
  return value === null ? '—' : `${value.toFixed(1)} мс`;
}

function formatCount(value: number | null, unit: string): string {
  return value === null ? '—' : `${String(value)} ${unit}`;
}

function formatBool(value: boolean | null): string {
  if (value === null) return '—';
  return value ? 'да' : 'нет';
}

export function DevPanel({ mlState }: DevPanelProps): ReactElement {
  // Политика паков (TFD-2.9): видно, что слабое устройство получит только
  // лёгкие паки, а экономия трафика — одни правила. Считается по пробе.
  const policy = mlState === null ? null : decidePackPolicy(toDeviceProfile(mlState.probe));

  // Свёрнута по умолчанию: заголовок всегда виден, сырые числа пробы —
  // только по клику (не занимает угол экрана во время работы).
  return (
    <aside className="dev-panel" aria-label="ML capability probe">
      <details>
        <summary className="dev-panel__title">
          {mlState === null ? (
            'ML probe: ожидание…'
          ) : (
            <>
              ML probe: ступень <strong>{mlState.tier}</strong>
              {mlState.downgraded === null ? '' : ` · причина: ${mlState.downgraded}`}
            </>
          )}
        </summary>
        {mlState === null || policy === null ? null : (
          <dl className="dev-panel__grid">
            <dt>WebGPU</dt>
            <dd>{formatBool(mlState.probe.gpu)}</dd>
            <dt>matmul 128³×20</dt>
            <dd>{formatMs(mlState.probe.matmulMs)}</dd>
            <dt>deviceMemory</dt>
            <dd>{formatCount(mlState.probe.deviceMemory, 'ГиБ')}</dd>
            <dt>hardwareConcurrency</dt>
            <dd>{formatCount(mlState.probe.hardwareConcurrency, 'потоков')}</dd>
            <dt>saveData</dt>
            <dd>{formatBool(mlState.probe.saveData)}</dd>
            <dt>effectiveType</dt>
            <dd>{mlState.probe.effectiveType ?? '—'}</dd>
            <dt>storage</dt>
            <dd>
              {formatBytes(mlState.probe.storageUsage)} / {formatBytes(mlState.probe.storageQuota)}
            </dd>
            <dt>decidedAt</dt>
            <dd>{mlState.decidedAt}</dd>
            <dt>Политика паков</dt>
            <dd>
              {policy.mode}
              {policy.offered.length > 0 ? ` · ${policy.offered.join(', ')}` : ''}
            </dd>
            {policy.note === null ? null : (
              <>
                <dt>Ограничение</dt>
                <dd>{policy.note}</dd>
              </>
            )}
          </dl>
        )}
      </details>
    </aside>
  );
}
