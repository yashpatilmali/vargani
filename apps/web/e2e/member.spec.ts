import { expect, test } from '@playwright/test';

test('a member logs in with mobile number and OTP, sees both mandals, and stays logged in', async ({ page }) => {
  await page.goto('/app');
  await expect(page).toHaveURL(/\/app\/login$/);

  await page.getByLabel('Mobile number').fill('12345');
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter a valid 10-digit Indian mobile number.');

  // 9000000003 is a Collector in the Ganpati mandal and a Viewer in the Devi mandal.
  await page.getByLabel('Mobile number').fill('90000 00003');
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await expect(page.getByText('We sent an OTP to 9000000003.')).toBeVisible();
  await page.getByLabel('6-digit OTP').fill('123456');
  await page.getByRole('button', { name: 'Log in' }).click();

  // This member's saved language is Marathi, so the app switches to it after login.
  await expect(page).toHaveURL(/\/app$/);
  const ganesh = page.getByRole('link', { name: /डेमो गणेश मित्र मंडळ/ });
  await expect(ganesh).toContainText('कार्यकर्ता');
  await expect(page.getByRole('link', { name: /डेमो अंबे नवरात्र मंडळ/ })).toContainText('सदस्य');

  await ganesh.click();
  await expect(page.getByRole('heading', { name: 'डेमो गणेश मित्र मंडळ' })).toBeVisible();

  // The refresh cookie keeps the member logged in across a reload.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'डेमो गणेश मित्र मंडळ' })).toBeVisible();

  await page.getByRole('button', { name: 'बाहेर पडा' }).click();
  await expect(page).toHaveURL(/\/app\/login$/);
});
