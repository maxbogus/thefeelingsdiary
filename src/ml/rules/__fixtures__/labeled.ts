import type { Mood } from '@/entities/entry/schema';

/**
 * Размеченный набор для приёмки T0 (TFD-1.11): 60 коротких записей, по 20 на
 * каждое настроение. Тексты нейтральные (содержимое дневника в репозитории не
 * живёт), размечены вручную. Гейт — macro-согласие ≥ 0.70 (ADR-002).
 */

export interface LabeledSample {
  readonly text: string;
  readonly mood: Mood;
}

export const LABELED_SAMPLES: readonly LabeledSample[] = [
  // good (20)
  { text: 'Отлично провёл день', mood: 'good' },
  { text: 'Как же классно сегодня', mood: 'good' },
  { text: 'Утро было прекрасно', mood: 'good' },
  { text: 'Всё сложилось замечательно', mood: 'good' },
  { text: 'Чувствую радость', mood: 'good' },
  { text: 'Было очень весело', mood: 'good' },
  { text: 'Смешно до слёз', mood: 'good' },
  { text: 'Я люблю такие вечера', mood: 'good' },
  { text: 'Мне нравится эта погода', mood: 'good' },
  { text: 'Так приятно слышать это', mood: 'good' },
  { text: 'Я счастлив сегодня', mood: 'good' },
  { text: 'Маленькая победа', mood: 'good' },
  { text: 'Успех на работе', mood: 'good' },
  { text: 'Доволен результатом', mood: 'good' },
  { text: 'Очень красиво на закате', mood: 'good' },
  { text: 'Полный кайф', mood: 'good' },
  { text: 'Хорошо что мы встретились', mood: 'good' },
  { text: 'Супер день', mood: 'good' },
  { text: 'Сплошной позитив', mood: 'good' },
  { text: 'Смеялся весь вечер', mood: 'good' },
  // terrible (20)
  { text: 'Очень устал', mood: 'terrible' },
  { text: 'Ужасно устала', mood: 'terrible' },
  { text: 'Мне грустно', mood: 'terrible' },
  { text: 'Печально всё это', mood: 'terrible' },
  { text: 'Тоска зелёная', mood: 'terrible' },
  { text: 'Боюсь не справиться', mood: 'terrible' },
  { text: 'Тревога не отпускает', mood: 'terrible' },
  { text: 'Злюсь на всё', mood: 'terrible' },
  { text: 'Бесит эта ситуация', mood: 'terrible' },
  { text: 'Ненавижу понедельники', mood: 'terrible' },
  { text: 'Разочарован в людях', mood: 'terrible' },
  { text: 'Плакала весь день', mood: 'terrible' },
  { text: 'Обидно до слёз', mood: 'terrible' },
  { text: 'Боль в душе', mood: 'terrible' },
  { text: 'Страдание и боль', mood: 'terrible' },
  { text: 'Тяжко сегодня', mood: 'terrible' },
  { text: 'Страх и тревога', mood: 'terrible' },
  { text: 'Обида не проходит', mood: 'terrible' },
  { text: 'Больно и грустно', mood: 'terrible' },
  { text: 'Разочарование полное', mood: 'terrible' },
  // normal (20)
  { text: 'Норм', mood: 'normal' },
  { text: 'Так себе', mood: 'normal' },
  { text: 'Хз', mood: 'normal' },
  { text: 'Пусто', mood: 'normal' },
  { text: 'Никак', mood: 'normal' },
  { text: 'Средне', mood: 'normal' },
  { text: 'Обычный спокойный день', mood: 'normal' },
  { text: 'Ничего особенного не случилось', mood: 'normal' },
  { text: 'День как день', mood: 'normal' },
  { text: 'Всё по плану', mood: 'normal' },
  { text: 'Спокойно и ровно', mood: 'normal' },
  { text: 'Работа и дом', mood: 'normal' },
  { text: 'Ничего нового не произошло', mood: 'normal' },
  { text: 'Всё идёт своим чередом', mood: 'normal' },
  { text: 'Самый обыкновенный вторник', mood: 'normal' },
  { text: 'Всё без изменений', mood: 'normal' },
  { text: 'Обычная скучная рутина', mood: 'normal' },
  { text: 'Тихий вечер дома', mood: 'normal' },
  { text: 'Сегодня никаких новостей', mood: 'normal' },
  { text: 'Спокойный день без происшествий', mood: 'normal' },
];
