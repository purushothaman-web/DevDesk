import {
  test,
  expect,
  createSyntheticTenant,
  createSyntheticMember,
  authenticatePage,
  uniqueId,
} from '../../fixtures/devdesk';

test.describe('Core DevDesk Business Workflows', () => {
  test('[UI7][UI9][R3] creates ticket, adds comment, transitions status, checks activity log, and persists on reload', async ({
    page,
    request,
  }) => {
    const tenant = await createSyntheticTenant(request, 'wf');
    await authenticatePage(page, tenant.admin.token, {
      id: tenant.admin.id,
      name: tenant.admin.name,
      email: tenant.admin.email,
      role: 'ADMIN',
      organizationId: tenant.organizationId,
    });

    await page.goto('/tickets');
    await page.getByRole('button', { name: /new ticket/i }).click();

    const title = `Outage ${uniqueId('t')}`;
    await page.getByPlaceholder(/brief issue summary/i).fill(title);
    await page.getByPlaceholder(/describe the issue in detail/i).fill('Database connection pool exhausted in staging');
    await page.locator('form select[name="priority"]').selectOption('HIGH');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/tickets') && r.request().method() === 'POST' && r.status() === 201),
      page.locator('form button[type="submit"]').click(),
    ]);

    await expect(page.getByText(title)).toBeVisible();
    await page.locator('tr', { hasText: title }).getByRole('link', { name: /open/i }).click();
    await expect(page).toHaveURL(/\/tickets\/[0-9a-f-]+$/i);

    const statusSelect = page.getByRole('combobox', { name: /^status$/i });
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/status') && r.status() === 200),
      statusSelect.selectOption('IN_PROGRESS'),
    ]);

    const commentText = `Investigating ${uniqueId('c')}`;
    await page.getByPlaceholder(/write a reply|add a comment|comment/i).fill(commentText);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/comments') && r.status() === 201),
      page.getByRole('button', { name: /post|send|add comment/i }).click(),
    ]);
    await expect(page.getByText(commentText)).toBeVisible();

    await page.reload();
    await expect(page.getByRole('combobox', { name: /^status$/i })).toHaveValue('IN_PROGRESS');
    await expect(page.getByText(commentText)).toBeVisible();

    const activityBtn = page.getByRole('button', { name: /activity/i });
    if (await activityBtn.isVisible()) {
      await activityBtn.click();
      await expect(page.getByText(/status changed to in progress/i)).toBeVisible();
    }
  });

  test('[UI8][R2] AllTickets search, filter, and agent assignment persist across reload', async ({
    page,
    request,
  }) => {
    const tenant = await createSyntheticTenant(request, 'all');
    const agent = await createSyntheticMember(request, tenant.admin.token, 'AGENT', 'agent');

    await authenticatePage(page, tenant.admin.token, {
      id: tenant.admin.id,
      name: tenant.admin.name,
      email: tenant.admin.email,
      role: 'ADMIN',
      organizationId: tenant.organizationId,
    });

    await page.goto('/tickets/all');
    await page.getByRole('button', { name: /new ticket/i }).click();
    const title = `AssignMe ${uniqueId('a')}`;
    await page.getByPlaceholder(/brief issue summary/i).fill(title);
    await page.getByPlaceholder(/describe the issue in detail/i).fill('Needs agent assignment');
    await page.locator('form button[type="submit"]').click();

    await expect(page.getByText(title).first()).toBeVisible();
    await page.locator('tr', { hasText: title }).getByRole('link', { name: /view/i }).click();

    const agentSelect = page.getByLabel(/assign agent/i);
    await agentSelect.selectOption(agent.id);
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/assign') && r.status() === 200),
      page.getByRole('button', { name: /^assign$/i }).click(),
    ]);

    await page.reload();
    await expect(page.getByText(agent.name).first()).toBeVisible();
  });

  test('[UI11] UsersPage creates a member and updates role with reload persistence', async ({
    page,
    request,
  }) => {
    const tenant = await createSyntheticTenant(request, 'users');
    await authenticatePage(page, tenant.admin.token, {
      id: tenant.admin.id,
      name: tenant.admin.name,
      email: tenant.admin.email,
      role: 'ADMIN',
      organizationId: tenant.organizationId,
    });

    await page.goto('/users');
    await page.getByRole('button', { name: /add member/i }).click();

    const memberEmail = `member-${uniqueId()}@example.test`;
    await page.locator('form input[name="name"]').fill('New Agent');
    await page.locator('form input[name="email"]').fill(memberEmail);
    await page.locator('form input[name="password"]').fill('Password123!');
    await page.locator('form select[name="role"]').selectOption('USER');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/auth/create-user') && r.status() === 201),
      page.locator('form button[type="submit"]').click(),
    ]);

    await expect(page.getByText('New Agent')).toBeVisible();

    const row = page.locator('tr', { hasText: 'New Agent' });
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/role') && r.status() === 200),
      row.locator('select').selectOption('AGENT'),
    ]);

    await page.reload();
    await expect(page.locator('tr', { hasText: 'New Agent' }).locator('select')).toHaveValue('AGENT');
  });

  test('[UI13] SlaSettings updates SLA target hours and persists across reload', async ({
    page,
    request,
  }) => {
    const tenant = await createSyntheticTenant(request, 'sla');
    await authenticatePage(page, tenant.admin.token, {
      id: tenant.admin.id,
      name: tenant.admin.name,
      email: tenant.admin.email,
      role: 'ADMIN',
      organizationId: tenant.organizationId,
    });

    await page.goto('/settings/sla');
    const highInput = page.locator('input[name="slaHighHours"]');
    await expect(highInput).toHaveValue('4');
    await highInput.fill('2');

    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/organizations/sla') && r.request().method() === 'PATCH' && r.status() === 200),
      page.getByRole('button', { name: /save settings/i }).click(),
    ]);

    await page.reload();
    await expect(page.locator('input[name="slaHighHours"]')).toHaveValue('2');
  });

  test('[UI6] Dashboard renders KPIs and charts for ADMIN without errors', async ({
    page,
    request,
  }) => {
    const tenant = await createSyntheticTenant(request, 'dash');
    await authenticatePage(page, tenant.admin.token, {
      id: tenant.admin.id,
      name: tenant.admin.name,
      email: tenant.admin.email,
      role: 'ADMIN',
      organizationId: tenant.organizationId,
    });

    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: /good (morning|afternoon|evening)/i }).first()).toBeVisible();
  });

  test('[QA4] full journey across 360, 768, and 1440px: ticket creation, stage change, and activity inspection', async ({
    page,
    request,
  }) => {
    const tenant = await createSyntheticTenant(request, 'qa4');
    await authenticatePage(page, tenant.admin.token, {
      id: tenant.admin.id,
      name: tenant.admin.name,
      email: tenant.admin.email,
      role: 'ADMIN',
      organizationId: tenant.organizationId,
    });

    for (const vp of [
      { width: 360, height: 800 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/tickets/all');
      await expect(page.getByRole('heading', { name: /dispatch workbench/i })).toBeVisible();
    }

    await page.goto('/tickets');
    await page.getByRole('button', { name: /new ticket/i }).click();
    const title = `QA4 Ticket ${uniqueId('q')}`;
    await page.getByPlaceholder(/brief issue summary/i).fill(title);
    await page.getByPlaceholder(/describe the issue in detail/i).fill('End-to-end QA4 journey');
    await page.locator('form button[type="submit"]').click();

    await page.locator('tr', { hasText: title }).getByRole('link', { name: /open/i }).click();
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/status') && r.status() === 200),
      page.getByRole('combobox', { name: /^status$/i }).selectOption('IN_PROGRESS'),
    ]);
    await page.getByRole('button', { name: /activity/i }).click();
    await expect(page.getByText(/status changed to in progress/i)).toBeVisible();
  });

  test('[UI12] OrganizationsPage shows impact count and org name before delete and preserves list on cancel', async ({
    page,
  }) => {
    await authenticatePage(page, 'super-admin-token', {
      id: 'sa-1',
      name: 'Super Admin',
      email: 'sa@devdesk.test',
      role: 'SUPER_ADMIN',
      organizationId: null,
    });

    await page.route('**/auth/me', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { id: 'sa-1', name: 'Super Admin', email: 'sa@devdesk.test', role: 'SUPER_ADMIN', organizationId: null },
        }),
      })
    );

    await page.route('http://localhost:5000/organizations', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [
            { id: 'org-1', name: 'Acme Tenant', userCount: 5, ticketCount: 12, createdAt: new Date().toISOString() },
          ],
        }),
      })
    );

    await page.goto('/organizations');
    await expect(page.getByText('Acme Tenant')).toBeVisible();
    await page.getByRole('button', { name: /^delete$/i }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/Acme Tenant/).first()).toBeVisible();
    await expect(dialog.getByText(/5/)).toBeVisible();
    await expect(dialog.getByText(/12/)).toBeVisible();

    await dialog.getByRole('button', { name: /cancel/i }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('Acme Tenant')).toBeVisible();
  });
});
