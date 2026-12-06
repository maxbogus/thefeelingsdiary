import type { ReactElement } from 'react';
import './styles/app.css';

interface PhaseCard {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
}

const PHASES: readonly PhaseCard[] = [
  { id: 'phase-1', title: 'Фаза 1 — MVP', detail: 'редактор, IndexedDB, миграция, офлайн' },
  { id: 'phase-2', title: 'Фаза 2 — ML на устройстве', detail: 'настроение, семантика, тренды' },
  { id: 'phase-3', title: 'Фаза 3 — доверие', detail: 'шифрование, эмоции, импорт' },
];

/**
 * Одноэкранный shell: роутера нет намеренно — приложение одностраничное,
 * а любая навигация живёт в состоянии. Содержимое появится в TFD-1.5/1.6.
 */
export function App(): ReactElement {
  return (
    <main className="shell">
      <header className="shell__header">
        <h1 className="shell__title">The Feelings Diary</h1>
        <p className="shell__subtitle">
          Локальный дневник чувств: записи и анализ остаются в браузере
        </p>
      </header>

      <section className="shell__phases" aria-label="Фазы проекта">
        {PHASES.map((phase) => (
          <article key={phase.id} className="phase">
            <h2 className="phase__title">{phase.title}</h2>
            <p className="phase__detail">{phase.detail}</p>
          </article>
        ))}
      </section>

      <footer className="shell__footer">
        <p>
          Каркас собран в TFD-1.1. Требования — <code>docs/SPEC.md</code>, решения —{' '}
          <code>docs/ADR-001-stack.md</code>.
        </p>
      </footer>
    </main>
  );
}
