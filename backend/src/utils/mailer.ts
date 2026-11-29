import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { env } from '../config/env';

let cachedTransporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (cachedTransporter) return cachedTransporter;

  if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
    cachedTransporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 20000,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
    return cachedTransporter;
  }

  return null;
}

export interface EmailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Sends an email via SMTP when configured; otherwise falls back to clean formatted console output.
 */
export async function sendMail(to: string, subject: string, text: string, html?: string): Promise<{ success: boolean; messageId?: string }> {
  const htmlBody = html || text.replace(/\n/g, '<br/>');

  if (env.RESEND_API_KEY) {
    try {
      const resendFrom =
        env.SMTP_FROM.includes('@emilycafe.com') || env.SMTP_FROM.includes('@gmail.com')
          ? 'Emily Cafe <onboarding@resend.dev>'
          : env.SMTP_FROM;
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
        },
        body: JSON.stringify({
          from: resendFrom,
          to: [to],
          subject,
          text,
          html: htmlBody,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { id?: string };
        console.log(`[Email Delivered via Resend] To: ${to} | Subject: ${subject} | MessageId: ${data.id}`);
        return { success: true, messageId: data.id };
      }
      const errText = await resp.text();
      console.error(`[Resend Error: fallback] Status ${resp.status}: ${errText}`);
    } catch (err: any) {
      console.error(`[Resend Error: fallback] Failed to send email to ${to}:`, err.message);
    }
  }

  const transporter = getTransporter();

  if (transporter) {
    try {
      const info = await transporter.sendMail({
        from: env.SMTP_FROM,
        to,
        subject,
        text,
        html: htmlBody,
      });
      console.log(`[Email Delivered via SMTP] To: ${to} | Subject: ${subject} | MessageId: ${info.messageId}`);
      return { success: true, messageId: info.messageId };
    } catch (err: any) {
      console.error(`[SMTP Error: primary port ${env.SMTP_PORT}] Failed to send email to ${to}:`, err.message);
      // If port 465 timed out on cloud host, try STARTTLS on port 587 once
      if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && env.SMTP_PORT === 465) {
        try {
          const fallbackTransporter = nodemailer.createTransport({
            host: env.SMTP_HOST,
            port: 587,
            secure: false,
            connectionTimeout: 15000,
            greetingTimeout: 15000,
            socketTimeout: 20000,
            auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
          });
          const info = await fallbackTransporter.sendMail({
            from: env.SMTP_FROM,
            to,
            subject,
            text,
            html: htmlBody,
          });
          console.log(`[Email Delivered via SMTP:587] To: ${to} | Subject: ${subject} | MessageId: ${info.messageId}`);
          return { success: true, messageId: info.messageId };
        } catch (fallbackErr: any) {
          console.error(`[SMTP Error: fallback 587 failed] To: ${to}:`, fallbackErr.message);
        }
      }
    }
  }

  // Console Fallback
  console.log(`
┌──────────────────────── OUTGOING EMAIL NOTIFICATION ────────────────────────┐
│ TO:      ${to.padEnd(66)} │
│ FROM:    ${env.SMTP_FROM.padEnd(66)} │
│ SUBJECT: ${subject.padEnd(66)} │
├─────────────────────────────────────────────────────────────────────────────┤
${text
  .split('\n')
  .map((line) => `│ ${line.slice(0, 75).padEnd(75)} │`)
  .join('\n')}
└─────────────────────────────────────────────────────────────────────────────┘
`);

  return { success: true, messageId: `mock-${Date.now()}` };
}

/**
 * Adapter stub for sending SMS notifications.
 */
export async function sendSms(to: string, message: string): Promise<{ success: boolean; channel: 'SMS'; to: string }> {
  if (env.SMS_GATEWAY_URL && env.SMS_API_KEY) {
    try {
      await fetch(env.SMS_GATEWAY_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.SMS_API_KEY}`,
        },
        body: JSON.stringify({ to, message }),
      });
      console.log(`[SMS Delivered] To: ${to}`);
      return { success: true, channel: 'SMS', to };
    } catch (err: any) {
      console.error(`[SMS Gateway Error] Failed to send to ${to}:`, err.message);
    }
  }

  // Fallback logging
  console.log(`[SMS Channel Stub] To: ${to} | Message: ${message}`);
  return { success: true, channel: 'SMS', to };
}

/**
 * Adapter stub for sending WhatsApp notifications.
 */
export async function sendWhatsApp(to: string, message: string): Promise<{ success: boolean; channel: 'WHATSAPP'; to: string }> {
  if (env.WHATSAPP_API_URL && env.WHATSAPP_TOKEN) {
    try {
      await fetch(env.WHATSAPP_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
        },
        body: JSON.stringify({ to, message }),
      });
      console.log(`[WhatsApp Delivered] To: ${to}`);
      return { success: true, channel: 'WHATSAPP', to };
    } catch (err: any) {
      console.error(`[WhatsApp Gateway Error] Failed to send to ${to}:`, err.message);
    }
  }

  // Fallback logging
  console.log(`[WhatsApp Channel Stub] To: ${to} | Message: ${message}`);
  return { success: true, channel: 'WHATSAPP', to };
}

/**
 * Unified notification channel dispatcher.
 */
export async function sendMultiChannelNotification(params: {
  email?: { to: string; subject: string; text: string; html?: string };
  sms?: { to: string; message: string };
  whatsApp?: { to: string; message: string };
}) {
  const promises: Promise<any>[] = [];

  if (params.email?.to) {
    promises.push(sendMail(params.email.to, params.email.subject, params.email.text, params.email.html));
  }
  if (params.sms?.to) {
    promises.push(sendSms(params.sms.to, params.sms.message));
  }
  if (params.whatsApp?.to) {
    promises.push(sendWhatsApp(params.whatsApp.to, params.whatsApp.message));
  }

  return Promise.allSettled(promises);
}
