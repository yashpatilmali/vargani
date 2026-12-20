import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { DonorLayout } from './DonorLayout';

export default function HomePage() {
  const { t } = useTranslation('donor');
  return (
    <DonorLayout>
      <h1 className="text-3xl leading-tight font-bold">{t('home.title')}</h1>
      <p className="mt-3 text-lg text-stone-700">{t('home.subtitle')}</p>
      <div className="mt-8 flex flex-col gap-3">
        <Link to="/app" className="btn btn-primary">
          {t('home.memberLogin')}
        </Link>
        <Link to="/fonts" className="btn btn-secondary">
          {t('home.fontCheck')}
        </Link>
      </div>
    </DonorLayout>
  );
}
