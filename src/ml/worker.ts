import { env, pipeline } from '@huggingface/transformers';
import { ORT_WASM_PATHS } from '@/ml/ort-runtime';
import { PACKS } from '@/ml/packs';
import type { PackName } from '@/ml/packs';
import type { AnalyzeRequest, AnalyzeResponse, Prediction } from '@/ml/protocol';

/**
 * ML-воркер (TFD-2.2): грузит ONNX через transformers.js и считает настроение.
 *
 * Веса только со своего origin: `allowRemoteModels = false`. Конвейер кэшируется
 * по паку/устройству/dtype — повторный анализ не перезагружает модель. Тяжёлый
 * рантайм живёт в отдельном чанке воркера и не попадает на первый экран.
 */

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = '/models/';
env.useBrowserCache = true;

// ORT-рантайм — из наших ассетов `dist/assets` (хэш в имени), а не из jsdelivr
// CDN, куда transformers.js уходит по умолчанию. `wasmPaths` объектом включает
// предзагрузку wasm и фабрики из своего origin (ADR-003).
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.wasmPaths = ORT_WASM_PATHS;
}

type Classifier = (text: string) => Promise<Prediction[]>;

interface WorkerScope {
  onmessage: ((event: MessageEvent<AnalyzeRequest>) => void) | null;
  postMessage(message: AnalyzeResponse): void;
}

const scope = self as unknown as WorkerScope;

let cached: { readonly key: string; readonly classifier: Classifier } | null = null;

async function getClassifier(
  packId: PackName,
  device: 'webgpu' | 'wasm',
  dtype: 'fp16' | 'q8',
): Promise<Classifier> {
  const key = `${packId}|${device}|${dtype}`;
  if (cached !== null && cached.key === key) return cached.classifier;
  const pack = PACKS[packId];
  // model = каталог под localModelPath; dtype выбирает onnx/model_<dtype>.onnx.
  const classifier = (await pipeline('text-classification', pack.dir, {
    device,
    dtype,
    local_files_only: true,
  })) as unknown as Classifier;
  cached = { key, classifier };
  return classifier;
}

async function handle(request: AnalyzeRequest): Promise<void> {
  const started = performance.now();
  try {
    const classifier = await getClassifier(request.packId, request.device, request.dtype);
    const loadMs = performance.now() - started;
    const inferStart = performance.now();
    const predictions = normalizePredictions(await classifier(request.text));
    const inferMs = performance.now() - inferStart;
    scope.postMessage({ type: 'result', id: request.id, predictions, loadMs, inferMs });
  } catch (error) {
    scope.postMessage({
      type: 'error',
      id: request.id,
      message: error instanceof Error ? error.message : 'worker-error',
    });
  }
}

/** Приводит ответ классификатора к ровному массиву `{label, score}`. */
function normalizePredictions(output: Prediction[] | Prediction): Prediction[] {
  const list = Array.isArray(output) ? output : [output];
  return list.map((item) => ({ label: item.label, score: item.score }));
}

scope.onmessage = (event) => {
  const message = event.data;
  // Протокол пока один: всё, что не `analyze`, игнорируем.
  if ((message as { readonly type: string }).type !== 'analyze') return;
  void handle(message);
};
