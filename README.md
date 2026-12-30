# SprintDesk — MERN project operations workspace

A MERN learning portfolio project for managing personal software projects: create and edit work items, track them through a Kanban pipeline, inspect delivery metrics and review status changes. **AI-assisted implementation for learning and discussion**; review and run locally before presenting or extending it.

## What it does

- Responsive React dashboard with issue board, list view, search, project/status/priority filters and pagination.
- Account registration, login and logout; each account sees only its own work items.
- Create, update, move and delete issues; due dates, priority, project, description and recent status history.
- Live MongoDB aggregation for status/priority totals and overdue work.
- Optimistic revision checks prevent one tab from silently overwriting data edited in another.
- Input validation, scrypt password hashing with random salts, hashed opaque session tokens, HTTP-only SameSite cookies, expiry, rate limiting and security headers.

## Run it locally

Requirements: Node.js 24 LTS, npm, a local MongoDB server (or a dedicated MongoDB database/Atlas connection string).

```sh
npm ci
cp .env.example .env
# Edit MONGODB_URI in .env if needed. Never commit real credentials.
npm run dev
```

Open the Vite URL printed in the terminal (normally http://localhost:5173). The Express API defaults to port 3000 and Vite proxies API requests. Register a new test account with a password of at least 10 characters, then create issues.

Production-style build:
```sh
npm run build
npm start
```
Open http://localhost:3000. For deployment set NODE_ENV=production, use HTTPS and a dedicated authenticated MongoDB database. Configure your proxy/rate-limiter trust appropriately before public deployment. No cloud deployment is included.

## Architecture

```text
React (Vite) -> Express JSON API -> Mongoose -> MongoDB
                 | Auth and input validation |
                 | User-scoped query filters |
 MongoDB: users / sessions / tickets
```

| Endpoint | Purpose |
|---|---|
| GET /api/health | Database connection health |
| POST /api/auth/register | Create account and session |
| POST /api/auth/login | Sign in |
| GET /api/auth/me | Current account |
| POST /api/auth/logout | Revoke current session |
| GET /api/tickets | Search/filter/paginate own issues |
| POST /api/tickets | Create issue |
| PATCH /api/tickets/:id | Update issue with revision check |
| DELETE /api/tickets/:id | Delete issue |
| GET /api/stats | Aggregated dashboard metrics |

All API mutations require the custom header `X-SprintDesk-Request: 1`, with same-origin cookie credentials; CORS is not enabled.

## Tests

```sh
npm test
```

Integration tests run through Express using Supertest and an ephemeral real MongoDB instance (mongodb-memory-server); binary download may be required. The GitHub Actions workflow builds the client and runs the suite on every push and pull request. Tests cover authentication, session security, validation, tenant isolation, literal search, pagination, stale updates, status history, aggregation and deletion.

## Portfolio walkthrough

1. Register with a fictional email and create several issues across two projects.
2. Move an issue to Review, then Done. Observe both history and live completion metrics.
3. Use filters and the list view; create an overdue issue to see its metric.
4. Explain why owner is always derived from the session, not from client input.
5. Explain revision matching, MongoDB aggregation and the difference between server and React state.

Limitations: personal workspaces only, no team invitations, email verification/password reset, or audited production hosting. For production, add account recovery, operational monitoring, rate limiting across instances, backups, pagination for project lists, and a formal security review.
