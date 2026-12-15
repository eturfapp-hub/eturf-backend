# Developer Contribution Guide

> Updated 2026-12-15 (ET-079).

## Before you open a pull request

```bash
npx tsc --noEmit -p .          # type-check, must be clean
npm run lint                   # 0 errors
npm test                       # unit and contract tests
MONGO_TEST_URI='mongodb://127.0.0.1:27017/?replicaSet=rs0' npm run test:integration   # real-database tests
```

The integration tests need a MongoDB **replica set** (transactions). CI runs the same commands, plus `npm audit` and `scripts/check-hidden-payload.cjs`.

## Guidelines

1. **API changes keep the docs in step.** Follow `openapi.md`: document the route, regenerate `contract/routes.json` and `docs/API_REFERENCE.md`, and let the contract test pass.
2. **Validate every input with zod** and build update objects from named fields. Never spread `req.body` into a model.
3. **Authorization lives in the query too.** Scope data by the caller (owner, staff assignment, player), return 404 for foreign ids, and add a case to the authorization matrix test.
4. **Money is whole taka;** dates and "today" go through `src/utils/dhakaTime.ts`.
5. **No `console.*`.** Use `src/utils/logger.ts`; never log secrets, OTP codes, request bodies or personal data.
6. **New protections get a test that fails without them.** Break the protection on purpose once and confirm the test fails.
7. **Never commit secrets.** `.env` and key files are ignored; install dependencies with `npm ci --ignore-scripts` when working on unfamiliar code.
