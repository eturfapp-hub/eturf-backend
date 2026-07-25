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
- **Strict Role-Based Access Control (RBAC)**: Supports 3 primary roles — \`PLAYER\`, \`TURF_OWNER\`, and \`SUPER_ADMIN\`.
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
        url: env.API_BACKEND_URL,
        description: 'Configured API Server (from env)',
      },
      {
        url: '/',
        description: 'Current Host (Auto-detected)',
      },
      {
        url: `http://localhost:${env.PORT || 4000}`,
        description: 'Local Development Server',
      },
      {
        url: 'https://eturf-backend.onrender.com',
        description: 'Production Cloud Server (Render)',
      },
    ],
    tags: [
      { name: 'Authentication', description: 'OTP-based Email & Phone Authentication & Token Refresh' },
      { name: 'Player - Venues', description: 'Search, filter, and view nearby turf venues and amenities' },
      { name: 'Player - Bookings', description: 'Real-time slot lock, booking checkout, and history' },
      { name: 'Player - Profile', description: 'Manage user profiles, stats, and preferences' },
      { name: 'Player - Friends', description: 'Social connectivity, friend requests, and match invites' },
      { name: 'Player - Reviews', description: 'Turf venue ratings and player reviews' },
      { name: 'Owner - Grounds', description: 'Manage turf grounds, photos, amenities, and court info' },
      { name: 'Owner - Slots', description: 'Configure ground operating hours, pricing, and slots' },
      { name: 'Owner - Bookings', description: 'Track incoming player bookings, check-ins, and manual locks' },
      { name: 'Owner - Dashboard & Analytics', description: 'Metrics, revenue statistics, and occupancy rates' },
      { name: 'Owner - Payouts & Security', description: 'Financial settlement requests and account security' },
      { name: 'Owner - Onboarding', description: 'Turf owner verification applications and business info' },
      { name: 'Admin - Dashboard', description: 'Platform-wide metrics and performance oversight' },
      { name: 'Admin - Owner Applications', description: 'Review and approve/reject turf owner applications' },
      { name: 'Admin - User & Venue Management', description: 'System-wide user roles and venue moderation' },
      { name: 'Admin - Bookings & Reports', description: 'Platform financial reports and dispute resolutions' },
    ],
    externalDocs: {
      description: 'Eturf Technical Architecture & API Documentation',
      url: 'https://github.com/Nasirul-Islam-Chowdhury/eturf-backend#readme',
    },
  });
}
