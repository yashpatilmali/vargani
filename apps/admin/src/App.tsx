// Super Admin portal shell. Phase 1: staff login with TOTP and an empty dashboard.
// Applications, mandals, plans and the rest arrive in Phase 2.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LANGS, type StaffAuthResponse, type StaffProfile } from '@vargani/shared';
import { api } from './api';
import { setLanguage } from './i18n';
import { LoginFlow } from './LoginFlow';

function LanguageSwitcher() {
  const { t, i18n } = useTranslation('common');
  return (
    <div role="group" aria-label={t('language.label')} className="flex gap-1">
      {LANGS.map((lang) => (
        <button
          key={lang}
          type="button"
          lang={lang}
          aria-pressed={i18n.language === lang}
          onClick={() => void setLanguage(lang)}
          className={`min-h-10 rounded-full px-3 text-sm font-semibold ${
            i18n.language === lang ? 'bg-stone-900 text-white' : 'bg-white text-stone-700 ring-1 ring-stone-200'
          }`}
        >
          {t(`language.${lang}`)}
        </button>
      ))}
    </div>
  );
}

export function App() {
  const { t } = useTranslation(['admin', 'common']);
  const [staff, setStaff] = useState<StaffProfile | null | undefined>(undefined);

  // A staff member who logged in recently stays logged in (refresh cookie, 12 hours).
  useEffect(() => {
    api
      .refresh<StaffAuthResponse>()
      .then((session) => setStaff(session?.staff ?? null))
      .catch(() => setStaff(null));
  }, []);

  async function logout() {
    await api.request('/api/v1/admin/auth/logout', { method: 'POST', auth: false }).catch(() => undefined);
    api.setAccessToken(null);
    setStaff(null);
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex flex-wrap items-center justify-between gap-2 bg-white px-6 py-3 shadow-sm">
        <span className="text-lg font-bold">
          {t('common:appName')} · {t('title')}
        </span>
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          {staff && (
            <button type="button" className="btn btn-ghost" onClick={() => void logout()}>
              {t('common:actions.logout')}
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-8">
        {staff === undefined ? null : staff ? (
          <section className="card">
            <h1 className="text-2xl font-bold">{t('welcome', { name: staff.name })}</h1>
            <p className="mt-2 text-stone-600">
              {staff.email} · {t(`roles.${staff.role}`)}
            </p>
            <p className="mt-6 rounded-xl bg-stone-100 p-4">{t('phaseNote')}</p>
          </section>
        ) : (
          <LoginFlow onLoggedIn={setStaff} />
        )}
      </main>
    </div>
  );
}
