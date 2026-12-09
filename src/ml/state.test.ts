import { describe, expect, it, vi } from 'vitest';
import { makeProbe } from '@/ml/__fixtures__/probe';
import { ensureMlState, isMlState, loadMlState, saveMlState } from '@/ml/state';
import { META_KEYS, openTfdDatabase, setMeta } from '@/storage/db';

let counter = 0;
function uniqueDbName(): string {
  counter += 1;
  return `tfd-ml-test-${String(Date.now())}-${String(counter)}`;
}

const NOW = new Date('2026-12-09T10:00:00.000Z');

describe('isMlState', () => {
  it('валидное состояние → true', () => {
    expect(
      isMlState({
        tier: 'T1',
        downgraded: 'no-webgpu',
        probe: makeProbe(),
        decidedAt: NOW.toISOString(),
      }),
    ).toBe(true);
  });

  it('битые данные → false', () => {
    expect(isMlState({ tier: 'T9' })).toBe(false);
    expect(isMlState(null)).toBe(false);
  });
});

describe('loadMlState / saveMlState', () => {
  it('round-trip сохраняет состояние', async () => {
    const db = await openTfdDatabase(uniqueDbName());
    expect(await loadMlState(db)).toBeUndefined();

    const state = {
      tier: 'T0' as const,
      downgraded: 'matmul-slow',
      probe: makeProbe({ matmulMs: 300 }),
      decidedAt: NOW.toISOString(),
    };
    await saveMlState(db, state);
    expect(await loadMlState(db)).toEqual(state);
    db.close();
  });

  it('порченые данные трактуются как отсутствие', async () => {
    const db = await openTfdDatabase(uniqueDbName());
    await setMeta(db, META_KEYS.mlState, { tier: 'nope' });
    expect(await loadMlState(db)).toBeUndefined();
    db.close();
  });
});

describe('ensureMlState (TFD-1.12)', () => {
  it('первый запуск проводит пробу и сохраняет состояние', async () => {
    const db = await openTfdDatabase(uniqueDbName());
    const probe = vi.fn(() => Promise.resolve(makeProbe({ gpu: false })));
    const state = await ensureMlState(db, { probe, now: () => NOW });

    expect(probe).toHaveBeenCalledTimes(1);
    expect(state.tier).toBe('T1');
    expect(state.downgraded).toBe('no-webgpu');
    expect(state.decidedAt).toBe(NOW.toISOString());
    expect(await loadMlState(db)).toEqual(state);
    db.close();
  });

  it('повторный запуск читает meta.mlState и НЕ переигрывает пробу', async () => {
    const db = await openTfdDatabase(uniqueDbName());
    const probe = vi.fn(() => Promise.resolve(makeProbe()));

    const first = await ensureMlState(db, { probe, now: () => NOW });
    expect(probe).toHaveBeenCalledTimes(1);

    const second = await ensureMlState(db, {
      probe,
      now: () => new Date('2030-01-01T00:00:00.000Z'),
    });
    expect(probe).toHaveBeenCalledTimes(1); // проба не переигрывалась
    expect(second).toEqual(first);
    db.close();
  });

  it('порченый meta.mlState → проба проводится заново', async () => {
    const db = await openTfdDatabase(uniqueDbName());
    await setMeta(db, META_KEYS.mlState, { tier: 'nope' });

    const probe = vi.fn(() => Promise.resolve(makeProbe()));
    const state = await ensureMlState(db, { probe, now: () => NOW });
    expect(probe).toHaveBeenCalledTimes(1);
    expect(state.probe).toEqual(makeProbe());
    db.close();
  });
});
