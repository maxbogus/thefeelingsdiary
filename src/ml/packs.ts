import { CAP_CHARS } from '@/ml/truncate';

/**
 * Паки моделей (TFD-2.2, ADR-003). Источник истины — `models.manifest.json`,
 * консистентность проверяет `make assets-check`. Веса отдаются только со своего
 * origin (`/models/...`), `env.allowRemoteModels = false`.
 *
 * Worker грузит модель в layout transformers.js: каталог `/models/<dir>/` с
 * `config.json`, `tokenizer.json` и `onnx/model_<dtype>.onnx`.
 */
export const MODELS_ORIGIN = '/models';

export type PackName = 'mood' | 'mood-fp16';

export interface PackConfig {
  readonly id: PackName;
  /** Каталог модели внутри `/models/` (layout transformers.js). */
  readonly dir: string;
  /** dtype пака по manifest: int8 (WASM-квант) / fp16 (WebGPU). */
  readonly manifestDtype: 'int8' | 'fp16';
  /** dtype в терминах transformers.js. */
  readonly runtimeDtype: 'q8' | 'fp16';
  /** cap обрезки текста, символов (ADR-002). */
  readonly cap: number;
  readonly modelId: string;
  readonly revision: string;
}

export const PACKS: Readonly<Record<PackName, PackConfig>> = {
  mood: {
    id: 'mood',
    dir: 'mood',
    manifestDtype: 'int8',
    runtimeDtype: 'q8',
    cap: CAP_CHARS.tiny,
    modelId: 'seara/rubert-tiny2-russian-sentiment',
    revision: 'ad9be38671d4444945734cce7cdaadacc5002cc4',
  },
  'mood-fp16': {
    id: 'mood-fp16',
    dir: 'mood',
    manifestDtype: 'fp16',
    runtimeDtype: 'fp16',
    cap: CAP_CHARS.tiny,
    modelId: 'seara/rubert-tiny2-russian-sentiment',
    revision: 'ad9be38671d4444945734cce7cdaadacc5002cc4',
  },
};

/** URL каталога пака на своём origin. */
export function packUrl(dir: string): string {
  return `${MODELS_ORIGIN}/${dir}`;
}

/** Размеры паков из models.manifest.json / docs/MODELS.md (для панели согласия). */
export const MOOD_PACK_SIZES = { int8: '29.4 МБ', fp16: '58.5 МБ' } as const;

/** Подпись размера для панели «Анализ на устройстве» (TFD-2.3). */
export const PACK_SIZE_LABEL = `${MOOD_PACK_SIZES.int8} (CPU) · ${MOOD_PACK_SIZES.fp16} (GPU)`;

/**
 * Одноразовая загрузка ORT-рантайма (TFD-2.4): wasm+mjs бандлятся в dist,
 * грузятся лениво после согласия. Размер — gzip (~6.5 МБ), как в ADR-003.
 */
export const ORT_RUNTIME_LABEL = '6.5 МБ';
