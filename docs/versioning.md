# API Versioning Strategy

## Versioning Model
- **URL Path Versioning**: All active REST API endpoints are prefixed with `/api/v1/`.
- **Breaking Changes Policy**: Any non-backwards-compatible schema changes (field removals, type alterations) require incrementing to `/api/v2/`.
- **Deprecation Lifecycle**: Deprecated endpoints will be tagged in OpenAPI specs with `deprecated: true` at least 6 months prior to removal.
