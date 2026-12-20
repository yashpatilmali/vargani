// i18next setup. Translations come from @vargani/shared and are loaded per namespace and per
// language, only when a screen asks for them, so the donor page stays small.
import i18n, { type BackendModule } from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { Lang } from '@vargani/shared';
import { translationLoaders, type Namespace } from '@vargani/shared/i18n';
import { browserLang, LANG_STORAGE_KEY, pickLanguage, readSavedLang } from './lang';

const lazyTranslations: BackendModule = {
  type: 'backend',
  init: () => undefined,
  read(language, namespace, callback) {
    const loader = translationLoaders[language as Lang]?.[namespace as Namespace];
    if (!loader) return callback(new Error(`No translations for ${language}/${namespace}`), null);
    loader().then(
      (module) => callback(null, module.default),
      (error: Error) => callback(error, null),
    );
  },
};

/** Starts i18next with the saved, browser or default language. */
export async function initI18n(fallback: Lang = 'mr'): Promise<void> {
  const lang = pickLanguage({ saved: readSavedLang(), browser: browserLang(), fallback });
  await i18n
    .use(lazyTranslations)
    .use(initReactI18next)
    .init({
      lng: lang,
      fallbackLng: false,
      supportedLngs: ['mr', 'hi', 'en'],
      ns: ['common'],
      defaultNS: 'common',
      interpolation: { escapeValue: false }, // React already escapes
      returnNull: false,
    });
  document.documentElement.lang = lang;
}

/**
 * Switches the language. `remember` saves it in this browser (an explicit choice by the person);
 * automatic switches, such as applying a mandal's default language, do not.
 */
export async function setLanguage(lang: Lang, remember = true): Promise<void> {
  await i18n.changeLanguage(lang);
  document.documentElement.lang = lang;
  if (remember) {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Private mode or blocked storage: the choice lasts for this visit only.
    }
  }
}

export function currentLang(): Lang {
  return (i18n.language as Lang) ?? 'mr';
}

export { i18n };
