/**
 * Компактный стеммер русского языка для T0 (TFD-1.11, улучшение лексикона).
 *
 * НЕ полная лемматизация: pymorphy/OpenCorpora тянут словарь ~60 МБ, что
 * несовместимо с on-device/офлайн/бюджетом бандла (SPEC §6). Здесь —
 * снятие словоизменительных окончаний и частого словообразовательного «ость»
 * в две фазы, чтобы формы одного слова согласованно схлопывались к основе:
 *   «прекрасный/прекрасное/прекрасно» → «прекрасн»,
 *   «радость/радости»                → «рад».
 *
 * Детерминирован, без зависимостей и сети. Супплетивы («плохо/хуже»,
 * «хорошо/лучше») стеммер не схлопывает — для них `STEM_EXCEPTIONS`.
 */

const MIN_STEM = 3;

/** Словоизменительные окончания (сортируются по длине: длинные — первыми). */
const RAW_INFLECTION: readonly string[] = [
  'ыми',
  'ими',
  'его',
  'ого',
  'ому',
  'ему',
  'ами',
  'ями',
  'ов',
  'ев',
  'ий',
  'ый',
  'ой',
  'ая',
  'яя',
  'ое',
  'ее',
  'ые',
  'ие',
  'ую',
  'юю',
  'ых',
  'их',
  'ом',
  'ем',
  'ам',
  'ям',
  'ах',
  'ях',
  'ить',
  'ать',
  'ять',
  'еть',
  'уть',
  'ыть',
  'оть',
  'ают',
  'яют',
  'ует',
  'ила',
  'ило',
  'или',
  'ала',
  'ало',
  'али',
  'ела',
  'ело',
  'ели',
  'л',
  'ла',
  'ло',
  'ли',
  'а',
  'я',
  'ы',
  'и',
  'у',
  'ю',
  'о',
  'е',
  'ь',
];

/** Словообразовательные окончания (снимаются после словоизменительных). */
const RAW_DERIVATIONAL: readonly string[] = ['ость', 'ост', 'ейш', 'айш', 'вш'];

const byLengthDesc = (list: readonly string[]): readonly string[] =>
  [...new Set(list)].sort((left, right) => right.length - left.length);

const INFLECTION = byLengthDesc(RAW_INFLECTION);
const DERIVATIONAL = byLengthDesc(RAW_DERIVATIONAL);

/** Супплетивы и нерегулярные формы → общая основа. */
export const STEM_EXCEPTIONS: Readonly<Record<string, string>> = {
  хуже: 'плох',
  худший: 'плох',
  худшая: 'плох',
  худшие: 'плох',
  лучше: 'хорош',
  лучший: 'хорош',
  лучшая: 'хорош',
  лучшие: 'хорош',
  плохо: 'плох',
  плохой: 'плох',
  плохая: 'плох',
  плохие: 'плох',
  хорошо: 'хорош',
  хороший: 'хорош',
  хорошая: 'хорош',
  хорошие: 'хорош',
};

/** Снять одно окончание из списка, если основа останется не короче `MIN_STEM`. */
function stripOnce(word: string, endings: readonly string[]): string {
  const length = word.length;
  for (const ending of endings) {
    if (word.endsWith(ending) && length - ending.length >= MIN_STEM) {
      return word.slice(0, word.length - ending.length);
    }
  }
  return word;
}

/**
 * Основа русского слова: нижний регистр, ё→е, снятие словоизменительного
 * и (после него) словообразовательного окончания. Исключения — без стрижки.
 */
export function stemRu(word: string): string {
  const normalized = word.toLowerCase().replaceAll('ё', 'е');
  const exception = STEM_EXCEPTIONS[normalized];
  if (exception !== undefined) return exception;
  if (normalized.length <= MIN_STEM) return normalized;

  let stem = normalized;
  if ((stem.endsWith('ся') || stem.endsWith('сь')) && stem.length - 2 >= MIN_STEM) {
    stem = stem.slice(0, -2);
  }
  stem = stripOnce(stem, INFLECTION);
  stem = stripOnce(stem, DERIVATIONAL);
  return stem;
}
