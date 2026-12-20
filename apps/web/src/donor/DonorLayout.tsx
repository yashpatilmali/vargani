import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { LanguageSwitcher } from '../components/LanguageSwitcher';

/** Header with the app name and language switcher, used by every donor-facing page. */
export function DonorLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation('common');
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-2 bg-white px-4 py-3 shadow-sm">
        <Link to="/" className="text-xl font-bold text-brand-700">
          {t('appName')}
        </Link>
        <LanguageSwitcher />
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
