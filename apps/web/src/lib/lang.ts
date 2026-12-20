// Picks the display language (spec "Languages"):
//   1. the choice saved in this browser,
//   2. otherwise the browser language, if it is Marathi, Hindi or English,
//   3. otherwise the fallback (on donor pages: the mandal's default language).
import { LANGS, type Lang } from '@vargani/shared';

export const LANG_STORAGE_KEY = 'vg_lang';

const isLang = (value: unknown): value is Lang => typeof value === 'string' && (LANGS as readonly string[]).includes(value);

export function readSavedLang(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): Lang | null {
  try {
    const value = storage?.getItem(LANG_STORAGE_KEY);
    return isLang(value) ? value : null;
  } catch {
    return null;
  }
}

/** First of the browser's languages that we support ("mr-IN" counts as "mr"). */
export function browserLang(languages: readonly string[] = globalThis.navigator?.languages ?? []): Lang | null {
  for (const tag of languages) {
    const base = tag.toLowerCase().split('-')[0];
    if (isLang(base)) return base;
  }
  return null;
}

export function pickLanguage(input: { saved: Lang | null; browser: Lang | null; fallback: Lang }): Lang {
  return input.saved ?? input.browser ?? input.fallback;
}
