import app from '../src/app';
import { connectDB } from '../src/config/database';

export default async function handler(req: any, res: any) {
  try {
    await connectDB();
    return app(req, res);
  } catch (error: any) {
    console.error('❌ Serverless invocation error:', error);
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Internal Server Error',
        message: error?.message || 'Serverless function execution failed',
      });
    }
  }
}

