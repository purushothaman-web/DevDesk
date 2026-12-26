# DevDesk — Multi-Tenant Help Desk & Dispatch System

DevDesk is a multi-tenant support ticketing and SLA dispatch workbench built with React, Vite, Tailwind CSS v4, Node.js/Express, Prisma, and PostgreSQL.

## Key Capabilities

- **True Multi-Tenancy:** Every organization (`Organization`) is strictly isolated at the database and API layers. Self-service registration provisions a new tenant workspace with an initial `ADMIN`.
- **Role-Based Access Control (RBAC):** `USER`, `AGENT`, `ADMIN`, and global `SUPER_ADMIN` oversight across organizations.
- **Operations Dashboard & Analytics:** Live KPIs (`SLA Breached`, `Unassigned Queue`, `Active Tickets`, `Resolved & Closed`), 7-day ticket activity chart, priority split, category analytics table, agent workload, and escalation delivery recovery.
- **Ticket Dispatch Workbench:** Table and Kanban views, search/filters, bulk operations, optimistic concurrency (`version`), internal private notes, agent handoffs, and activity logs.
- **SLA Policies & Escalation:** Configurable response/resolution targets per priority (`1–720` hours) with live SLA countdowns and retryable escalation deliveries.
- **Help Center & CSAT Feedback:** Public knowledge base (`/help`) and token-based customer satisfaction feedback (`/feedback/:token`).
- **Modern Workbench UI:** Slim left-sidebar shell, Light / Dark / System theme switcher, custom SVG brand mark, and WCAG 2.2 AA accessibility.

## Tech Stack

- **Frontend:** React 19, Vite, React Router, TanStack Query, Tailwind CSS v4, Recharts, Lucide Icons, Playwright + axe-core.
- **Backend:** Node.js, Express, Prisma ORM, PostgreSQL, Zod, JWT, bcrypt.

## Documentation

- **[Documentation Index](./docs/README.md)**
- **[Architecture & Workflows](./docs/ARCHITECTURE.md)**
- **[Testing Guide](./docs/TESTING.md)**
- **[Backend README](./backend/README.md)**
- **[API Reference](./backend/API_DOCS.md)**

## Quick Start

### 1. Backend
```powershell
cd backend
npm install
npx prisma migrate dev
node server.js
```

### 2. Frontend
```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.
