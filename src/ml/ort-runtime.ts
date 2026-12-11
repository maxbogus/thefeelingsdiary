import mjsUrl from './vendor/ort-wasm-simd-threaded.asyncify.mjs?url';
import wasmUrl from './vendor/ort-wasm-simd-threaded.asyncify.wasm?url';

/**
 * Пути ORT-рантайма для `transformers.js` (TFD-2.4, ADR-003).
 *
 * Файлы лежат в `src/ml/vendor/` (их копирует Vite-плагин `tfd-vendor-ort-runtime`
 * из `onnxruntime-web`; пакет закрыт `exports`-картой, поэтому deep-`?url`-импорт
 * невозможен). `?url` заставляет Vite эмитить их в `dist/assets` с контент-хэшем:
 * сменилась версия рантайма → сменился хэш в имени → сброс кэша статики.
 */
export const ORT_WASM_PATHS = { mjs: mjsUrl, wasm: wasmUrl } as const;
