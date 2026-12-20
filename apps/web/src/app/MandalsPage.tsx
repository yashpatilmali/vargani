// /app: the member's mandals. A person can belong to several mandals with different roles.
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { nameFor } from '@vargani/shared';
import { useAuth } from './auth';

export function MandalsPage() {
  const { t, i18n } = useTranslation(['app', 'common']);
  const { me } = useAuth();
  if (!me) return null;
  const name = me.user.name;

  return (
    <div>
      <h1 className="text-2xl font-bold">{name ? t('greeting', { name }) : t('greetingNoName')}</h1>
      <h2 className="mt-6 text-lg font-semibold text-stone-700">{t('myMandals')}</h2>

      {me.memberships.length === 0 ? (
        <p className="card mt-3 text-lg">{t('noMandals')}</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {me.memberships.map((m) => (
            <li key={m.membershipId}>
              <Link
                to={`/app/m/${m.mandalId}`}
                className="card block transition hover:ring-brand-500 focus-visible:outline-3 focus-visible:outline-brand-500"
              >
                <span className="block text-xl font-bold">{nameFor(m.mandal.name, i18n.language)}</span>
                <span className="mt-2 flex flex-wrap gap-2 text-sm">
                  <span className="rounded-full bg-brand-100 px-3 py-1 font-semibold text-brand-700">
                    {t(`common:roles.${m.role}`)}
                  </span>
                  <span className="rounded-full bg-stone-100 px-3 py-1 text-stone-700">
                    {t(`common:mandalStatus.${m.mandal.status}`)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
