# Enterprise API Architecture Overview

> **Implementation note:** This is a design reference, not proof that every listed layer, testability claim, or runtime guarantee exists in the current code. For the source-checked architecture and current gaps, see the [Eturf Project Overview](../../PROJECT_OVERVIEW.md).

## Overview
The `Eturf BD` backend is an enterprise-grade REST API and real-time Socket.io platform engineered with a strict **API-First, Zod-Driven Architecture**.

---

## Single Source of Truth Paradigm

```mermaid
graph TD
    Zod[Zod Single Source Schema] -->|Parses/Validates| Middleware[Request Validation Middleware]
    Zod -->|Infers Types| TypeScript[TypeScript Interfaces - z.infer]
    Zod -->|Generates Spec| OpenAPI[OpenAPI 3.1 JSON Specification]
    OpenAPI -->|Renders UI| Swagger[Swagger UI at /docs]
```

---

## Architectural Layers

```mermaid
graph TB
    Client[Mobile App / Web Frontend] -->|HTTPS Request| Router[Express Router]
    Router -->|validateRequest| ZodVal[Zod Validation Middleware]
    ZodVal -->|Valid Payload| Auth[Auth & RBAC Middleware]
    Auth -->|Authorized| Controller[Typed Controller]
    Controller -->|Delegates| Service[Business Service Layer]
    Service -->|Database Operations| Repository[Mongoose Data Repository]
    Repository -->|Queries| MongoDB[(MongoDB Cluster)]
```

### 1. Presentation Layer (`src/routes`, `src/controllers`, `src/docs`)
- **Express Routers**: Routes declare HTTP paths and link `validateRequest(schemas)` middleware.
- **Typed Controllers**: Extract strongly-typed request data validated by Zod and invoke Service layer methods.

### 2. Business Logic Layer (`src/services`)
- Contains domain logic (e.g., OTP generation, Cloudinary image processing, slots generation, payment validation).
- Decoupled from Express `req` and `res` objects for 100% unit testability.

### 3. Data Access Layer (`src/repositories`, `src/models`)
- Abstracted persistence querying Mongoose models.

---

## Design Principles
- **Single Source of Truth**: Data contracts, validation rules, TypeScript types, and documentation originate from Zod schemas.
- **SOLID Principles**: Single responsibility controllers and services with modular repository pattern.
- **Zero Schema Duplication**: TypeScript types are generated via `z.infer<typeof Schema>`.
