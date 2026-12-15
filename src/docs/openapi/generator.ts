import { OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { registry } from './registry';
import { env } from '../../config/env';

// Import all schema definition files to execute their registry registrations
import '../../schemas/common.schema';
import '../../schemas/user.schema';
import '../../schemas/venue.schema';
import '../../schemas/ground.schema';
import '../../schemas/slot.schema';
import '../../schemas/booking.schema';
import '../../schemas/review.schema';
import '../../schemas/notification.schema';
import '../../schemas/otp.schema';
import '../../schemas/payment.schema';
import '../../schemas/fileUpload.schema';
import '../../schemas/search.schema';
import '../../schemas/owner.schema';
import '../../schemas/admin.schema';

// Import path registration modules
import './auth.openapi';
import './player.openapi';
import './owner.openapi';
import './admin.openapi';
import './supplement.openapi';
import '../responses/standardResponses';
import '../security/securitySchemes';

export function generateOpenApiDocument() {
  const generator = new OpenApiGeneratorV31(registry.definitions);

  return generator.generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'Eturf BD Enterprise REST API',
      version: '1.0.0',
      description: `
### Eturf BD — High-Performance Turf Booking & Management Platform

Welcome to the official API documentation for **Eturf BD**.

#### Architecture Highlights
- **Single Source of Truth**: All endpoints, payload shapes, and parameters are generated directly from runtime Zod schemas.
- **Strict Role-Based Access Control (RBAC)**: Supports 4 platform roles:
  - **player** (PLAYER): Default role. Can browse venues, reserve slots, write reviews, and manage social connections.
  - **owner** (TURF_OWNER): Venue owner. Full access to grounds, pitches, pricing, payouts, analytics, and staff delegation.
  - **staff** (STAFF): Employee hired by a Turf Owner. Access is scoped to the employer's venues and governed by dynamic delegated permissions (manage_profile, manage_pitches, request_pricing, view_financials).
  - **admin** (SUPER_ADMIN): Platform superuser. Full access to platform management, owner application approvals, pricing request moderation, user blocking, and financial reports.
- **Real-time Slot Synchronization**: Backed by Socket.io and Redis/Mongoose lock strategies.
- **Enterprise Error Standard**: Standardized error envelope with machine-readable error codes.

#### Authentication
Requests requiring authentication must pass the Bearer JWT token in the \`Authorization\` header:
\`\`\`http
Authorization: Bearer <your_access_token>
\`\`\`
      `,
      contact: {
        name: 'Eturf API Support',
        email: 'api-support@eturfbd.com',
        url: 'https://eturfbd.com',
      },
      license: {
        name: 'Proprietary / All Rights Reserved',
        url: 'https://eturfbd.com/terms',
      },
    },
    servers: [
      {
        url: '/',
        description: 'Current Host (Auto-detected)',
      },
      ...(env.API_BACKEND_URL
        ? [
            {
              url: env.API_BACKEND_URL.replace(/^http:\/\/(?!localhost|127\.0\.0\.1)/i, 'https://'),
              description: 'Configured API Server (HTTPS)',
            },
          ]
        : []),
      {
        url: `http://localhost:${env.PORT || 4000}`,
        description: 'Local Development Server',
      },
    ],
    tags: [
      { name: 'Authentication' },
      { name: 'Player - Venues' },
      { name: 'Player - Bookings' },
      { name: 'Player - Profile' },
      { name: 'Player - Friends' },
      { name: 'Player - Reviews' },
      { name: 'Owner - Grounds' },
      { name: 'Owner - Slots' },
      { name: 'Owner - Bookings' },
      { name: 'Owner - Dashboard & Analytics' },
      { name: 'Owner - Payouts & Security' },
      { name: 'Owner - Onboarding' },
      { name: 'Owner - Staff Management' },
      { name: 'Admin - Dashboard' },
      { name: 'Admin - Owner Applications' },
      { name: 'Admin - User & Venue Management' },
      { name: 'Admin - Bookings & Reports' },
    ],
    externalDocs: {
      description: 'Eturf Technical Architecture & API Documentation',
      url: 'https://github.com/eturfapp_hub/eturf-backend#readme',
    },
  });
}
