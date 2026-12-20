// Staff login in steps: password, then either authenticator enrollment (first time) or a code,
// then (after enrollment only) the one-time display of backup codes.
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ApiError,
  type StaffAuthResponse,
  type StaffLoginStep,
  type StaffProfile,
  type TotpSetupResponse,
} from '@vargani/shared';
import { api } from './api';

type Step =
  | { name: 'password' }
  | { name: 'enroll'; mfaToken: string; setup: TotpSetupResponse }
  | { name: 'verify'; mfaToken: string }
  | { name: 'backup'; codes: string[]; staff: StaffProfile };

export function LoginFlow({ onLoggedIn }: { onLoggedIn: (staff: StaffProfile) => void }) {
  const { t } = useTranslation(['admin', 'errors']);
  const [step, setStep] = useState<Step>({ name: 'password' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      const errorCode = err instanceof ApiError ? err.code : 'INTERNAL';
      setError(errorCode);
      if (errorCode === 'MFA_EXPIRED') {
        setStep({ name: 'password' });
        setCode('');
      }
    } finally {
      setBusy(false);
    }
  }

  const onPassword = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const result = await api.request<StaffLoginStep>('/api/v1/admin/auth/login', {
        method: 'POST',
        body: { email, password },
        auth: false,
      });
      setPassword('');
      if (result.step === 'verify') {
        setStep({ name: 'verify', mfaToken: result.mfaToken });
        return;
      }
      const setup = await api.request<TotpSetupResponse>('/api/v1/admin/auth/2fa/setup', {
        method: 'POST',
        body: { mfaToken: result.mfaToken },
        auth: false,
      });
      setStep({ name: 'enroll', mfaToken: result.mfaToken, setup });
    });
  };

  const onCode = (event: FormEvent) => {
    event.preventDefault();
    if (step.name !== 'enroll' && step.name !== 'verify') return;
    void run(async () => {
      const path = step.name === 'enroll' ? '/api/v1/admin/auth/2fa/enable' : '/api/v1/admin/auth/2fa';
      const session = await api.request<StaffAuthResponse>(path, {
        method: 'POST',
        body: { mfaToken: step.mfaToken, code: code.trim() },
        auth: false,
      });
      api.setAccessToken(session.accessToken);
      setCode('');
      if (session.backupCodes?.length) setStep({ name: 'backup', codes: session.backupCodes, staff: session.staff });
      else onLoggedIn(session.staff);
    });
  };

  return (
    <section className="card mx-auto max-w-md">
      {error && (
        <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 font-medium text-red-800">
          {t(`errors:${error}`)}
        </p>
      )}

      {step.name === 'password' && (
        <form onSubmit={onPassword} className="flex flex-col gap-4">
          <h1 className="text-2xl font-bold">{t('loginTitle')}</h1>
          <label className="flex flex-col gap-1 font-semibold">
            {t('email')}
            <input className="field" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            {t('password')}
            <input
              className="field"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {t('login')}
          </button>
        </form>
      )}

      {(step.name === 'enroll' || step.name === 'verify') && (
        <form onSubmit={onCode} className="flex flex-col gap-4">
          <h1 className="text-2xl font-bold">{step.name === 'enroll' ? t('enrollTitle') : t('verifyTitle')}</h1>
          <p className="text-stone-600">{step.name === 'enroll' ? t('enrollHelp') : t('verifyHelp')}</p>
          {step.name === 'enroll' && (
            <div className="flex flex-col items-center gap-2">
              <img src={step.setup.qrDataUrl} alt="" width={240} height={240} className="rounded-lg ring-1 ring-stone-200" />
              <p className="text-sm text-stone-600">{t('secretLabel')}</p>
              <code data-testid="totp-secret" className="rounded-lg bg-stone-100 px-3 py-2 font-mono text-sm break-all">
                {step.setup.secret}
              </code>
            </div>
          )}
          <label className="flex flex-col gap-1 font-semibold">
            {t('codeLabel')}
            <input
              className="field text-center font-mono text-xl tracking-widest"
              inputMode={step.name === 'enroll' ? 'numeric' : 'text'}
              autoComplete="one-time-code"
              maxLength={9}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoFocus
              required
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {t('confirm')}
          </button>
        </form>
      )}

      {step.name === 'backup' && (
        <div className="flex flex-col gap-4">
          <h1 className="text-2xl font-bold">{t('backupTitle')}</h1>
          <p className="text-stone-600">{t('backupHelp')}</p>
          <ul data-testid="backup-codes" className="grid grid-cols-2 gap-2 font-mono text-lg">
            {step.codes.map((backup) => (
              <li key={backup} className="rounded-lg bg-stone-100 px-3 py-2 text-center">
                {backup}
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-primary" onClick={() => onLoggedIn(step.staff)}>
            {t('backupDone')}
          </button>
        </div>
      )}
    </section>
  );
}
