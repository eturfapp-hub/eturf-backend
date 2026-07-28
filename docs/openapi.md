# OpenAPI 3.1 & Single Source of Truth System

## Zod to OpenAPI Pipeline

```
[src/schemas/*.schema.ts] ──(z.infer)──> TypeScript Interfaces
          │
  (extendZodWithOpenApi)
          │
          ▼
[src/docs/openapi/*.openapi.ts] ──> OpenAPIRegistry
          │
          ▼
[src/docs/openapi/generator.ts] ──> OpenAPI 3.1.0 JSON Spec
          │
          ▼
[src/docs/swagger.ts] ─────────────> Interactive Swagger UI at /docs
```

## Adding a New Endpoint (Schema-First Workflow)
1. **Define Schema** in `src/schemas/myFeature.schema.ts`.
2. **Infer TypeScript Type** using `export type IMyFeature = z.infer<typeof MyFeatureSchema>`.
3. **Register OpenAPI Path** in `src/docs/openapi/myFeature.openapi.ts`.
4. **Attach Validation Middleware** in route: `router.post('/', validateRequest({ body: MyFeatureSchema }), controller)`.
5. **Run Verification**: `npm run build` — Swagger UI automatically reflects the new endpoint!
