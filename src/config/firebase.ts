import admin from 'firebase-admin';
import fs from 'fs';
import { env } from './env';

function loadServiceAccount(): admin.ServiceAccount {
  if (env.FIREBASE_SERVICE_ACCOUNT_PATH) {
    const raw = fs.readFileSync(env.FIREBASE_SERVICE_ACCOUNT_PATH, 'utf-8');
    return JSON.parse(raw);
  }
  if (env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
    const raw = Buffer.from(env.FIREBASE_SERVICE_ACCOUNT_BASE64, 'base64').toString('utf-8');
    return JSON.parse(raw);
  }
  throw new Error('Set FIREBASE_SERVICE_ACCOUNT_PATH or FIREBASE_SERVICE_ACCOUNT_BASE64 in .env');
}

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert(loadServiceAccount()),
  });
}

export const firebaseAdmin = admin;
export const auth = admin.auth();
export const messaging = admin.messaging();
