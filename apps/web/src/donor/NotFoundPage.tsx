import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { DonorLayout } from './DonorLayout';

export default function NotFoundPage() {
  const { t } = useTranslation(['errors', 'common', 'donor']);
  return (
    <DonorLayout>
      <div className="card">
        <p className="text-lg">{t('errors:NOT_FOUND')}</p>
        <Link to="/" className="btn btn-secondary mt-4">
          {t('common:actions.back')}
        </Link>
      </div>
    </DonorLayout>
  );
}
