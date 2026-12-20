// /m/:slug, the page a donation QR opens. Phase 1 shows the mandal and a "coming soon" note;
// the donation form, checkout and progress bar arrive in Phase 3.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { nameFor, type PublicMandalResponse } from '@vargani/shared';
import { setLanguage } from '../lib/i18n';
import { browserLang, readSavedLang } from '../lib/lang';
import { DonorLayout } from './DonorLayout';

type State =
  | { status: 'loading' }
  | { status: 'ready'; mandal: PublicMandalResponse }
  | { status: 'error'; code: string };

const API_BASE = import.meta.env.VITE_API_URL ?? '';

export default function MandalPage() {
  const { slug = '' } = useParams();
  const { t, i18n } = useTranslation(['donor', 'common', 'errors']);
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(`${API_BASE}/api/v1/public/mandals/${encodeURIComponent(slug)}`);
        const body = await response.json().catch(() => null);
        if (cancelled) return;
        if (!response.ok) {
          setState({ status: 'error', code: body?.error?.code ?? 'INTERNAL' });
          return;
        }
        const mandal = body as PublicMandalResponse;
        // No saved choice and the browser is not in mr/hi/en: use the mandal's default language.
        if (!readSavedLang() && !browserLang()) await setLanguage(mandal.defaultLang, false);
        setState({ status: 'ready', mandal });
      } catch {
        if (!cancelled) setState({ status: 'error', code: 'NETWORK' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, attempt]);

  return (
    <DonorLayout>
      {state.status === 'loading' && (
        <div className="card animate-pulse" aria-busy="true">
          <div className="h-8 w-3/4 rounded bg-stone-200" />
          <div className="mt-4 h-5 w-1/2 rounded bg-stone-200" />
        </div>
      )}

      {state.status === 'error' && (
        <div className="card" role="alert">
          <p className="text-lg">{state.code === 'NOT_FOUND' ? t('donor:mandal.notFound') : t(`errors:${state.code}`)}</p>
          {state.code !== 'NOT_FOUND' && (
            <button type="button" className="btn btn-secondary mt-4" onClick={() => setAttempt((n) => n + 1)}>
              {t('common:actions.retry')}
            </button>
          )}
        </div>
      )}

      {state.status === 'ready' && (
        <article className="card">
          <p className="text-sm font-semibold tracking-wide text-brand-600 uppercase">
            {t(`common:mandalTypes.${state.mandal.type}`)}
          </p>
          <h1 className="mt-1 text-3xl leading-tight font-bold">{nameFor(state.mandal.name, i18n.language)}</h1>
          {!state.mandal.collecting && (
            <p className="mt-6 rounded-2xl bg-brand-50 p-4 text-lg">{t('donor:mandal.collectionSoon')}</p>
          )}
        </article>
      )}
    </DonorLayout>
  );
}
