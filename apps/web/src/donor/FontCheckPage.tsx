// /fonts: a page to check by eye (and by Playwright screenshot) that Devanagari conjuncts
// render correctly with our font, and that Indian number formats look right.
import { useTranslation } from 'react-i18next';
import { amountInWords, formatDateTimeIN, formatINR, type Lang } from '@vargani/shared';
import { DonorLayout } from './DonorLayout';

// श्री, क्ष, ज्ञ, द्ध from the spec, plus त्र, श्र, ह्म, द्य and the Marathi eyelash ra (ऱ्य).
const CONJUNCTS = ['श्री', 'क्ष', 'ज्ञ', 'द्ध', 'त्र', 'श्र', 'ह्म', 'द्य', 'ऱ्य'];
const SAMPLES: Array<{ lang: Lang; text: string }> = [
  { lang: 'mr', text: 'श्री गणेशाय नमः। क्षमा, ज्ञान आणि शुद्ध भक्ती. दऱ्या-खोऱ्यांतून वर्गणी.' },
  { lang: 'hi', text: 'श्री गणेशाय नमः। क्षमा, ज्ञान और शुद्ध भक्ति। माता रानी की कृपा।' },
];
const AMOUNTS_PAISE = [50100, 210100, 12500100];

export default function FontCheckPage() {
  const { t } = useTranslation('donor');
  return (
    <DonorLayout>
      <h1 className="text-2xl font-bold">{t('fonts.title')}</h1>

      <section className="card mt-4">
        <h2 className="text-lg font-semibold">{t('fonts.conjuncts')}</h2>
        <p lang="mr" data-testid="conjuncts" className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-5xl leading-snug">
          {CONJUNCTS.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </p>
      </section>

      <section className="card mt-4">
        <h2 className="text-lg font-semibold">{t('fonts.sample')}</h2>
        {SAMPLES.map((sample) => (
          <p key={sample.lang} lang={sample.lang} className="mt-3 text-2xl leading-relaxed">
            {sample.text}
          </p>
        ))}
      </section>

      <section className="card mt-4">
        <h2 className="text-lg font-semibold">{t('fonts.amounts')}</h2>
        <ul className="mt-3 space-y-3">
          {AMOUNTS_PAISE.map((paise) => (
            <li key={paise}>
              <p className="text-2xl font-bold">{formatINR(paise)}</p>
              {(['mr', 'hi', 'en'] as const).map((lang) => (
                <p key={lang} lang={lang} className="text-lg">
                  {amountInWords(paise, lang)}
                </p>
              ))}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-stone-600">{formatDateTimeIN(new Date())} IST</p>
      </section>
    </DonorLayout>
  );
}
