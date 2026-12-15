import nodemailer, { type Mail } from 'nodemailer';
import { env } from '../config/env';
import { BookingReceiptEmailData, getBookingReceiptEmailTemplate, getOtpEmailTemplate } from '../utils/emailTemplates';
import { logger } from '../utils/logger';

class EmailService {
  private transporter: Mail | null = null;

  constructor() {
    this.initializeTransporter();
  }

  private initializeTransporter() {
    if (env.SMTP_USER && env.SMTP_PASS) {
      logger.info('email: SMTP configured, initializing transport');
      this.transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: parseInt(env.SMTP_PORT, 10),
        secure: env.SMTP_PORT === '465', // True for port 465, false for port 587
        auth: {
          user: env.SMTP_USER,
          pass: env.SMTP_PASS,
        },
      });
    } else {
      logger.warn('email: SMTP_USER and SMTP_PASS are not configured; emails will not be sent');
    }
  }

  /**
   * Sends a verification email containing the OTP to the user.
   * Falls back to logging to console if SMTP is not configured.
   */
  async sendVerificationOtp(email: string, otp: string): Promise<boolean> {
    const lowercaseEmail = email.toLowerCase();
    const htmlContent = getOtpEmailTemplate(otp);

    if (!this.transporter) {
      // Local development convenience only. The code is NEVER logged in test/production,
      // and never when SMTP is configured (logs are not a safe place for credentials).
      if (env.NODE_ENV === 'development') {
        console.log(`[DEV ONLY] SMTP not configured; OTP for ${lowercaseEmail}: ${otp}`);
      } else {
        logger.error('email: SMTP is not configured; verification email was not sent');
      }
      return false;
    }

    const fromAddress = env.SMTP_FROM || `"Eturf BD" <${env.SMTP_USER}>`;

    try {
      await this.transporter.sendMail({
        from: fromAddress,
        to: lowercaseEmail,
        subject: 'Verify Your Email Address - Eturf BD',
        html: htmlContent,
      });
      logger.info('email: verification email sent');
      return true;
    } catch (error) {
      logger.error('email: failed to send verification email', { err: error });
      return false;
    }
  }

  async sendBookingReceipt(email: string, receipt: BookingReceiptEmailData): Promise<boolean> {
    const lowercaseEmail = email.trim().toLowerCase();
    if (!this.transporter) {
      logger.warn('email: SMTP not configured; booking receipt skipped', { bookingRef: receipt.bookingRef });
      return false;
    }

    try {
      await this.transporter.sendMail({
        from: env.SMTP_FROM || `"Eturf BD" <${env.SMTP_USER}>`,
        to: lowercaseEmail,
        subject: `Booking receipt ${receipt.bookingRef} - Eturf`,
        html: getBookingReceiptEmailTemplate(receipt),
      });
      logger.info('email: booking receipt sent', { bookingRef: receipt.bookingRef });
      return true;
    } catch (error) {
      logger.error('email: failed to send booking receipt', { bookingRef: receipt.bookingRef, err: error });
      return false;
    }
  }
}

export const emailService = new EmailService();
