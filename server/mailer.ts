import nodemailer from 'nodemailer';

export interface OtpDispatchResult {
  deliveryMode: 'smtp' | 'preview';
  previewCode?: string;
}

export async function dispatchOtpEmail(
  recipientEmail: string,
  otpCode: string,
  purpose: 'signin' | 'signup',
): Promise<OtpDispatchResult> {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const from = process.env.SMTP_FROM?.trim() || 'MediVault AI <no-reply@medivault.local>';

  if (host && user && pass) {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });

    const subject =
      purpose === 'signup'
        ? 'MediVault AI — Verify Your Email to Create Your Account'
        : 'MediVault AI — Your One-Time Sign-In Code';

    await transporter.sendMail({
      from,
      to: recipientEmail,
      subject,
      text: `Your MediVault AI 6-digit verification code is: ${otpCode}\n\nThis code expires in 5 minutes. Never share this code with anyone.`,
      html: `
        <div style="font-family: sans-serif; color: #0B1F3A; max-width: 480px; margin: 0 auto; padding: 24px;">
          <h2 style="margin: 0 0 12px;">MediVault AI Verification</h2>
          <p style="margin: 0 0 16px; color: #334155;">Use the 6-digit verification code below to continue:</p>
          <div style="font-size: 28px; font-weight: 700; letter-spacing: 6px; background: #E6F6FC; color: #0B1F3A; padding: 16px; text-align: center; border-radius: 8px;">
            ${otpCode}
          </div>
          <p style="margin: 16px 0 0; font-size: 13px; color: #64748B;">This code expires in 5 minutes. If you did not request it, you may safely ignore this email.</p>
        </div>
      `,
    });

    return { deliveryMode: 'smtp' };
  }

  return {
    deliveryMode: 'preview',
    previewCode: otpCode,
  };
}
