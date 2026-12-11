import { describe, expect, it } from 'vitest';
import { META_KEYS, openTfdDatabase, setMeta } from '@/storage/db';
import { loadConsent, saveConsent } from '@/ml/consent';

describe('ml consent (TFD-2.3)', () => {
  it('сохраняет и читает согласие', async () => {
    const db = await openTfdDatabase(`tfd-consent-${Math.random().toString(36).slice(2)}`);
    try {
      expect(await loadConsent(db)).toBeUndefined();
      await saveConsent(db, 'granted');
      expect(await loadConsent(db)).toBe('granted');
      await saveConsent(db, 'disabled');
      expect(await loadConsent(db)).toBe('disabled');
    } finally {
      db.close();
    }
  });

  it('мусор в meta → undefined (как будто не спрашивали)', async () => {
    const db = await openTfdDatabase(`tfd-consent-${Math.random().toString(36).slice(2)}`);
    try {
      await setMeta(db, META_KEYS.mlConsent, 'bogus');
      expect(await loadConsent(db)).toBeUndefined();
    } finally {
      db.close();
    }
  });
});
