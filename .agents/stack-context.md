# Stack Context

Generated: 2026-12-17

## Stack
- **Language**: Node.js v18.8.0 (CommonJS, `"type": "commonjs"`, npm workspaces)
- **Framework**: Express.js `5.3.0`, `dotenv@16.4.7`, REST HTTP/JSON (`snake_case`)
- **Tooling**: ESLint `8.57.1` (`npm run lint`), `node:test` (`npm test`), 9-process smoke (`npm run test:smoke`)
- **Database**: MySQL 8.0.30 (Laragon InnoDB, `mysql2/promise` parameterized raw SQL, no ORM)
- **Architecture**: 8 microservices + 1 API Gateway (`apps/*`), 5 isolated DBs (`user_db`, `transport_db`, `booking_db`, `payment_db`, `ticket_db`), Midtrans Sandbox

## Conventions
- **Source of truth**: `AGENTS.md` and `docs/prd/00–08`
- **Service layers**: `routes` → `middlewares` → `validators` → `controllers` → `services` → `repositories` (Persistence only) / `clients` / `workers`
- **Shared code**: `packages/shared-utils` for infrastructure utilities only (no domain SQL or business logic)
- **Auth & Security**: Argon2id, RS256 Access JWT, signed `X-Service-Authorization` & `X-Actor-Assertion`, fail-closed, no secrets/PII in logs
- **Tests**: Unit, isolated DB integration, HTTP contract, concurrency & security tests (`tests/`, per-app `tests/`)
