import type { IDBPDatabase } from 'idb';
import {
  EntrySchema,
  docToPlaintext,
  emptyDoc,
  type Analysis,
  type Entry,
  type Mood,
  type TipTapDoc,
} from '@/entities/entry/schema';
import type { TfdDatabase } from '@/storage/db';

/**
 * Репозиторий записей (TFD-1.3).
 *
 * Наружу отдаётся полный список, а не страницы: при 2 000 записей фильтрация и
 * поиск в памяти дешевле курсоров (ADR-002), а пагинация остаётся делом UI.
 * Все записи валидируются схемой на входе — это граница хранилища.
 */

export interface NewEntryInput {
  title?: string;
  mood?: Mood | null;
  doc?: TipTapDoc;
  createdAt?: Date;
  links?: string[];
  people?: string[];
  situations?: string[];
  goals?: string[];
  legacyId?: number;
  legacyCreated?: string;
}

export interface EntryPatch {
  title?: string;
  mood?: Mood | null;
  doc?: TipTapDoc;
  links?: string[];
  people?: string[];
  situations?: string[];
  goals?: string[];
  analysis?: Analysis;
}

export interface EntriesRepo {
  create(input?: NewEntryInput): Promise<Entry>;
  get(id: string): Promise<Entry | undefined>;
  listAll(): Promise<Entry[]>;
  put(entry: Entry): Promise<Entry>;
  update(id: string, patch: EntryPatch): Promise<Entry | undefined>;
  putMany(entries: readonly Entry[]): Promise<number>;
  remove(id: string): Promise<void>;
  clearAnalyses(): Promise<number>;
  count(): Promise<number>;
}

/** Запись не прошла схему — значит, пришла снаружи и повреждена. */
export class InvalidEntryError extends Error {
  constructor(
    message: string,
    readonly issues: readonly string[],
  ) {
    super(message);
    this.name = 'InvalidEntryError';
  }
}

export function createEntriesRepo(db: IDBPDatabase<TfdDatabase>): EntriesRepo {
  function assertValid(entry: Entry): void {
    const parsed = EntrySchema.safeParse(entry);
    if (parsed.success) return;
    throw new InvalidEntryError(
      `Запись ${entry.id} не соответствует схеме`,
      parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
    );
  }

  return {
    async create(input = {}) {
      const now = new Date();
      const doc = input.doc ?? emptyDoc();
      const entry: Entry = {
        id: createEntryId(),
        createdAt: (input.createdAt ?? now).toISOString(),
        updatedAt: now.toISOString(),
        title: input.title ?? '',
        mood: input.mood ?? null,
        doc,
        text: docToPlaintext(doc),
        ...(input.links === undefined ? {} : { links: input.links }),
        ...(input.people === undefined ? {} : { people: input.people }),
        ...(input.situations === undefined ? {} : { situations: input.situations }),
        ...(input.goals === undefined ? {} : { goals: input.goals }),
        ...(input.legacyId === undefined ? {} : { legacyId: input.legacyId }),
        ...(input.legacyCreated === undefined ? {} : { legacyCreated: input.legacyCreated }),
      };
      assertValid(entry);
      await db.put('entries', entry);
      return entry;
    },

    async get(id) {
      return db.get('entries', id);
    },

    async listAll() {
      const entries = await db.getAllFromIndex('entries', 'createdAt');
      // Индекс отдаёт по возрастанию; в дневнике новые записи сверху.
      return entries.reverse();
    },

    async put(entry) {
      assertValid(entry);
      await db.put('entries', entry);
      return entry;
    },

    async update(id, patch) {
      const current = await db.get('entries', id);
      if (current === undefined) return undefined;

      const doc = patch.doc ?? current.doc;
      const next: Entry = {
        ...current,
        title: patch.title ?? current.title,
        mood: patch.mood === undefined ? current.mood : patch.mood,
        doc,
        text: docToPlaintext(doc),
        updatedAt: new Date().toISOString(),
        ...(patch.analysis === undefined ? {} : { analysis: patch.analysis }),
        ...(patch.links === undefined ? {} : { links: patch.links }),
        ...(patch.people === undefined ? {} : { people: patch.people }),
        ...(patch.situations === undefined ? {} : { situations: patch.situations }),
        ...(patch.goals === undefined ? {} : { goals: patch.goals }),
      };
      assertValid(next);
      await db.put('entries', next);
      return next;
    },

    async putMany(entries) {
      for (const entry of entries) assertValid(entry);
      const tx = db.transaction('entries', 'readwrite');
      const store = tx.objectStore('entries');
      await Promise.all(entries.map((entry) => store.put(entry)));
      await tx.done;
      return entries.length;
    },

    async clearAnalyses() {
      const entries = await db.getAll('entries');
      const next: Entry[] = [];
      for (const entry of entries) {
        if (entry.analysis === undefined) continue;
        const rest = { ...entry };
        delete rest.analysis;
        next.push(rest);
      }
      if (next.length === 0) return 0;
      const tx = db.transaction('entries', 'readwrite');
      const store = tx.objectStore('entries');
      await Promise.all(next.map((entry) => store.put(entry)));
      await tx.done;
      return next.length;
    },

    async remove(id) {
      await db.delete('entries', id);
    },

    async count() {
      return db.count('entries');
    },
  };
}

/** Минимальный контракт Web Crypto, который нам реально нужен. */
interface CryptoLike {
  randomUUID?: (() => string) | undefined;
  getRandomValues?: (<T extends ArrayBufferView>(array: T) => T) | undefined;
}

/**
 * UUID v4. `crypto.randomUUID` есть не во всех окружениях (и не в старом jsdom),
 * поэтому есть детерминированный фолбэк через `getRandomValues`.
 */
export function createEntryId(): string {
  const cryptoObject = globalThis.crypto as CryptoLike | undefined;

  if (typeof cryptoObject?.randomUUID === 'function') {
    return cryptoObject.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (typeof cryptoObject?.getRandomValues === 'function') {
    cryptoObject.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40; // version 4
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80; // variant 10

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
