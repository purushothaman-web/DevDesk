# Testing Guide

## 1. Prerequisites

1. PostgreSQL running locally (configured in `backend/.env` and `frontend/.env`).
2. Backend running on `http://localhost:5000`:
   ```powershell
   cd backend
   node server.js
   ```
3. Frontend running on `http://localhost:5173`:
   ```powershell
   cd frontend
   npm run dev
   ```

## 2. Frontend Checks & Playwright E2E

Run from `frontend/`:

| Command | Purpose |
| :--- | :--- |
| `npm run lint` | Run ESLint across `src/` and `tests/` |
| `npm run build` | Generate sitemap/robots and run Vite production build |
| `npm run test:e2e` | Run all 52 Playwright E2E tests (`chromium` + `mobile-chrome`) |
| `npm run test:e2e:smoke` | Fast smoke check (`auth` + `navigation` across desktop & mobile) |
| `npm run test:e2e:regression` | Run workflow, form validation, permissions, and error-handling suites |
| `npm run test:e2e:accessibility` | Run axe-core WCAG 2.2 AA scans and keyboard navigation checks |
| `npm run test:e2e:visual` | Run desktop visual baseline comparisons (headless) |
| `npm run test:e2e:headed` | Run Playwright tests in visible browser windows |
| `npm run test:e2e:ui` | Open Playwright interactive UI runner |

## 3. Backend Checks

Run from `backend/`:

```powershell
npm test
```

*(Note: Auth endpoints enforce an in-memory rate limit of 50 requests per 10 minutes. Restart `node server.js` if running multiple full E2E suites back-to-back.)*
