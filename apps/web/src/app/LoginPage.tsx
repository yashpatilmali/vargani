// Member login: mobile number, then the 6-digit OTP. Big inputs, one step at a time.
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate } from 'react-router';
import { ApiError, localMobile, mobileSchema } from '@vargani/shared';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { Button } from '../components/ui/button';
import { Card, CardTitle } from '../components/ui/card';
import { Input, Label } from '../components/ui/input';
import { api } from '../lib/api';
import { useAuth } from './auth';

export function LoginPage() {
  const { t } = useTranslation(['auth', 'errors', 'common']);
  const { status, login } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState<'mobile' | 'otp'>('mobile');
  const [mobileInput, setMobileInput] = useState('');
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  if (status === 'authenticated') return <Navigate to="/app" replace />;

  const errorCode = (err: unknown) => (err instanceof ApiError ? err.code : 'INTERNAL');

  async function requestOtp(target: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await api.request<{ resendAfterSec: number }>('/api/v1/auth/otp/request', {
        method: 'POST',
        body: { mobile: target },
        auth: false,
      });
      setMobile(target);
      setStep('otp');
      setResendIn(result.resendAfterSec);
    } catch (err) {
      setError(errorCode(err));
    } finally {
      setBusy(false);
    }
  }

  function onSubmitMobile(event: FormEvent) {
    event.preventDefault();
    const parsed = mobileSchema.safeParse(mobileInput);
    if (!parsed.success) return setError('INVALID_MOBILE');
    void requestOtp(parsed.data);
  }

  async function onSubmitOtp(event: FormEvent) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) return setError('INVALID_OTP');
    setBusy(true);
    setError(null);
    try {
      await login(mobile, code);
      navigate('/app', { replace: true });
    } catch (err) {
      setError(errorCode(err));
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-2 bg-white px-4 py-3 shadow-sm">
        <span className="text-xl font-bold text-brand-700">{t('common:appName')}</span>
        <LanguageSwitcher />
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-8">
        <Card>
          <CardTitle>{t('title')}</CardTitle>
          <p className="mt-2 text-stone-700">{t('subtitle')}</p>

          {error && (
            <p role="alert" className="mt-4 rounded-2xl bg-red-50 p-3 text-base font-medium text-red-800">
              {t(`errors:${error}`)}
            </p>
          )}

          {step === 'mobile' ? (
            <form className="mt-6" onSubmit={onSubmitMobile} noValidate>
              <Label htmlFor="mobile">{t('mobileLabel')}</Label>
              <Input
                id="mobile"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder={t('mobilePlaceholder')}
                maxLength={14}
                value={mobileInput}
                onChange={(e) => setMobileInput(e.target.value)}
                autoFocus
              />
              <Button type="submit" className="mt-4" disabled={busy}>
                {t('sendOtp')}
              </Button>
            </form>
          ) : (
            <form className="mt-6" onSubmit={onSubmitOtp} noValidate>
              <p className="mb-4 text-base text-stone-700">{t('otpSentTo', { mobile: localMobile(mobile) })}</p>
              <Label htmlFor="otp">{t('otpLabel')}</Label>
              <Input
                id="otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                className="text-center text-2xl tracking-[0.5em]"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                autoFocus
              />
              <Button type="submit" className="mt-4" disabled={busy}>
                {t('verify')}
              </Button>
              <div className="mt-4 flex flex-wrap justify-between gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setStep('mobile');
                    setCode('');
                    setError(null);
                  }}
                >
                  {t('changeNumber')}
                </Button>
                <Button type="button" variant="ghost" size="sm" disabled={busy || resendIn > 0} onClick={() => void requestOtp(mobile)}>
                  {resendIn > 0 ? t('resendIn', { seconds: resendIn }) : t('resend')}
                </Button>
              </div>
            </form>
          )}

          {import.meta.env.DEV && <p className="mt-6 text-sm text-stone-500">{t('devHint')}</p>}
        </Card>
      </main>
    </div>
  );
}
