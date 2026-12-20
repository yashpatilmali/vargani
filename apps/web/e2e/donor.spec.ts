import { expect, test } from '@playwright/test';

const SLUG = '/m/demo-ganesh-mitra-mandal';

test.describe('donor pages', () => {
  test('show the mandal without downloading dashboard code', async ({ page }) => {
    const scripts: string[] = [];
    page.on('request', (request) => {
      if (request.resourceType() === 'script') scripts.push(new URL(request.url()).pathname);
    });
    await page.goto(SLUG);
    await expect(page.getByRole('heading', { name: 'Demo Ganesh Mitra Mandal' })).toBeVisible();
    await expect(page.getByText('Online vargani for this mandal opens soon.')).toBeVisible();
    expect(scripts.length).toBeGreaterThan(0);
    expect(scripts.filter((path) => path.includes('AppRoot'))).toEqual([]);
  });

  test('use the browser language when it is Marathi, and remember a switch', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'mr-IN', serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto(SLUG);
    await expect(page.getByRole('heading', { name: 'डेमो गणेश मित्र मंडळ' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'mr');

    await page.getByRole('button', { name: 'हिंदी' }).click();
    await expect(page.getByText('इस मंडल का ऑनलाइन योगदान जल्द शुरू होगा।')).toBeVisible();
    await page.reload();
    await expect(page.getByText('इस मंडल का ऑनलाइन योगदान जल्द शुरू होगा।')).toBeVisible();
    await context.close();
  });

  test("fall back to the mandal's default language for other browser languages", async ({ browser }) => {
    const context = await browser.newContext({ locale: 'ta-IN', serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto(SLUG);
    await expect(page.getByRole('heading', { name: 'डेमो गणेश मित्र मंडळ' })).toBeVisible();
    await context.close();
  });

  test('say so when a mandal does not exist', async ({ page }) => {
    await page.goto('/m/no-such-mandal');
    await expect(page.getByText('We could not find this mandal.')).toBeVisible();
  });
});

test.describe('Devanagari rendering', () => {
  test('conjuncts are shaped by Noto Sans Devanagari', async ({ page }, testInfo) => {
    await page.goto('/fonts');
    await expect(page.getByTestId('conjuncts')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.fonts.check('48px "Noto Sans Devanagari Variable"', 'श्री'))).toBe(true);

    // A correctly shaped conjunct is narrower than the same letters forced apart with a
    // zero-width non-joiner after the virama (which shows a visible halant instead).
    const results = await page.evaluate(() => {
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.font = '48px "Noto Sans Devanagari Variable"';
      return ['श्री', 'क्ष', 'ज्ञ', 'द्ध'].map((joined) => {
        const apart = joined.replace('्', '्‌');
        return { joined, shaped: ctx.measureText(joined).width < ctx.measureText(apart).width };
      });
    });
    expect(results.filter((r) => !r.shaped)).toEqual([]);

    await testInfo.attach('font-check', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  });
});
