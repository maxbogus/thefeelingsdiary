import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
// jsdom не реализует IndexedDB — подменяем на in-memory реализацию (TFD-1.3).
import 'fake-indexeddb/auto';

// Vitest запускается без `globals: true`, поэтому автоочистку React Testing
// Library регистрируем руками — иначе DOM копится между тестами.
afterEach(() => {
  cleanup();
});
