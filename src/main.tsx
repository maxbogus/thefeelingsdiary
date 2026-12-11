import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';

// Локальные шрифты (@fontsource, ADR-001, TFD-1.17): только нужные веса и
// подмножества cyrillic + latin, чтобы не тянуть лишние файлы и не делать
// ни одного запроса к стороннему origin (SPEC §6).
import '@fontsource/nunito/cyrillic-300.css';
import '@fontsource/nunito/cyrillic-400.css';
import '@fontsource/nunito/cyrillic-500.css';
import '@fontsource/nunito/cyrillic-700.css';
import '@fontsource/nunito/cyrillic-800.css';
import '@fontsource/nunito/latin-300.css';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-500.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/roboto/cyrillic-400.css';
import '@fontsource/roboto/cyrillic-500.css';
import '@fontsource/roboto/latin-400.css';
import '@fontsource/roboto/latin-500.css';

import '@/app/styles/global.css';

// Dev-хук ML (TFD-2.2): `window.__tfdAnalyze('текст')` в консоли. Только dev —
// в прод-бандле `import.meta.env.DEV` вырезает ветку вместе с воркером.
if (import.meta.env.DEV) {
  void import('@/ml/dev-hook').then((module) => {
    module.installDevHook();
  });
}

const rootElement = document.getElementById('root');

if (rootElement === null) {
  throw new Error('Root element #root is missing in index.html');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
