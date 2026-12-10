# Eturf Backend API

Node.js + Express + TypeScript backend using MongoDB. The API includes OTP authentication, JWT-based authorization, role/permission middleware, booking and venue workflows, Owner operations, Staff support, and separate Admin route groups.

## Project documentation

- [Approved product decisions](../PROJECT_DECISIONS.md)
- [Shared project overview and audit findings](../PROJECT_OVERVIEW.md)
- [Implementation roadmap](../IMPLEMENTATION_ROADMAP.md)
- [Task tracker](../TASK_TRACKER.md)
- [Detailed API documentation](./API_DOCUMENTATION.md)
- [Endpoint/database mapping](./ENDPOINT_DATABASE_MAP.md)
- [OpenAPI documentation](./docs/openapi.md)

Use the existing API documents for endpoint specifications; this README does not duplicate them. Verify contracts against current route/controller source when documentation disagrees.

## Current implementation notes

- Authentication handlers support email OTP and phone OTP; the mobile app currently selects email OTP by default.
- MongoDB stores application records. Cloudinary middleware handles media uploads; Firebase infrastructure is used for push notifications, not as the current mobile sign-in flow.
- Admin route groups apply authenticated `admin` role guards. The Admin web client is a separate project and currently uses mock authentication/data; route guards alone do not verify its end-to-end production behavior.
- Booking creation reserves slots transactionally, but the current payment confirmation/refund flow is not provider-verified. See [PROJECT_OVERVIEW.md](../PROJECT_OVERVIEW.md).
- Production configuration must supply secure values explicitly. The source currently defines a default JWT secret and must not be treated as production-ready on that basis.

## Local development

Install dependencies using the repository's package manager, configure required environment variables, then run the repository's development script. The project requires MongoDB and configured media/email/push services for the corresponding workflows. Never commit environment secrets.
