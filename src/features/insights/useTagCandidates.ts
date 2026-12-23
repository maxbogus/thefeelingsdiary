import { useEffect, useMemo, useState } from 'react';
import type { TagAliases } from '@/entities/tag/aliases';
import { matchGhostTags, type GhostTag } from '@/entities/tag/ghost';
import type { RawTag, Tag } from '@/entities/tag/schema';
import { extractRawTags, scanDictionary } from '@/ml/tags';

/** Дебаунс извлечения тегов из тела (Фаза 3, ADR-008). */
export const TAG_DEBOUNCE_MS = 600;

export interface UseTagCandidatesOptions {
  readonly text: string;
  /** Словарь тегов пользователя (инъекция словаря в извлечение). */
  readonly dictionary: readonly Tag[];
  /** Ключи тегов, уже стоящие на записи — их не предлагаем. */
  readonly appliedKeys: readonly string[];
  /** Ключи, отклонённые пользователем в сессии — не предлагаем (Фаза 4). */
  readonly rejectedKeys?: readonly string[];
  /** Алиасы слияния (Фаза 5): сырой ключ резолвится в канон. */
  readonly aliases?: TagAliases;
  /** Выключить подсказки (режим «не предлагать»). */
  readonly enabled?: boolean;
}

/**
 * Кандидаты-призраки тегов из тела записи (Фаза 3, ADR-008).
 *
 * Извлечение сырых тегов дебаунсится на 600 мс и отменяется `AbortController`
 * при новом вводе (3.4). Матчинг со словарём (`Map.get`, O(1)) пересчитывается
 * отдельно (зависит от `dictionary`/`appliedKeys`): смена словаря не требует
 * переизвлечения (3.5). Извлечение локальное (правила) — вызовов модели нет.
 * Применение кандидата — только кликом (Фаза 4), здесь ничего не пишется.
 */
export function useTagCandidates({
  text,
  dictionary,
  appliedKeys,
  rejectedKeys = [],
  aliases = {},
  enabled = true,
}: UseTagCandidatesOptions): readonly GhostTag[] {
  const [rawTags, setRawTags] = useState<readonly RawTag[]>([]);

  useEffect(() => {
    if (!enabled || text.trim() === '') {
      setRawTags([]);
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void (async () => {
        await Promise.resolve();
        if (controller.signal.aborted) return;
        setRawTags(extractRawTags(text));
      })();
    }, TAG_DEBOUNCE_MS);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [text, enabled]);

  return useMemo(() => {
    if (!enabled || text.trim() === '') return [];
    const excluded = new Set([...appliedKeys, ...rejectedKeys]);
    const scan = scanDictionary(text, dictionary);
    return matchGhostTags([...rawTags, ...scan], dictionary, aliases).filter(
      (ghost) => !excluded.has(ghost.key),
    );
  }, [rawTags, text, dictionary, appliedKeys, rejectedKeys, aliases, enabled]);
}
