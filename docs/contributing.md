# Developer Contribution Guide

## Development Guidelines
1. **Never manual-edit Swagger JSON**: Documentation must always be generated from Zod schemas in `src/schemas/`.
2. **Type Safety**: Never use `any` or `unknown` in production controller signatures. Use `z.infer<>`.
3. **Build & Validation Check**:
   Before submitting pull requests, run:
   ```bash
   npm run build
   ```
   Ensure 0 TypeScript compiler errors.
