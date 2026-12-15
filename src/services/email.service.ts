import nodemailer from 'nodemailer';
import { env } from '../config/env';
import { BookingReceiptEmailData, getBookingReceiptEmailTemplate, getOtpEmailTemplate } from '../utils/emailTemplates';

class EmailService {
  private transporter: nodemailer.Transporter | null = null;

  constructor() {
    this.initializeTransporter();
  }

  private initializeTransporter() {
    if (env.SMTP_USER && env.SMTP_PASS) {
      console.log('✉️ [EMAIL SERVICE] SMTP user and password detected. Initializing SMTP transport...');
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
      console.log('⚠️ [EMAIL SERVICE] SMTP_USER and SMTP_PASS are not configured. Email service will run in console-fallback mode.');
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
        console.error('[EMAIL SERVICE] SMTP is not configured; verification email was not sent.');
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
      console.log(`✉️ [EMAIL SERVICE] Verification email successfully sent to ${lowercaseEmail}`);
      return true;
    } catch (error) {
      console.error(`❌ [EMAIL SERVICE] Failed to send email to ${lowercaseEmail}:`, error);
      return false;
    }
  }

  async sendBookingReceipt(email: string, receipt: BookingReceiptEmailData): Promise<boolean> {
    const lowercaseEmail = email.trim().toLowerCase();
    if (!this.transporter) {
      console.warn(`⚠️ [EMAIL SERVICE] SMTP not configured. Skipped booking receipt for ${lowercaseEmail}.`);
      return false;
    }

    try {
      await this.transporter.sendMail({
        from: env.SMTP_FROM || `"Eturf BD" <${env.SMTP_USER}>`,
        to: lowercaseEmail,
        subject: `Booking receipt ${receipt.bookingRef} - Eturf`,
        html: getBookingReceiptEmailTemplate(receipt),
      });
      console.log(`✉️ [EMAIL SERVICE] Booking receipt sent to ${lowercaseEmail} (${receipt.bookingRef})`);
      return true;
    } catch (error) {
      console.error(`❌ [EMAIL SERVICE] Failed to send booking receipt to ${lowercaseEmail}:`, error);
      return false;
    }
  }
}

export const emailService = new EmailService();
