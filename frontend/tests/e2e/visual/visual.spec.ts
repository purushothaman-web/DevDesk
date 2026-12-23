import { test, expect } from '../../fixtures/devdesk';

test.describe('Visual Regression Candidate Baselines', () => {
  test('Login page visual baseline (desktop 1280x800)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();
    await expect(page).toHaveScreenshot('login-desktop.png', {
      animations: 'disabled',
      fullPage: true,
    });
  });

  test('Register page visual baseline (desktop 1280x800)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: /create account/i })).toBeVisible();
    await expect(page).toHaveScreenshot('register-desktop.png', {
      animations: 'disabled',
      fullPage: true,
    });
  });
});
