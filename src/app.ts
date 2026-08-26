import express from 'express';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

import { env } from './config/env';
import { connectDB } from './config/database';
import { verifyCloudinaryConfig } from './config/cloudinary';
import { initSocket } from './socket/slot.socket';
import { errorHandler } from './middleware/errorHandler';

import authRoutes from './routes/auth.routes';
import venueRoutes from './routes/player/venues.routes';
import ownerGroundRoutes from './routes/owner/grounds.routes';
import ownerSlotRoutes from './routes/owner/slots.routes';
import bookingRoutes from './routes/player/bookings.routes';
import ownerBookingRoutes from './routes/owner/bookings.routes';
import profileRoutes from './routes/player/profile.routes';
import friendRoutes from './routes/player/friends.routes';
import reviewRoutes from './routes/player/reviews.routes';
import ownerDashboardRoutes from './routes/owner/dashboard.routes';
import ownerReportRoutes from './routes/owner/reports.routes';
import ownerPayoutRoutes from './routes/owner/payouts.routes';
import ownerSecurityRoutes from './routes/owner/security.routes';
import ownerOnboardingRoutes from './routes/owner/onboarding.routes';
import ownerStaffRoutes, { staffPermissionsRouter } from './routes/owner/staff.routes';
import ownerReviewRoutes from './routes/owner/reviews.routes';
import ownerCouponRoutes from './routes/owner/coupons.routes';
import ownerNotificationRoutes from './routes/owner/notifications.routes';

import adminDashboardRoutes from './routes/admin/dashboard.routes';
import adminOwnerApplicationRoutes from './routes/admin/ownerApplications.routes';
import adminVenueRoutes from './routes/admin/venues.routes';
import adminUserRoutes from './routes/admin/users.routes';
import adminBookingRoutes from './routes/admin/bookings.routes';
import adminReportRoutes from './routes/admin/reports.routes';
import adminPricingRoutes from './routes/admin/pricing.routes';
import adminCouponRoutes from './routes/admin/coupons.routes';
import adminRefundRoutes from './routes/admin/refunds.routes';
import adminPayoutRoutes from './routes/admin/payouts.routes';
import adminDisbursementRoutes from './routes/admin/disbursements.routes';
import adminAdRoutes from './routes/admin/ads.routes';
import adminNotificationRoutes from './routes/admin/notifications.routes';
import adminDisputeRoutes from './routes/admin/disputes.routes';
import adminAuditLogRoutes from './routes/admin/auditLogs.routes';
import adminSystemsStatusRoutes from './routes/admin/systemsStatus.routes';
import shareRoutes from './routes/share.routes';

import { registerPaymentExpiryJob } from './jobs/payment-expiry.job';
import { registerSlotCleanupJob } from './jobs/slot-cleanup.job';
import { registerWeeklyStatsJob } from './jobs/weekly-stats.job';
import { registerAutoSlotGeneratorJob } from './jobs/auto-slot-generator.job';

import { setupSwagger } from './docs/swagger';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

const app = express();
const httpServer = http.createServer(app);

const io = new SocketIOServer(httpServer, {
  cors: { origin: env.FRONTEND_URL, methods: ['GET', 'POST'] },
});
initSocket(io);

const allowedOrigins = [
  env.FRONTEND_URL,
  env.API_BACKEND_URL,
  `http://localhost:${env.PORT}`,
  'http://localhost:3000',
  'http://localhost:4000',
  'http://localhost:5000',
  'https://eturf-backend.onrender.com',
];

