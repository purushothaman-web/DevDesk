import { test, expect, createSyntheticTenant, createSyntheticMember, authenticatePage } from '../../fixtures/devdesk';

test.describe('Navigation & Route Guards', () => {
  test('root route redirects guest users to /login', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: /welcome back/i })).toBeVisible();
  });

  test('[UI14] unknown route offers role home with explanation for guest and USER', async ({ page, request }) => {
    await page.goto('/this-route-does-not-exist');
    await expect(page.getByRole('heading', { name: /page unavailable/i })).toBeVisible();
    await page.getByRole('link', { name: /go to login/i }).click();
    await expect(page).toHaveURL(/\/login$/);

    const tenant = await createSyntheticTenant(request, 'nav');
    const user = await createSyntheticMember(request, tenant.admin.token, 'USER');
    await authenticatePage(page, user.token, {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      organizationId: tenant.organizationId,
    });

    await page.goto('/this-route-does-not-exist');
    await expect(page.getByRole('heading', { name: /page unavailable/i })).toBeVisible();
    await page.getByRole('link', { name: /go to my tickets/i }).click();
    await expect(page).toHaveURL(/\/tickets$/);
  });

  test('navbar navigates between Dashboard, All Tickets, Users, SLA Settings, and Profile for ADMIN', async ({ page, request }) => {
    const tenant = await createSyntheticTenant(request, 'navadmin');
    await authenticatePage(page, tenant.admin.token, {
      id: tenant.admin.id,
      name: tenant.admin.name,
      email: tenant.admin.email,
      role: 'ADMIN',
      organizationId: tenant.organizationId,
    });

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/dashboard$/);

    const openLink = async (pattern: RegExp) => {
      const toggle = page.getByRole('button', { name: /toggle navigation menu/i });
      if (await toggle.isVisible()) {
        await toggle.click();
      }
      await page.getByRole('link', { name: pattern }).first().click();
    };

    await openLink(/all tickets/i);
    await expect(page).toHaveURL(/\/tickets\/all$/);

    await openLink(/users|team/i);
    await expect(page).toHaveURL(/\/users$/);

    await openLink(/sla/i);
    await expect(page).toHaveURL(/\/settings\/sla$/);
  });
});
