import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '@/app/App';
import { useDiary } from '@/app/store';
import { EMPTY_FILTER } from '@/entities/entry/filter';
import { openTfdDatabase } from '@/storage/db';
import { setLocale } from '@/i18n';

/** Чистим хранилище между тестами: имя БД у приложения фиксированное. */
beforeEach(async () => {
  setLocale('ru');
  useDiary.setState({
    repo: null,
    entries: [],
    selectedId: null,
    draftId: null,
    error: null,
    loading: false,
    lastDeleted: null,
    filter: EMPTY_FILTER,
    screen: 'list',
    view: 'diary',
  });
  globalThis.localStorage.clear();

  const db = await openTfdDatabase();
  await db.clear('entries');
  await db.clear('meta');
  db.close();
});

describe('App', () => {
  it('открывает пустой дневник и объясняет, что делать', async () => {
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Feelings diary' })).toBeVisible();
    expect(screen.getByText(/Записей пока нет/)).toBeVisible();
    expect(screen.getByText(/Создайте запись/)).toBeVisible();
  });

  it('кнопка «Новая запись» сразу открывает редактор, а не экран эмоций (баг)', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    // Раньше сначала открывался только пикер эмоций; теперь редактор сразу.
    await user.click(screen.getByRole('tab', { name: 'Новая запись' }));

    const editor = await screen.findByRole('region', { name: 'Редактор записи' });
    expect(editor).toBeVisible();
    expect(within(editor).getByLabelText('Заголовок записи')).toBeVisible();
    expect(useDiary.getState().entries).toHaveLength(1);
    expect(useDiary.getState().selectedId).not.toBeNull();
  });

  it('убирает пустой черновик, если закрыть редактор без ввода', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    await user.click(screen.getByRole('tab', { name: 'Новая запись' }));
    const editor = await screen.findByRole('region', { name: 'Редактор записи' });
    expect(useDiary.getState().entries).toHaveLength(1);

    // Закрываем без ввода — пустая запись не должна остаться в дневнике.
    await user.click(within(editor).getByRole('button', { name: '← К списку' }));

    await waitFor(() => {
      expect(useDiary.getState().entries).toHaveLength(0);
    });
    expect(useDiary.getState().selectedId).toBeNull();
  });

  it('не запускает миграцию, когда старых записей нет', async () => {
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Feelings diary' })).toBeVisible();
    expect(screen.queryByText('Перенос старого дневника')).toBeNull();
  });

  it('показывает бренд старого сайта и создаёт запись табом «Новая запись» (TFD-1.17)', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    // Шапка повторяет исходный сайт: «Feelings diary» в тулбаре.
    expect(screen.getByText('Feelings diary')).toBeVisible();

    // Создание — табом «Новая запись»: сразу открывается редактор.
    await user.click(screen.getByRole('tab', { name: 'Новая запись' }));

    expect(await screen.findByRole('region', { name: 'Редактор записи' })).toBeVisible();
    expect(useDiary.getState().entries).toHaveLength(1);
  });

  it('показывает футер с внешними ссылками и ссылкой на репозиторий (TFD-1.18)', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    const vk = screen.getByRole('link', { name: 'VK' });
    expect(vk).toHaveAttribute('href', 'https://vk.com/thefeelingsdiary');
    expect(vk.querySelector('img')).toHaveAttribute('alt', 'VK');

    const github = screen.getByRole('link', { name: 'GitHub' });
    expect(github).toHaveAttribute('href', 'https://github.com/maxbogus/thefeelingsdiary');
    expect(github.querySelector('img')).toHaveAttribute('alt', 'GitHub');

    const alpha = screen.getByRole('link', { name: 'Alpha Function' });
    expect(alpha).toHaveAttribute('href', 'https://alpha-function.ru/');
    expect(alpha.querySelector('img')).toHaveAttribute('alt', 'Alpha Function');
  });

  it('показывает форму обратной связи: почта и Telegram (TFD-3.11)', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    const mail = screen.getByRole('link', { name: /Написать на почту/ });
    expect(mail).toHaveAttribute('href', 'mailto:maxbogus@vk.com');
    expect(mail).toHaveTextContent('maxbogus@vk.com');

    const tg = screen.getByRole('link', { name: /Написать в Telegram/ });
    expect(tg).toHaveAttribute('href', 'https://t.me/maxbogus');
    expect(tg).toHaveTextContent('@maxbogus');
  });

  it('даёт сохранить копию дневника на табе «Данные» (US-6, TFD-1.8a)', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    await user.click(screen.getByRole('tab', { name: 'Данные' }));

    expect(screen.getByRole('button', { name: /Сохранить копию/ })).toBeVisible();
  });

  it('показывает действия бэкапа на табе «Данные» (TFD-1.8)', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    await user.click(screen.getByRole('tab', { name: 'Данные' }));

    expect(screen.getByText('Дневник хранится на этом устройстве')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Скачать Markdown' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Печать в PDF' })).toBeVisible();
    expect(screen.getByRole('button', { name: /Сохранить копию/ })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Импорт JSON' })).toBeVisible();
    // Вход на экран миграции — только авто-появлением на старте: кнопки нет.
    expect(screen.queryByRole('button', { name: 'Импорт старого дневника' })).toBeNull();
  });

  it('применяет настроение к открытой записи, а не создаёт дубль (TFD-1.20)', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    // Создаём запись табом «Новая запись» и открываем её.
    await user.click(screen.getByRole('tab', { name: 'Новая запись' }));
    const editor = await screen.findByRole('region', { name: 'Редактор записи' });

    // Настроение задаётся в пикере самой записи, дубль не создаётся.
    await user.click(within(editor).getByRole('button', { name: 'Плохо' }));

    await waitFor(() => {
      expect(useDiary.getState().entries[0]?.mood).toBe('terrible');
    });
    expect(useDiary.getState().entries).toHaveLength(1);
  });

  it('удаляет запись с возможностью отмены вместо confirm (TFD-1.22)', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    await user.click(screen.getByRole('tab', { name: 'Новая запись' }));
    await screen.findByRole('region', { name: 'Редактор записи' });
    expect(useDiary.getState().entries).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: /Удалить запись/ }));

    expect(await screen.findByText('Запись удалена')).toBeVisible();
    expect(useDiary.getState().entries).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Отменить' }));

    await waitFor(() => {
      expect(useDiary.getState().entries).toHaveLength(1);
    });
    expect(screen.queryByText('Запись удалена')).toBeNull();
  });

  it('держит создание в списке на мобильном, без кнопки «Новая запись» (TFD-1.39/1.40)', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    // Кнопки «Новая запись» нет ни в шапке, ни в списке.
    expect(screen.queryByRole('button', { name: 'Новая запись' })).toBeNull();

    // Вход создания — «Создать запись» в шапке списка (на десктопе скрыт CSS).
    const list = screen.getByRole('region', { name: 'Записи' });
    const add = within(list).getByRole('button', { name: 'Создать запись' });
    expect(add).toHaveClass('list__add');
    expect(document.querySelector('.fab')).toBeNull();
  });

  it('чип фильтра не создаёт запись, а включает фильтр (TFD-1.31)', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    await user.click(screen.getByRole('button', { name: 'Фильтр: Плохо' }));

    expect(useDiary.getState().entries).toHaveLength(0);
    expect(useDiary.getState().filter).toEqual({ moods: ['terrible'], period: 'all' });
  });

  it('переключает экран списка и редактора, «назад» закрывает запись (TFD-1.33)', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    expect(document.querySelector('.shell__body')).toHaveAttribute('data-screen', 'list');
    expect(document.querySelector('.shell__body')).toHaveAttribute('data-layout', 'single');

    await user.click(screen.getByRole('tab', { name: 'Новая запись' }));
    await screen.findByRole('region', { name: 'Редактор записи' });

    expect(useDiary.getState().selectedId).not.toBeNull();
    expect(document.querySelector('.shell__body')).toHaveAttribute('data-screen', 'editor');

    window.dispatchEvent(new PopStateEvent('popstate'));

    await waitFor(() => {
      expect(useDiary.getState().selectedId).toBeNull();
    });
    expect(document.querySelector('.shell__body')).toHaveAttribute('data-screen', 'list');
  });

  it('кнопка «Создать запись» сразу создаёт запись и открывает редактор', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    expect(document.querySelector('.shell__body')).toHaveAttribute('data-screen', 'list');

    await user.click(screen.getByRole('button', { name: 'Создать запись' }));

    expect(await screen.findByRole('region', { name: 'Редактор записи' })).toBeVisible();
    expect(useDiary.getState().entries).toHaveLength(1);
    expect(useDiary.getState().selectedId).not.toBeNull();
    expect(document.querySelector('.shell__body')).toHaveAttribute('data-screen', 'editor');
  });

  it('держит блок настроения в колонке редактора, а не в списке (US-3)', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    await user.click(screen.getByRole('tab', { name: 'Новая запись' }));
    const editor = await screen.findByRole('region', { name: 'Редактор записи' });
    expect(within(editor).getByRole('button', { name: 'Хорошо' })).toBeVisible();

    const list = screen.getByRole('region', { name: 'Записи' });
    expect(within(list).queryByRole('button', { name: 'Хорошо' })).toBeNull();
  });

  it('переключает таб «Анализ» и обратно «Дневник» (TFD-2.13)', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    // По умолчанию открыт «Дневник».
    expect(screen.getByRole('tab', { name: 'Дневник' })).toHaveAttribute('aria-selected', 'true');
    expect(document.querySelector('.shell__body')).not.toBeNull();

    await user.click(screen.getByRole('tab', { name: 'Анализ' }));

    expect(useDiary.getState().view).toBe('insights');
    expect(screen.getByRole('tab', { name: 'Анализ' })).toHaveAttribute('aria-selected', 'true');
    expect(document.querySelector('.shell__body')).toBeNull();
    expect(document.querySelector('.insights')).not.toBeNull();
    expect(screen.getByRole('region', { name: 'Анализ настроения' })).toBeVisible();

    await user.click(screen.getByRole('tab', { name: 'Дневник' }));

    expect(useDiary.getState().view).toBe('diary');
    expect(document.querySelector('.shell__body')).not.toBeNull();
  });

  it('переносит ML-настройки в отдельный таб «Настройки» (TFD-2.14)', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    // На вкладке «Дневник» ML-панелей нет — они живут в «Настройках».
    expect(screen.queryByRole('region', { name: 'Анализ на устройстве' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Настройки анализа' })).toBeNull();

    await user.click(screen.getByRole('tab', { name: 'Настройки' }));

    expect(useDiary.getState().view).toBe('settings');
    expect(screen.getByRole('tab', { name: 'Настройки' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('region', { name: 'Анализ на устройстве' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Настройки анализа' })).toBeVisible();
    expect(screen.getByText(/Ступень:/)).toBeVisible();

    await user.click(screen.getByRole('tab', { name: 'Дневник' }));

    expect(useDiary.getState().view).toBe('diary');
    expect(screen.getByRole('region', { name: 'Записи' })).toBeVisible();
  });

  it('таб записи: «Новая запись» без выбора, дата и время — с выбранной (TFD-2.15)', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    // По умолчанию список открыт на полный экран: активен «Дневник».
    expect(screen.getByRole('tab', { name: 'Дневник' })).toHaveAttribute('aria-selected', 'true');
    const body = document.querySelector('.shell__body');
    expect(body).toHaveAttribute('data-layout', 'single');
    expect(body).toHaveAttribute('data-screen', 'list');

    // Таб записи без выбора называется «Новая запись»; тап сразу открывает редактор.
    await user.click(screen.getByRole('tab', { name: 'Новая запись' }));
    await screen.findByRole('region', { name: 'Редактор записи' });
    expect(useDiary.getState().screen).toBe('editor');
    expect(document.querySelector('.shell__body')).toHaveAttribute('data-screen', 'editor');

    // С выбранной записью таб показывает её дату и время.
    const entryTab = screen.getByRole('tab', { name: /^Запись/ });
    expect(entryTab).toHaveAttribute('aria-selected', 'true');
    expect(entryTab).toHaveTextContent(/\d{2}\.\d{2}\.\d{4} \d{2}:\d{2}/);
    expect(useDiary.getState().selectedId).not.toBeNull();
  });

  it('переключает язык интерфейса на английский (RU по умолчанию)', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Feelings diary' });

    // По умолчанию интерфейс русский.
    expect(screen.getByRole('tab', { name: 'Дневник' })).toBeVisible();
    expect(document.documentElement.lang).toBe('ru');

    await user.click(screen.getByRole('tab', { name: 'Настройки' }));
    const panel = screen.getByRole('region', { name: 'Язык' });
    await user.click(within(panel).getByRole('radio', { name: 'English' }));

    // Дерево перерисовалось по-английски, <html lang> обновился.
    expect(await screen.findByRole('tab', { name: 'Diary' })).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Settings' })).toHaveAttribute('aria-selected', 'true');
    expect(document.documentElement.lang).toBe('en');
  });
});
