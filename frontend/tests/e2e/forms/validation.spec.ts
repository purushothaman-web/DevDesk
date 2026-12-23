import {
  test,
  expect,
  createSyntheticTenant,
  authenticatePage,
  uniqueId,
} from '../../fixtures/devdesk';

test.describe('Form Validation & Edge Cases', () => {
  test('[QA1] handles Unicode, Tamil, Emoji, and long unbroken text in ticket creation', async ({
    page,
    request,
  }) => {
    const tenant = await createSyntheticTenant(request, 'unicode');
    await authenticatePage(page, tenant.admin.token, {
      id: tenant.admin.id,
      name: tenant.admin.name,
      email: tenant.admin.email,
      role: 'ADMIN',
      organizationId: tenant.organizationId,
    });

    await page.goto('/tickets');
    await page.getByRole('button', { name: /new ticket/i }).click();

    const unicodeTitle = `சிக்கல்-${uniqueId('u')} 🚀`;
    const unbrokenDesc = 'https://example.test/' + 'a'.repeat(120);
    await page.getByPlaceholder(/brief issue summary/i).fill(unicodeTitle);
    await page.getByPlaceholder(/describe the issue in detail/i).fill(unbrokenDesc);

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/tickets') && r.request().method() === 'POST' && r.status() === 201),
      page.locator('form button[type="submit"]').click(),
    ]);

    await expect(page.getByText(unicodeTitle)).toBeVisible();
  });

  test('[QA1] prevents empty ticket submission via HTML5 required validation', async ({
    page,
    request,
  }) => {
    const tenant = await createSyntheticTenant(request, 'empty');
    await authenticatePage(page, tenant.admin.token, {
      id: tenant.admin.id,
      name: tenant.admin.name,
      email: tenant.admin.email,
      role: 'ADMIN',
      organizationId: tenant.organizationId,
    });

    await page.goto('/tickets');
    await page.getByRole('button', { name: /new ticket/i }).click();

    let postCount = 0;
    page.on('request', (req) => {
      if (req.url().includes('/tickets') && req.method() === 'POST') postCount++;
    });

    await page.locator('form button[type="submit"]').click();
    expect(postCount).toBe(0);
  });

  test('[QA1] rejects SLA hours outside 1..720 boundary', async ({ page, request }) => {
    const tenant = await createSyntheticTenant(request, 'slaval');
    await authenticatePage(page, tenant.admin.token, {
      id: tenant.admin.id,
      name: tenant.admin.name,
      email: tenant.admin.email,
      role: 'ADMIN',
      organizationId: tenant.organizationId,
    });

    await page.goto('/settings/sla');
    await page.locator('input[name="slaHighHours"]').fill('0');

    let patchCount = 0;
    page.on('request', (req) => {
      if (req.url().includes('/organizations/sla') && req.method() === 'PATCH') patchCount++;
    });

    await page.getByRole('button', { name: /save settings/i }).click();
    expect(patchCount).toBe(0);
  });
});
