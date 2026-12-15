import app from '../src/app';
import { connectDB } from '../src/config/database';
import { logger } from '../src/utils/logger';
import { captureException } from '../src/utils/monitoring';

export default async function handler(req: any, res: any) {
  try {
    await connectDB();
    return app(req, res);
  } catch (error: any) {
    logger.error('serverless invocation failed', { err: error });
    captureException(error, { kind: 'serverless-invocation' });
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Internal Server Error',
        // Detail stays in the log: a failed database connection must not describe the deployment to clients.
        message: 'Service temporarily unavailable',
      });
    }
  }
}

