import { expect, test } from '@playwright/test';
import { totpCode, totpStep } from '../../api/src/lib/totp';

const ADMIN = 'http://localhost:5274';

test('staff log in with a password, enroll an authenticator, and see backup codes once', async ({ page }) => {
  await page.goto(ADMIN);
  await page.getByLabel('Email').fill('superadmin@vargani.local');
  await page.getByLabel('Password').fill('wrong-password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Wrong email or password.');

  await page.getByLabel('Password').fill('Vargani@123');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Turn on two-step security' })).toBeVisible();

  // The test acts as the authenticator app, using the secret shown under the QR code.
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('6-digit code').fill(totpCode(secret, totpStep()));
  await page.getByRole('button', { name: 'Confirm' }).click();

  await expect(page.getByTestId('backup-codes').locator('li')).toHaveCount(8);
  await page.getByRole('button', { name: 'I have saved these codes' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Super Admin (demo)' })).toBeVisible();

  // Staff stay logged in across a reload (12-hour session).
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welcome, Super Admin (demo)' })).toBeVisible();
});
