import { test, expect, createSyntheticTenant, uniqueId } from '../../fixtures/devdesk';

test.describe('Authentication & Session Flows', () => {
  test('[UI3] registers a new organization and admin, persists session across reload', async ({ page, pageErrors }) => {
    const uid = uniqueId('reg');
    await page.goto('/register');

    await page.getByPlaceholder(/e\.g\. acme corp/i).fill(`Acme-${uid}`);
    await page.getByPlaceholder(/john doe/i).fill('Jane Doe');
    await page.getByPlaceholder(/you@example\.com/i).fill(`jane-${uid}@example.test`);
    await page.getByPlaceholder(/at least 6 characters/i).fill('Password123!');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/auth/register') && r.status() === 201),
      page.getByRole('button', { name: /create workspace/i }).click(),
    ]);

    await expect(page).toHaveURL(/\/dashboard$/);
    await page.reload();
    await expect(page).toHaveURL(/\/dashboard$/);
    expect(pageErrors).toEqual([]);
  });

  test('[UI3] rejects duplicate email registration with visible alert', async ({ page, request }) => {
    const tenant = await createSyntheticTenant(request, 'dup');
    await page.goto('/register');

    await page.getByPlaceholder(/e\.g\. acme corp/i).fill(`UniqueOrg-${uniqueId()}`);
    await page.getByPlaceholder(/john doe/i).fill('Duplicate User');
    await page.getByPlaceholder(/you@example\.com/i).fill(tenant.admin.email);
    await page.getByPlaceholder(/at least 6 characters/i).fill('Password123!');

    await page.getByRole('button', { name: /create workspace/i }).click();
    await expect(page.getByText(/email already in use/i)).toBeVisible();
    await expect(page).toHaveURL(/\/register$/);
  });

  test('[UI2] shows error on invalid login credentials and succeeds on valid credentials', async ({ page, request }) => {
    const tenant = await createSyntheticTenant(request, 'login');
    await page.goto('/login');

    await page.getByPlaceholder(/you@example\.com/i).fill(tenant.admin.email);
    await page.getByPlaceholder(/\*\*\*\*\*\*\*\*/).fill('WrongPassword!');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page.getByText(/invalid credentials/i)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);

    await page.getByPlaceholder(/\*\*\*\*\*\*\*\*/).fill(tenant.admin.password);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/auth/login') && r.status() === 200),
      page.getByRole('button', { name: /sign in/i }).click(),
    ]);

    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test('[UI4] forgot password displays neutral confirmation after submit', async ({ page }) => {
    await page.goto('/forgot-password');
    await page.getByPlaceholder(/name@company\.com/i).fill('unknown-user@example.test');
    await page.getByRole('button', { name: /send reset link/i }).click();

    await expect(page.getByText(/check your inbox/i)).toBeVisible();
    await expect(page.getByText(/unknown-user@example\.test/i)).toBeVisible();
  });

  test('[UI5] reset password shows invalid link state when token is missing', async ({ page }) => {
    await page.goto('/reset-password');
    await expect(page.getByRole('heading', { name: /invalid link/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /return to login/i })).toBeVisible();
  });

  test('logout clears storage and blocks protected routes on back navigation', async ({ page, request }) => {
    const tenant = await createSyntheticTenant(request, 'logout');
    await page.goto('/login');
    await page.getByPlaceholder(/you@example\.com/i).fill(tenant.admin.email);
    await page.getByPlaceholder(/\*\*\*\*\*\*\*\*/).fill(tenant.admin.password);
    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    const logoutBtn = page.getByRole('button', { name: /logout|sign out/i });
    const menuToggle = page.getByRole('button', { name: /toggle navigation menu/i });
    if (await menuToggle.isVisible()) {
      await menuToggle.click();
    } else if (!(await logoutBtn.isVisible())) {
      await menuToggle.waitFor({ state: 'visible' });
      await menuToggle.click();
    }
    await expect(logoutBtn).toBeVisible();
    await logoutBtn.click();
    await expect(page).toHaveURL(/\/login$/);

    const token = await page.evaluate(() => window.localStorage.getItem('token'));
    expect(token).toBeNull();

    await page.goBack();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('[UI10] profile updates full name and persists after reload', async ({ page, request }) => {
    const tenant = await createSyntheticTenant(request, 'prof');
    await page.goto('/login');
    await page.getByPlaceholder(/you@example\.com/i).fill(tenant.admin.email);
    await page.getByPlaceholder(/\*\*\*\*\*\*\*\*/).fill(tenant.admin.password);
    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto('/profile');
    const emailInput = page.locator('input[type="email"]');
    await expect(emailInput).toBeDisabled();

    const updatedName = `Updated ${uniqueId('name')}`;
    await page.locator('input[name="name"]').fill(updatedName);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/auth/profile') && r.status() === 200),
      page.getByRole('button', { name: /save changes/i }).click(),
    ]);

    await page.reload();
    await expect(page.locator('input[name="name"]')).toHaveValue(updatedName);
  });
});
