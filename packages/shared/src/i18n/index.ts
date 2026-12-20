// Translation files live next to this file as {lang}/{namespace}.json.
// Each loader is a separate dynamic import, so the web apps download only the namespaces
// they need, for one language. The API loads everything once at startup.
import type { Lang } from '../constants';

export const NAMESPACES = ['common', 'auth', 'donor', 'app', 'admin', 'errors'] as const;
export type Namespace = (typeof NAMESPACES)[number];

export type TranslationTree = { [key: string]: string | TranslationTree };
type Loader = () => Promise<{ default: TranslationTree }>;

export const translationLoaders: Record<Lang, Record<Namespace, Loader>> = {
  mr: {
    common: () => import('./mr/common.json'),
    auth: () => import('./mr/auth.json'),
    donor: () => import('./mr/donor.json'),
    app: () => import('./mr/app.json'),
    admin: () => import('./mr/admin.json'),
    errors: () => import('./mr/errors.json'),
  },
  hi: {
    common: () => import('./hi/common.json'),
    auth: () => import('./hi/auth.json'),
    donor: () => import('./hi/donor.json'),
    app: () => import('./hi/app.json'),
    admin: () => import('./hi/admin.json'),
    errors: () => import('./hi/errors.json'),
  },
  en: {
    common: () => import('./en/common.json'),
    auth: () => import('./en/auth.json'),
    donor: () => import('./en/donor.json'),
    app: () => import('./en/app.json'),
    admin: () => import('./en/admin.json'),
    errors: () => import('./en/errors.json'),
  },
};

/** Loads every namespace in every language. Used by the API and by tests. */
export async function loadAllTranslations(): Promise<Record<Lang, Record<Namespace, TranslationTree>>> {
  const result = {} as Record<Lang, Record<Namespace, TranslationTree>>;
  for (const lang of Object.keys(translationLoaders) as Lang[]) {
    result[lang] = {} as Record<Namespace, TranslationTree>;
    for (const ns of Object.keys(translationLoaders[lang]) as Namespace[]) {
      result[lang][ns] = (await translationLoaders[lang][ns]()).default;
    }
  }
  return result;
}
