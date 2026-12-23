import { test as base, expect, type Page, type APIRequestContext } from '@playwright/test';

export const API_BASE_URL = process.env.API_BASE_URL || 'http://localhost:5000';

export interface SyntheticTenant {
  organizationName: string;
  organizationId: string;
  admin: {
    id: string;
    name: string;
    email: string;
    password: string;
    token: string;
  };
}

export function uniqueId(prefix = 'e2e'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Blocks any external network traffic during tests (loopback-only policy).
 */
export async function enforceLoopbackOnly(page: Page): Promise<void> {
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (
      url.startsWith('http://localhost') ||
      url.startsWith('http://127.0.0.1') ||
      url.startsWith('data:') ||
      url.startsWith('blob:')
    ) {
      return route.continue();
    }
    return route.abort('blockedbyclient');
  });
}

/**
 * Creates a fresh isolated organization and admin via the real backend API.
 */
export async function createSyntheticTenant(
  request: APIRequestContext,
  prefix = 'org'
): Promise<SyntheticTenant> {
  const uid = uniqueId(prefix);
  const organizationName = `Org-${uid}`;
  const email = `admin-${uid}@example.test`;
  const password = 'Password123!';
  const name = `Admin ${uid}`;

  const res = await request.post(`${API_BASE_URL}/auth/register`, {
    data: { name, email, password, organizationName },
  });
  expect(res.status(), `Expected 201 creating tenant ${organizationName}`).toBe(201);
  const json = await res.json();

  return {
    organizationName,
    organizationId: json.data.user.organizationId,
    admin: {
      id: json.data.user.id,
      name,
      email,
      password,
      token: json.data.token,
    },
  };
}

/**
 * Creates a user/agent inside an existing tenant using the admin's JWT,
 * then logs in as that user to obtain their token.
 */
export async function createSyntheticMember(
  request: APIRequestContext,
  adminToken: string,
  role: 'USER' | 'AGENT' | 'ADMIN',
  prefix = role.toLowerCase()
): Promise<{ id: string; name: string; email: string; password: string; role: string; token: string }> {
  const uid = uniqueId(prefix);
  const email = `${uid}@example.test`;
  const password = 'Password123!';
  const name = `${role} ${uid}`;

  const createRes = await request.post(`${API_BASE_URL}/auth/create-user`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { name, email, password, role },
  });
  expect(createRes.status(), `Expected 201 creating member ${email}`).toBe(201);

  const loginRes = await request.post(`${API_BASE_URL}/auth/login`, {
    data: { email, password },
  });
  expect(loginRes.status()).toBe(200);
  const loginJson = await loginRes.json();

  return {
    id: loginJson.data.user.id,
    name,
    email,
    password,
    role: loginJson.data.user.role,
    token: loginJson.data.token,
  };
}

/**
 * Injects authenticated session into localStorage before page load.
 */
export async function authenticatePage(
  page: Page,
  token: string,
  user: Record<string, unknown>
): Promise<void> {
  await page.addInitScript(
    ({ t, u }) => {
      window.localStorage.setItem('token', t);
      window.localStorage.setItem('user', JSON.stringify(u));
    },
    { t: token, u: user }
  );
}

/**
 * Extended Playwright test fixture that enforces loopback-only networking
 * and fails on uncaught page errors.
 */
export const test = base.extend<{ pageErrors: Error[] }>({
  pageErrors: async ({ page }, use) => {
    const errors: Error[] = [];
    page.on('pageerror', (err) => errors.push(err));
    await enforceLoopbackOnly(page);
    await use(errors);
    expect(errors, `Uncaught page errors: ${errors.map((e) => e.message).join('; ')}`).toEqual([]);
  },
});

export { expect };
