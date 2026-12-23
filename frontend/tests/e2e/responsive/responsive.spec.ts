import { test, expect, createSyntheticTenant, authenticatePage } from '../../fixtures/devdesk';

const VIEWPORTS = [
  { name: '320x568', width: 320, height: 568 },
  { name: '360x800', width: 360, height: 800 },
  { name: '390x844', width: 390, height: 844 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '1280x800', width: 1280, height: 800 },
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1920x1080', width: 1920, height: 1080 },
];

test.describe('Responsive Layout Matrix', () => {
  for (const vp of VIEWPORTS) {
    test(`Public routes have no horizontal overflow at ${vp.name}`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of ['/', '/login', '/register']) {
        await page.goto(route);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth
        );
        expect(overflow, `Horizontal overflow detected on ${route} at ${vp.name}`).toBe(false);
      }
    });
  }

  for (const vp of [VIEWPORTS[1], VIEWPORTS[3], VIEWPORTS[6]]) {
    test(`Authenticated /tickets and /dashboard fit without horizontal overflow at ${vp.name}`, async ({
      page,
      request,
    }) => {
      const tenant = await createSyntheticTenant(request, 'resp');
      await authenticatePage(page, tenant.admin.token, {
        id: tenant.admin.id,
        name: tenant.admin.name,
        email: tenant.admin.email,
        role: 'ADMIN',
        organizationId: tenant.organizationId,
      });

      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of ['/tickets', '/dashboard']) {
        await page.goto(route);
        await expect(page.getByRole('heading').first()).toBeVisible();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth
        );
        expect(overflow, `Horizontal overflow detected on ${route} at ${vp.name}`).toBe(false);
      }
    });
  }
});