app.use(helmet({ contentSecurityPolicy: false }));
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin) || env.NODE_ENV === 'development') {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Setup Swagger UI Documentation at /docs
setupSwagger(app);

const limiter = rateLimit({ windowMs: 60 * 1000, max: 100, standardHeaders: true });
app.use('/api', limiter);

app.get('/health', (_req, res) => res.json({ status: 'ok', env: env.NODE_ENV }));

// Universal Links (iOS) / App Links (Android) verification — see share.routes.ts for the
// /v/:venueId landing page these enable direct app hand-off from.
// TODO: replace TEAMID once we have an Apple Developer Team ID, and the fingerprint once we
// have the release signing cert's SHA-256. Until then, these verify as invalid and the OS
// falls back to opening the landing page in-browser (which still JS-redirects into the app).
app.get('/.well-known/apple-app-site-association', (_req, res) => {
  res.type('application/json').json({
    applinks: {
      apps: [],
      details: [{ appID: 'TEAMID.com.eturf.app', paths: ['/v/*'] }],
    },
  });
});
app.get('/.well-known/assetlinks.json', (_req, res) => {
  res.type('application/json').json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: 'com.eturf.app',
        sha256_cert_fingerprints: ['REPLACE_WITH_RELEASE_SHA256_FINGERPRINT'],
      },
    },
  ]);
});
app.use('/', shareRoutes);

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/venues', venueRoutes);
app.use('/api/v1/owner/grounds', ownerGroundRoutes);
app.use('/api/v1/owner/slots', ownerSlotRoutes);
app.use('/api/v1/bookings', bookingRoutes);
app.use('/api/v1/owner/bookings', ownerBookingRoutes);
app.use('/api/v1/profile', profileRoutes);
app.use('/api/v1/friends', friendRoutes);
app.use('/api/v1/reviews', reviewRoutes);
app.use('/api/v1/owner/dashboard', ownerDashboardRoutes);
app.use('/api/v1/owner/reports', ownerReportRoutes);
app.use('/api/v1/owner/payouts', ownerPayoutRoutes);
app.use('/api/v1/owner/security', ownerSecurityRoutes);
app.use('/api/v1/owner/onboarding', ownerOnboardingRoutes);
app.use('/api/v1/owner/staff', staffPermissionsRouter);
app.use('/api/v1/owner/venues', ownerStaffRoutes);
app.use('/api/v1/owner/reviews', ownerReviewRoutes);
app.use('/api/v1/owner/coupons', ownerCouponRoutes);
app.use('/api/v1/owner/notifications', ownerNotificationRoutes);

app.use('/api/v1/admin/dashboard', adminDashboardRoutes);
app.use('/api/v1/admin/owner-applications', adminOwnerApplicationRoutes);
app.use('/api/v1/admin/venues', adminVenueRoutes);
app.use('/api/v1/admin/users', adminUserRoutes);
app.use('/api/v1/admin/bookings', adminBookingRoutes);
app.use('/api/v1/admin/reports', adminReportRoutes);
app.use('/api/v1/admin/pricing-requests', adminPricingRoutes);
app.use('/api/v1/admin/coupons', adminCouponRoutes);
app.use('/api/v1/admin/refunds', adminRefundRoutes);
app.use('/api/v1/admin/payouts', adminPayoutRoutes);
app.use('/api/v1/admin/disbursements', adminDisbursementRoutes);
app.use('/api/v1/admin/ads', adminAdRoutes);
app.use('/api/v1/admin/notifications', adminNotificationRoutes);
app.use('/api/v1/admin/disputes', adminDisputeRoutes);
app.use('/api/v1/admin/audit-logs', adminAuditLogRoutes);
app.use('/api/v1/admin/systems-status', adminSystemsStatusRoutes);

app.use(errorHandler);

async function bootstrap() {
  await connectDB();
  await verifyCloudinaryConfig();

  registerPaymentExpiryJob();
  registerSlotCleanupJob();
  registerWeeklyStatsJob();
  registerAutoSlotGeneratorJob();

  httpServer.listen(Number(env.PORT), () => {
    console.log(`🚀 Eturf API running on port ${env.PORT} [${env.NODE_ENV}]`);
  });
}

if (process.env.VERCEL !== '1') {
  bootstrap();
}

export { app, io };
export default app;
