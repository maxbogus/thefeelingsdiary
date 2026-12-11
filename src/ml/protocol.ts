import type { PackName } from '@/ml/packs';

/** Протокол обмена главного потока с ML-воркером (TFD-2.2). */

export interface AnalyzeRequest {
  readonly type: 'analyze';
  readonly id: number;
  readonly text: string;
  readonly packId: PackName;
  readonly device: 'webgpu' | 'wasm';
  readonly dtype: 'fp16' | 'q8';
}

export interface Prediction {
  readonly label: string;
  readonly score: number;
}

export interface AnalyzeSuccess {
  readonly type: 'result';
  readonly id: number;
  readonly predictions: readonly Prediction[];
  /** Время загрузки весов (первый вызов), мс. */
  readonly loadMs: number;
  /** Время самого инференса, мс. */
  readonly inferMs: number;
}

export interface AnalyzeFailure {
  readonly type: 'error';
  readonly id: number;
  readonly message: string;
}

export type AnalyzeResponse = AnalyzeSuccess | AnalyzeFailure;
