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
import { requestLogger } from './middleware/requestLogger';
import { logger } from './utils/logger';
import { installProcessHandlers } from './utils/monitoring';
import mongoose from 'mongoose';
import { sanitizeInput } from './utils/queryParams';
import { auditMutations } from './middleware/audit';
import { buildAllowedOrigins, isOriginAllowed, shouldServeDocs, API_CSP } from './config/cors';

import authRoutes from './routes/auth.routes';
import venueRoutes from './routes/player/venues.routes';
import adsRoutes from './routes/player/ads.routes';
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
import ownerStaffRoutes from './routes/owner/staff.routes';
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
import adminReviewReportRoutes from './routes/admin/reviewReports.routes';
import adminPaymentReviewRoutes from './routes/admin/paymentReviews.routes';
import adminPlatformConfigRoutes from './routes/admin/platformConfig.routes';
import adminAuditLogRoutes from './routes/admin/auditLogs.routes';
import adminSystemsStatusRoutes from './routes/admin/systemsStatus.routes';

import { registerPaymentExpiryJob } from './jobs/payment-expiry.job';
import { registerWeeklyStatsJob } from './jobs/weekly-stats.job';
import { registerAutoSlotGeneratorJob } from './jobs/auto-slot-generator.job';

import { setupSwagger } from './docs/swagger';
const app = express();
const httpServer = http.createServer(app);

const io = new SocketIOServer(httpServer, {
  cors: { origin: (origin, cb) => cb(null, env.NODE_ENV === 'development' || isOriginAllowed(origin, allowedOrigins)), methods: ['GET', 'POST'] },
});
initSocket(io);

// Env-driven allow-list (ET-031): production allows only the configured origins, never localhost or '*'.
const allowedOrigins = buildAllowedOrigins({
  nodeEnv: env.NODE_ENV,
  frontendUrl: env.FRONTEND_URL,
  apiBackendUrl: env.API_BACKEND_URL,
  corsOrigins: env.CORS_ORIGINS,
  port: env.PORT,
});

// ET-028: request id + one access-log line per request (route pattern only: no query, body, headers or IPs).
app.use(requestLogger);
app.use(helmet({ contentSecurityPolicy: false }));
// A JSON API never needs to load or be framed by anything: strict CSP by default (the docs page overrides it).
app.use((_req, res, next) => {
  res.setHeader('Content-Security-Policy', API_CSP);
  next();
});
app.use(
  cors({
    // Disallowed browser origins simply get no CORS headers (the browser blocks the call); no 500s.
    origin: (origin, callback) => callback(null, env.NODE_ENV === 'development' || isOriginAllowed(origin, allowedOrigins)),
    credentials: true,
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
// ET-038: reject Mongo operator injection, normalise repeated params, clamp page/limit.
app.use('/api', sanitizeInput);

// Interactive docs: development aid, off in production unless ENABLE_API_DOCS=true (ET-031).
if (shouldServeDocs(env.NODE_ENV, env.ENABLE_API_DOCS)) setupSwagger(app);

// Only trust X-Forwarded-For when explicitly configured; otherwise clients could spoof their IP
// to evade rate limits, and behind a proxy every client would share the proxy's IP.
if (env.TRUST_PROXY) app.set('trust proxy', Number(env.TRUST_PROXY));
else if (env.NODE_ENV === 'production') {
  logger.warn('TRUST_PROXY is not set: behind a load balancer every client shares the proxy IP for rate limiting. Set it to the number of proxy hops.');
}
if (env.NODE_ENV === 'production' && allowedOrigins.size === 0) {
  logger.warn('No browser origins configured (FRONTEND_URL / CORS_ORIGINS): browser clients will be blocked by CORS.');
}

const limiter = rateLimit({ windowMs: 60 * 1000, max: env.RATE_LIMIT_GLOBAL_MAX ? Number(env.RATE_LIMIT_GLOBAL_MAX) : 100, standardHeaders: true });
app.use('/api', limiter);

// Liveness: the process is up. Readiness: it can reach the database. Point the uptime monitor at /health/ready.
app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.get('/health/ready', async (_req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) throw new Error('database not connected');
    await mongoose.connection.db!.admin().ping();
    res.json({ status: 'ok' });
  } catch {
    // Deliberately no detail in the body: it is a public endpoint. The reason is in the logs.
    logger.warn('readiness check failed: database unreachable');
    res.status(503).json({ status: 'unavailable' });
  }
});

// Accountability trail (ET-046): every admin mutation, and the money / access-control actions of owners and players.
app.use('/api/v1/admin', auditMutations({ onlyRoles: ['admin'] }));
app.use('/api/v1/owner/payouts', auditMutations());
app.use('/api/v1/owner/bookings', auditMutations());
app.use('/api/v1/owner/staff', auditMutations());
app.use('/api/v1/bookings', auditMutations());

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/venues', venueRoutes);
app.use('/api/v1/ads', adsRoutes);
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
app.use('/api/v1/owner/staff', ownerStaffRoutes);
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
app.use('/api/v1/admin/review-reports', adminReviewReportRoutes);
app.use('/api/v1/admin/payment-reviews', adminPaymentReviewRoutes);
app.use('/api/v1/admin/platform-config', adminPlatformConfigRoutes);
app.use('/api/v1/admin/audit-logs', adminAuditLogRoutes);
app.use('/api/v1/admin/systems-status', adminSystemsStatusRoutes);

app.use(errorHandler);

async function bootstrap() {
  installProcessHandlers();
  await connectDB();
  await verifyCloudinaryConfig();

  registerPaymentExpiryJob();
  registerWeeklyStatsJob();
  registerAutoSlotGeneratorJob();

  httpServer.listen(Number(env.PORT), () => {
    logger.info('Eturf API listening', { port: env.PORT, env: env.NODE_ENV });
  });
}

if (process.env.VERCEL !== '1') {
  bootstrap();
}

export { app, io };
export default app;
