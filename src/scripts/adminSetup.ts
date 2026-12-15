/**
 * Create or enrol an ADMIN account with an authenticator-app second factor.
 *
 *   npm run admin:setup -- --email you@example.com [--name "Your Name"] [--promote]
 *
 * - Requires server access (MONGODB_URI + TOTP_ENCRYPTION_KEY in the environment). This is the
 *   ONLY way to create an admin: the API cannot.
 * - If the email does not exist, an admin is created. If it exists as a non-admin, nothing
 *   changes unless you pass --promote.
 * - Running it again REPLACES the authenticator (use it to recover a lost phone). It also clears
 *   any 2FA lockout.
 * - The secret is printed once on this terminal. Add it to an authenticator app straight away.
 */
import crypto from 'crypto';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { User } from '../models/User.model';
import { encryptTotpSecret, generateTotpSecret, isTotpConfigured, otpauthUri } from '../services/totp.service';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function referralCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pick = (n: number) => Array.from({ length: n }, () => chars[crypto.randomInt(chars.length)]).join('');
  return `PITCH-${pick(4)}-${pick(2)}`;
}

async function main() {
  const email = arg('email')?.toLowerCase().trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Usage: npm run admin:setup -- --email you@example.com [--name "Your Name"] [--promote]');
  }
  if (!isTotpConfigured()) {
    throw new Error('TOTP_ENCRYPTION_KEY is not set. Generate one: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"');
  }

  await mongoose.connect(env.MONGODB_URI);
  try {
    let user = await User.findOne({ email });
    if (!user) {
      user = await User.create({
        email,
        name: arg('name') ?? email.split('@')[0],
        role: 'admin',
        referralCode: referralCode(),
        isVerified: true,
        status: 'active',
      });
      console.log(`Created admin account ${email}`);
    } else if (user.role !== 'admin') {
      if (!process.argv.includes('--promote')) {
        throw new Error(`${email} already exists as "${user.role}". Re-run with --promote to make it an admin.`);
      }
      user.role = 'admin';
      user.status = 'active';
      await user.save();
      console.log(`Promoted ${email} to admin`);
    }

    const secret = generateTotpSecret();
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          adminTotp: {
            secretEnc: encryptTotpSecret(secret),
            enrolledAt: new Date(),
            lastUsedStep: 0,
            failedAttempts: 0,
          },
        },
      }
    );

    console.log('\nTwo-factor enrolled. Add this to your authenticator app NOW (it will not be shown again):\n');
    console.log(`  Secret (manual entry): ${secret}`);
    console.log(`  otpauth URI:           ${otpauthUri(email, secret)}\n`);
    console.log('Sign in with your email code, then the 6-digit code from the app.');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error(`\n${err.message}`);
  process.exit(1);
});
