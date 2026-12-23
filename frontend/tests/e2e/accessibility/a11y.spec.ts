import AxeBuilder from '@axe-core/playwright';
import { test, expect, createSyntheticTenant, authenticatePage } from '../../fixtures/devdesk';

test.describe('Accessibility (WCAG 2.2 AA & Keyboard)', () => {
  test('Public routes pass automated axe scan with zero critical/serious violations', async ({ page }) => {
    for (const route of ['/', '/login', '/register', '/forgot-password']) {
      await page.goto(route);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
        .analyze();

      const severe = results.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious'
      );
      expect(
        severe,
        `Severe a11y violations on ${route}: ${JSON.stringify(severe.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })))}`
      ).toEqual([]);
    }
  });

  test('Authenticated routes pass automated axe scan with zero critical/serious violations', async ({
    page,
    request,
  }) => {
    const tenant = await createSyntheticTenant(request, 'a11y');
    await authenticatePage(page, tenant.admin.token, {
      id: tenant.admin.id,
      name: tenant.admin.name,
      email: tenant.admin.email,
      role: 'ADMIN',
      organizationId: tenant.organizationId,
    });

    for (const route of ['/tickets', '/tickets/all', '/profile', '/users', '/settings/sla']) {
      await page.goto(route);
      await expect(page.getByRole('heading').first()).toBeVisible();
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
        .analyze();

      const severe = results.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious'
      );
      expect(
        severe,
        `Severe a11y violations on ${route}: ${JSON.stringify(severe.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })))}`
      ).toEqual([]);
    }
  });

  test('Keyboard Tab navigation works across Login form', async ({ page }) => {
    await page.goto('/login');
    const email = page.locator('input[name="email"]');
    await email.focus();
    await expect(email).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('input[name="password"]')).toBeFocused();
  });
});
