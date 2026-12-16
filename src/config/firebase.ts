import admin from 'firebase-admin';
import fs from 'fs';
import { env } from './env';
import { logger } from '../utils/logger';

function loadServiceAccount(): admin.ServiceAccount | null {
  try {
    if (env.FIREBASE_SERVICE_ACCOUNT_PATH && fs.existsSync(env.FIREBASE_SERVICE_ACCOUNT_PATH)) {
      const raw = fs.readFileSync(env.FIREBASE_SERVICE_ACCOUNT_PATH, 'utf-8');
      return JSON.parse(raw);
    }
    if (env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
      const raw = Buffer.from(env.FIREBASE_SERVICE_ACCOUNT_BASE64, 'base64').toString('utf-8');
      return JSON.parse(raw);
    }
  } catch (err) {
    logger.error('Firebase service account load error', { err });
  }
  return null;
}

if (!admin.apps.length) {
  const sa = loadServiceAccount();
  if (sa) {
    admin.initializeApp({
      credential: admin.credential.cert(sa),
    });
  } else {
    logger.warn('Firebase Admin SDK initialized without service account credential');
    admin.initializeApp();
  }
}

// Firebase is used only for push (FCM). Login is email code + server sessions, not Firebase Auth.
export const messaging = admin.messaging();
