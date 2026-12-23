import {
  test,
  expect,
  createSyntheticTenant,
  createSyntheticMember,
  authenticatePage,
  API_BASE_URL,
} from '../../fixtures/devdesk';

test.describe('Multi-Tenant & Role Permissions', () => {
  test('[QA2] USER role is redirected away from staff-only routes', async ({ page, request }) => {
    const tenant = await createSyntheticTenant(request, 'perm');
    const user = await createSyntheticMember(request, tenant.admin.token, 'USER');

    await authenticatePage(page, user.token, {
      id: user.id,
      name: user.name,
      email: user.email,
      role: 'USER',
      organizationId: tenant.organizationId,
    });

    for (const restricted of ['/dashboard', '/tickets/all', '/users', '/settings/sla', '/organizations']) {
      await page.goto(restricted);
      await expect(page, `USER must be redirected away from ${restricted}`).toHaveURL(/\/tickets$/);
    }
  });

  test('[QA2] Tenant B admin cannot view Tenant A ticket via direct URL', async ({ browser, request }) => {
    const tenantA = await createSyntheticTenant(request, 'orgA');
    const tenantB = await createSyntheticTenant(request, 'orgB');

    const createRes = await request.post(`${API_BASE_URL}/tickets`, {
      headers: { Authorization: `Bearer ${tenantA.admin.token}` },
      data: {
        title: 'Tenant A Confidential Ticket',
        description: 'Secret tenant A payload',
        priority: 'HIGH',
      },
    });
    expect(createRes.status()).toBe(201);
    const ticketA = (await createRes.json()).data;

    const contextB = await browser.newContext();
    const pageB = await contextB.newPage();
    await authenticatePage(pageB, tenantB.admin.token, {
      id: tenantB.admin.id,
      name: tenantB.admin.name,
      email: tenantB.admin.email,
      role: 'ADMIN',
      organizationId: tenantB.organizationId,
    });

    await pageB.goto(`/tickets/${ticketA.id}`);
    await expect(pageB.getByText('Secret tenant A payload')).toHaveCount(0);
    await expect(pageB.getByText(/ticket not found|failed to load/i).first()).toBeVisible();
    await contextB.close();
  });
});
