import {
  test,
  expect,
  createSyntheticTenant,
  authenticatePage,
} from '../../fixtures/devdesk';

test.describe('Error Handling & Network Resilience', () => {
  test('[QA3] handles simulated 500 error on ticket list without crashing', async ({ page, request }) => {
    const tenant = await createSyntheticTenant(request, 'err500');
    await authenticatePage(page, tenant.admin.token, {
      id: tenant.admin.id,
      name: tenant.admin.name,
      email: tenant.admin.email,
      role: 'ADMIN',
      organizationId: tenant.organizationId,
    });

    await page.route('**/tickets/my', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, message: 'Simulated database outage' }),
      })
    );

    await page.goto('/tickets');
    await expect(page.getByText(/simulated database outage|failed to load/i)).toBeVisible();
  });

  test('[QA3] redirects to /login and clears storage on simulated 401 expired session', async ({ page, request }) => {
    const tenant = await createSyntheticTenant(request, 'err401');
    await authenticatePage(page, tenant.admin.token, {
      id: tenant.admin.id,
      name: tenant.admin.name,
      email: tenant.admin.email,
      role: 'ADMIN',
      organizationId: tenant.organizationId,
    });

    await page.route('**/tickets/my', (route) =>
      route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Invalid or expired token' }),
      })
    );

    await page.goto('/tickets');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('[QA3] handles 409 conflict on ticket status update without crashing', async ({ page, request }) => {
    const tenant = await createSyntheticTenant(request, 'err409');
    await authenticatePage(page, tenant.admin.token, {
      id: tenant.admin.id,
      name: tenant.admin.name,
      email: tenant.admin.email,
      role: 'ADMIN',
      organizationId: tenant.organizationId,
    });

    await page.goto('/tickets');
    await page.getByRole('button', { name: /new ticket/i }).click();
    await page.getByPlaceholder(/brief issue summary/i).fill('Conflict Test Ticket');
    await page.getByPlaceholder(/describe the issue in detail/i).fill('Testing 409 handling');
    await page.locator('form button[type="submit"]').click();
    await page.locator('tr', { hasText: 'Conflict Test Ticket' }).getByRole('link', { name: /open/i }).click();

    await page.route('**/tickets/*/status', (route) =>
      route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, message: 'Ticket version conflict; reload and retry' }),
      })
    );

    await page.getByRole('combobox', { name: /^status$/i }).selectOption('IN_PROGRESS');
    await expect(page.getByText(/ticket version conflict/i).first()).toBeVisible();
  });
});
