# DevDesk Architecture & Workflows

## 1. System Overview

DevDesk is a multi-tenant help desk and ticket dispatch platform built with a decoupled SPA frontend and REST API backend:

- **Frontend (`frontend/`):** React 19, Vite, React Router, TanStack Query, Tailwind CSS v4, Recharts, and Lucide icons.
- **Backend (`backend/`):** Node.js, Express, Prisma ORM, PostgreSQL, Zod validation, JWT authentication, and bcrypt password hashing.

## 2. Multi-Tenancy & RBAC

Every organization (`Organization`) is strictly isolated by `organizationId` at the controller and query layers:

| Role | Scope | Capabilities |
| :--- | :--- | :--- |
| `USER` | Own tickets in org | Create tickets, comment, view Help Center, submit CSAT feedback |
| `AGENT` | Assigned & org queue | Triage tickets, transition status, internal private notes, handoffs |
| `ADMIN` | Full organization | Manage org users, configure SLA policies, view Operations Dashboard, retry escalations |
| `SUPER_ADMIN` | Platform-wide | Oversee all organizations, monitor cross-tenant metrics, delete organizations |

## 3. Core Reliability Patterns

- **Optimistic Concurrency (`version`):** Ticket status updates and assignments verify `expectedVersion` to prevent silent lost updates (`409 Conflict` with draft preservation in the UI).
- **Idempotent Operations (`requestId`):** Auto-assign and escalation retry endpoints deduplicate repeated requests safely.
- **SLA & Escalation Engine:** Configurable response/resolution targets per priority (`1..720` hours) in `SlaSettings`, live countdown badges, and automated escalation delivery tracking with retry recovery (`FAILED` / `UNCERTAIN` -> `ACCEPTED`).
- **Help Center & CSAT Feedback:** Public knowledge base (`/help`) and token-gated customer satisfaction rating flow (`/feedback/:token`).

## 4. Frontend Design System

- **Tokens (`frontend/src/theme/tokens.css`):** Crisp Neutral Workbench palette (`#f8fafc` canvas, `#ffffff` surfaces, `#4f46e5` Indigo primary accent) with full Light, Dark, and System theme support.
- **Shell (`PageShell` + `Navbar`):** Responsive slim left sidebar on desktop (`lg+`) with mobile top bar and slide-over drawer.
- **Accessibility:** WCAG 2.2 AA contrast tokens, semantic landmarks, keyboard navigation, and `:focus-visible` rings.
