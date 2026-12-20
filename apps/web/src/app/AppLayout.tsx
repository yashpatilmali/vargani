import { useTranslation } from 'react-i18next';
import { Link, Outlet } from 'react-router';
import type { Lang } from '@vargani/shared';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { Button } from '../components/ui/button';
import { api } from '../lib/api';
import { useAuth } from './auth';

export function AppLayout() {
  const { t } = useTranslation('common');
  const { logout, setMe } = useAuth();

  // Remember the language on the member's profile too, so it follows them to other devices.
  async function saveLanguage(lang: Lang) {
    const me = await api.request<Parameters<typeof setMe>[0]>('/api/v1/me', { method: 'PATCH', body: { preferredLang: lang } }).catch(() => null);
    if (me) setMe(me);
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-3 shadow-sm">
        <Link to="/app" className="text-xl font-bold text-brand-700">
          {t('appName')}
        </Link>
        <div className="flex items-center gap-2">
          <LanguageSwitcher onChange={saveLanguage} />
          <Button variant="ghost" size="sm" onClick={() => void logout()}>
            {t('actions.logout')}
          </Button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
