// /r/:publicId, the public receipt (pavti) page. Built in Phase 3.
import { useTranslation } from 'react-i18next';
import { DonorLayout } from './DonorLayout';

export default function ReceiptPage() {
  const { t } = useTranslation('donor');
  return (
    <DonorLayout>
      <p className="card text-lg">{t('receipt.soon')}</p>
    </DonorLayout>
  );
}
