import { getLocale, type Locale } from '@/i18n/locale';
import { MESSAGES, type MessageKey } from '@/i18n/messages';

export {
  DEFAULT_LOCALE,
  applyLocale,
  getLocale,
  isLocale,
  loadLocale,
  saveLocale,
  setLocale,
  subscribeLocale,
  type Locale,
} from '@/i18n/locale';
export { useLocale } from '@/i18n/useLocale';
export type { MessageKey } from '@/i18n/messages';

export type MessageParams = Readonly<Record<string, string | number>>;

/**
 * Возвращает локализованную строку по ключу.
 *
 * Локаль читается в момент вызова (`getLocale()`), поэтому при смене языка
 * достаточно перерисовать дерево (`useLocale()` в App) — все `t()` ниже
 * подхватят новое значение. `{name}` в шаблоне подставляется из `params`.
 */
export function t(key: MessageKey, params?: MessageParams): string {
  const template = MESSAGES[getLocale()][key];
  if (params === undefined) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

export interface PluralForms {
  readonly one: string;
  readonly few?: string;
  readonly many?: string;
  readonly other: string;
}

const PLURAL_RULES: Record<Locale, Intl.PluralRules> = {
  ru: new Intl.PluralRules('ru'),
  en: new Intl.PluralRules('en'),
};

/**
 * Подбирает форму по правилам множественного числа локали и подставляет `{n}`.
 * Русский: one/few/many; английский: one/other.
 */
export function plural(count: number, forms: PluralForms, locale: Locale = getLocale()): string {
  const category = PLURAL_RULES[locale].select(count);
  const template =
    category === 'one'
      ? forms.one
      : category === 'few' && forms.few !== undefined
        ? forms.few
        : category === 'many' && forms.many !== undefined
          ? forms.many
          : forms.other;
  return template.replace('{n}', String(count));
}
