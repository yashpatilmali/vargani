// i18next for the admin portal: same translation files as the web app, loaded per namespace.
// (The web app has the same setup in apps/web/src/lib/i18n.ts.)
import i18n, { type BackendModule } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { LANGS, type Lang } from '@vargani/shared';
import { translationLoaders, type Namespace } from '@vargani/shared/i18n';

const STORAGE_KEY = 'vg_admin_lang';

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

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && (LANGS as readonly string[]).includes(saved)) return saved as Lang;
  } catch {
    // storage blocked
  }
  return 'en';
}

export async function initI18n(): Promise<void> {
  const lang = initialLang();
  await i18n
    .use(lazyTranslations)
    .use(initReactI18next)
    .init({
      lng: lang,
      fallbackLng: false,
      supportedLngs: [...LANGS],
      ns: ['common', 'admin', 'errors'],
      defaultNS: 'admin',
      interpolation: { escapeValue: false },
    });
  document.documentElement.lang = lang;
}

export async function setLanguage(lang: Lang): Promise<void> {
  await i18n.changeLanguage(lang);
  document.documentElement.lang = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // storage blocked
  }
}

export { i18n };
