/**
 * Helper to generate a beautiful, responsive HTML email template for OTP verification.
 */
export function getOtpEmailTemplate(otp: string): string {
  const otpDigits = otp.split('');
  const formattedOtp = otpDigits.map(digit => `
    <div style="
      display: inline-block;
      width: 52px;
      height: 60px;
      line-height: 60px;
      text-align: center;
      background-color: #ffffff;
      color: #10b981;
      font-size: 30px;
      font-weight: 800;
      border-radius: 10px;
      margin: 0 5px;
      border: 1.5px solid rgba(16, 185, 129, 0.2);
      box-shadow: 0 2px 8px rgba(16, 185, 129, 0.04);
      font-family: 'Outfit', 'Inter', -apple-system, sans-serif;
    ">${digit}</div>
  `).join('');

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Your One-Time Password</title>
  <!-- Import Premium Google Fonts -->
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Outfit:wght@600;700;800&display=swap" rel="stylesheet">
  <style>
    body {
      margin: 0;
      padding: 0;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      background-color: #f3f4f6;
      color: #1f2937;
      -webkit-font-smoothing: antialiased;
    }
    .wrapper {
      width: 100%;
      table-layout: fixed;
      background-color: #f3f4f6;
      padding: 60px 0;
    }
    .container {
      max-width: 520px;
      margin: 0 auto;
      background-color: #ffffff;
      border-radius: 16px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.03);
      border: 1px solid #e5e7eb;
      overflow: hidden;
      padding: 44px 36px;
      box-sizing: border-box;
    }
    .logo-section {
      text-align: center;
      margin-bottom: 32px;
    }
    .headline {
      text-align: center;
      color: #111827;
      font-family: 'Outfit', 'Inter', sans-serif;
      font-size: 26px;
      font-weight: 700;
      margin: 0 0 8px 0;
      letter-spacing: -0.5px;
    }
    .subheadline {
      text-align: center;
      color: #6b7280;
      font-size: 14px;
      margin: 0 0 32px 0;
    }
    .otp-section {
      text-align: center;
      margin-bottom: 32px;
    }
    .otp-wrapper {
      display: inline-block;
    }
    .expiry-text {
      text-align: center;
      font-size: 13.5px;
      color: #4b5563;
      line-height: 1.5;
      margin: 0 0 32px 0;
    }
    .divider {
      height: 1px;
      background-color: #f3f4f6;
      margin-bottom: 24px;
    }
    .help-text {
      text-align: center;
      font-size: 12.5px;
      color: #9ca3af;
      margin: 0 0 24px 0;
      line-height: 1.5;
    }
    .help-text a {
      color: #9ca3af;
      text-decoration: underline;
      margin: 0 4px;
      font-weight: 500;
    }
    .help-text a:hover {
      color: #10b981;
    }
    .social-section {
      text-align: center;
    }
    .social-link {
      display: inline-block;
      margin: 0 8px;
      text-decoration: none;
    }
    .social-link svg {
      transition: stroke 0.2s ease;
    }
    .social-link:hover svg {
      stroke: #10b981;
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="container">
      
      <!-- Logo Section -->
      <div class="logo-section">
        <!-- Recreated Vector Logo matching Eturf brand exactly -->
        <svg width="150" height="48" viewBox="0 0 140 44" fill="none" xmlns="http://www.w3.org/2000/svg" style="display: inline-block;">
          <!-- E shape -->
          <path d="M10 6h32v9H21v6h18v9H21v6h22v9H10V6z" fill="#0b5e3a"/>
          
          <!-- Swoosh 1 -->
          <path d="M6 38C12 24 25 18 42 17C25 20 14 28 8 38Z" fill="#10B981"/>
          <!-- Swoosh 2 -->
          <path d="M6 34C14 22 28 17 42 17C28 19 18 26 11 34Z" fill="#10B981"/>
          
          <!-- Soccer Ball -->
          <circle cx="42" cy="17" r="8" fill="#FFFFFF" stroke="#0b5e3a" stroke-width="1.8"/>
          <!-- Ball panel marks -->
          <path d="M38 14L40 15.5M46 14L44 15.5M42 22L42 19.5M36.5 18L39 17M47.5 18L45 17" stroke="#0b5e3a" stroke-width="0.8" fill="none"/>
          
          <!-- turf text -->
          <text x="56" y="38" fill="#0b5e3a" font-family="'Outfit', 'Inter', sans-serif" font-size="30" font-weight="800" letter-spacing="-0.5px">turf</text>
        </svg>
      </div>
      
      <!-- Headline -->
      <h1 class="headline">Your one time password!</h1>
      
      <!-- Subheadline -->
      <p class="subheadline">Your OTP signing up on Eturf</p>
      
      <!-- OTP Boxes -->
      <div class="otp-section">
        <div class="otp-wrapper">
          ${formattedOtp}
        </div>
      </div>
      
      <!-- Expiration Text -->
      <p class="expiry-text">
        This OTP is valid for 5 minutes. Please do not share this OTP with anyone.
      </p>
      
      <div class="divider"></div>
      
      <!-- Reach out links -->
      <p class="help-text">
        If you have any questions, feel free to reach out on 
        <br>
        <a href="mailto:support@eturfbd.com">Mail</a> &bull; 
        <a href="tel:+8801700000000">Phone</a> &bull; 
        <a href="https://slack.com">Slack</a> &bull; 
        <a href="https://discord.com">Discord</a>
      </p>
      
      <!-- Social Media Icons -->
      <div class="social-section">
        <!-- Facebook -->
        <a class="social-link" href="https://facebook.com" target="_blank">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"></path>
          </svg>
        </a>
        <!-- Instagram -->
        <a class="social-link" href="https://instagram.com" target="_blank">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect>
            <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path>
            <line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line>
          </svg>
        </a>
        <!-- LinkedIn -->
        <a class="social-link" href="https://linkedin.com" target="_blank">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"></path>
            <rect x="2" y="9" width="4" height="12"></rect>
            <circle cx="4" cy="4" r="2"></circle>
          </svg>
        </a>
        <!-- YouTube -->
        <a class="social-link" href="https://youtube.com" target="_blank">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z"></path>
            <polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02"></polygon>
          </svg>
        </a>
        <!-- X (Twitter) -->
        <a class="social-link" href="https://x.com" target="_blank">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 4l11.733 16h4.267l-11.733 -16z M4 20l6.768 -6.768 M20 4l-6.768 6.768"></path>
          </svg>
        </a>
      </div>

    </div>
  </div>
</body>
</html>
  `;
}

export interface BookingReceiptEmailData {
  playerName: string;
  bookingRef: string;
  venueName: string;
  venueAddress: string;
  pitchName: string;
  date: string;
  startTime: string;
  endTime: string;
  totalAmount: number;
  /** Paid online now; defaults to the total. With a half-payment venue the rest is paid in cash at the ground. */
  amountPaid?: number;
  balanceDue?: number;
  paymentMethod: string;
  paymentRef?: string;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });
}

export function getBookingReceiptEmailTemplate(receipt: BookingReceiptEmailData): string {
  const rows = [
    ['Booking reference', receipt.bookingRef],
    ['Ground', receipt.venueName],
    ['Address', receipt.venueAddress],
    ['Pitch', receipt.pitchName],
    ['Date', receipt.date],
    ['Time', `${receipt.startTime} – ${receipt.endTime}`],
    ['Payment method', receipt.paymentMethod],
    ...(receipt.paymentRef ? [['Payment reference', receipt.paymentRef]] : []),
    ...(receipt.balanceDue && receipt.balanceDue > 0 ? [['Booking total', `BDT ${receipt.totalAmount.toLocaleString('en-BD')}`], ['Pay in cash at the ground', `BDT ${receipt.balanceDue.toLocaleString('en-BD')}`]] : []),
  ];

  const details = rows.map(([label, value]) => `
    <tr>
      <td style="padding:10px 0;color:#6b7280;border-bottom:1px solid #e5e7eb">${escapeHtml(label)}</td>
      <td style="padding:10px 0;color:#111827;text-align:right;border-bottom:1px solid #e5e7eb">${escapeHtml(value)}</td>
    </tr>
  `).join('');

  return `
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Booking receipt - Eturf</title></head>
<body style="margin:0;padding:24px;background:#f3f4f6;color:#111827;font-family:Arial,sans-serif">
  <main style="max-width:560px;margin:0 auto;padding:32px;background:#fff;border-radius:12px">
    <h1 style="margin:0 0 8px;color:#0b5e3a">Booking confirmed</h1>
    <p style="margin:0 0 24px;color:#4b5563">Hi ${escapeHtml(receipt.playerName)}, here's your Eturf receipt.</p>
    <table style="width:100%;border-collapse:collapse">${details}</table>
    <p style="margin:24px 0 0;padding-top:16px;border-top:2px solid #0b5e3a;font-size:18px;font-weight:bold">
      Paid online <span style="float:right">BDT ${(receipt.amountPaid ?? receipt.totalAmount).toLocaleString('en-BD')}</span>
    </p>
  </main>
</body>
</html>`;
}
