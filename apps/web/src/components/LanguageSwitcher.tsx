// मराठी / हिंदी / English switcher, shown in every header. The choice is remembered in this browser.
// Deliberately plain (no UI library) because donor pages use it too.
import { useTranslation } from 'react-i18next';
import { LANGS, type Lang } from '@vargani/shared';
import { setLanguage } from '../lib/i18n';

export function LanguageSwitcher({ onChange }: { onChange?: (lang: Lang) => void }) {
  const { t, i18n } = useTranslation('common');
  return (
    <div role="group" aria-label={t('language.label')} className="flex shrink-0 gap-1">
      {LANGS.map((lang) => {
        const active = i18n.language === lang;
        return (
          <button
            key={lang}
            type="button"
            lang={lang}
            aria-pressed={active}
            onClick={async () => {
              await setLanguage(lang);
              onChange?.(lang);
            }}
            className={`min-h-11 rounded-full px-3 text-sm font-semibold transition ${
              active ? 'bg-brand-600 text-white' : 'bg-white text-brand-700 ring-1 ring-brand-100 hover:bg-brand-100'
            }`}
          >
            {t(`language.${lang}`)}
          </button>
        );
      })}
    </div>
  );
}
