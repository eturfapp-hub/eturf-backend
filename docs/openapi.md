# OpenAPI Documentation

> Updated 2026-12-15 (ET-079). The API is documented by hand-written OpenAPI path files that are checked against the real Express routes, not by inference from the controllers.

## Pipeline

```
src/docs/openapi/*.openapi.ts      per-area path definitions (auth, player, owner, admin)
src/docs/openapi/supplement.openapi.ts   compact entries for routes added later
            |  generator.ts builds the OpenAPI 3.1 document
            v
npm run docs:api  ->  openapi.json, public/openapi.json, docs/API_REFERENCE.md
Swagger UI at /docs (development, or when ENABLE_API_DOCS=true)
```

## Rules enforced by tests

`tests/contract.test.js` fails the build when:

- an Express route exists that is not documented, or a documented path has no route (it enumerates the real router with `src/utils/routeTable.ts`);
- `contract/routes.json` (the route manifest the mobile app's contract test reads) is stale;
- `npm run docs:api --check` finds `openapi.json` or `docs/API_REFERENCE.md` out of date.

## Adding or changing an endpoint

1. Add or change the route and controller.
2. Document it in the matching `src/docs/openapi/*.openapi.ts` file (or `supplement.openapi.ts`). Describe what the handler really does and name its error codes (see `error-codes.md`).
3. Run `npm run routes:export` and `npm run docs:api`, and commit the regenerated files.
4. Run `npm test`. In the mobile app run `npm run contract:sync` and `npm test` so its calls are checked against the new manifest.

Do not edit `openapi.json` or `API_REFERENCE.md` by hand.
