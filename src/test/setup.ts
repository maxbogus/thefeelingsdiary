import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
// jsdom не реализует IndexedDB — подменяем на in-memory реализацию (TFD-1.3).
import 'fake-indexeddb/auto';
import { installIntersectionObserver, resetIntersectionObservers } from './intersection-observer';

// jsdom не реализует IntersectionObserver — инфинити-скролл опирается на мок,
// которым тест управляет вручную (TFD-1.32).
beforeEach(() => {
  installIntersectionObserver();
});

// Vitest запускается без `globals: true`, поэтому автоочистку React Testing
// Library регистрируем руками — иначе DOM копится между тестами.
afterEach(() => {
  cleanup();
  resetIntersectionObservers();
});
