// /app/m/:mandalId: a mandal's home. The live dashboard replaces the placeholder in Phase 5.
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { ApiError, nameFor, type MandalHomeResponse } from '@vargani/shared';
import { PageLoading } from '../components/PageLoading';
import { api } from '../lib/api';

export function MandalHomePage() {
  const { mandalId = '' } = useParams();
  const { t, i18n } = useTranslation(['app', 'common', 'errors']);
  const query = useQuery({
    queryKey: ['mandal', mandalId],
    queryFn: () => api.request<MandalHomeResponse>(`/api/v1/mandals/${mandalId}`),
  });

  if (query.isPending) return <PageLoading />;
  if (query.isError) {
    const code = query.error instanceof ApiError ? query.error.code : 'INTERNAL';
    return (
      <div className="card" role="alert">
        <p className="text-lg">{t(`errors:${code}`)}</p>
        <Link to="/app" className="btn btn-secondary mt-4">
          {t('backToMandals')}
        </Link>
      </div>
    );
  }

  const { mandal, role, readOnly } = query.data;
  return (
    <div>
      <Link to="/app" className="text-base font-semibold text-brand-700">
        ← {t('backToMandals')}
      </Link>
      <article className="card mt-3">
        <p className="text-sm font-semibold tracking-wide text-brand-600 uppercase">
          {t(`common:mandalTypes.${mandal.type}`)}
        </p>
        <h1 className="mt-1 text-3xl leading-tight font-bold">{nameFor(mandal.name, i18n.language)}</h1>
        <p className="mt-3 text-lg">
          {t('role')}: <strong>{t(`common:roles.${role}`)}</strong>
        </p>
        {readOnly && <p className="mt-4 rounded-2xl bg-amber-50 p-3 text-amber-900">{t('readOnly')}</p>}
        <p className="mt-6 rounded-2xl bg-brand-50 p-4 text-lg">{t('dashboardSoon')}</p>
      </article>
    </div>
  );
}
