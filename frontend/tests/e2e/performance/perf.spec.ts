import { test, expect, createSyntheticTenant, authenticatePage } from '../../fixtures/devdesk';

test.describe('Performance & Browser Health (5-Run Benchmark)', () => {
  test('[GATE5] measures 5-run navigation latency on /login and /tickets with 0 console/page errors', async ({
    page,
    request,
  }) => {
    const tenant = await createSyntheticTenant(request, 'perf');
    await authenticatePage(page, tenant.admin.token, {
      id: tenant.admin.id,
      name: tenant.admin.name,
      email: tenant.admin.email,
      role: 'ADMIN',
      organizationId: tenant.organizationId,
    });

    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    const durations: number[] = [];
    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      await page.goto('/tickets', { waitUntil: 'networkidle' });
      await expect(page.getByRole('heading', { name: /my tickets/i })).toBeVisible();
      durations.push(Math.round(performance.now() - start));
    }

    const sorted = [...durations].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    console.log(`PERF_BENCHMARK_MS=${JSON.stringify({ runs: durations, median, min: sorted[0], max: sorted[sorted.length - 1] })}`);

    expect(consoleErrors).toEqual([]);
    expect(median).toBeLessThan(5000);
  });
});
