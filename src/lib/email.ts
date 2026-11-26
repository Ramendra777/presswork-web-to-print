import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { getDb } from "@/db";

export interface SendEmailInput {
  recipientEmail: string;
  recipientName: string;
  subject: string;
  bodyText: string;
  eventType:
    | "ORDER_CREATED"
    | "PROOF_READY"
    | "PROOF_APPROVED"
    | "CHANGES_REQUESTED"
    | "STAGE_UPDATED"
    | "ORDER_COMPLETED";
  orderId?: string | null;
}

/**
 * Dispatches transactional email notifications via SMTP when configured (SMTP_HOST/USER/PASS)
 * and always persists a structured audit record in `email_logs` for observability.
 */
export async function sendNotificationEmail(input: SendEmailInput): Promise<void> {
  let deliveryStatus = "LOGGED";

  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (host && user && pass) {
    try {
      const transporter = nodemailer.createTransport({
        host,
        port: Number(process.env.SMTP_PORT || 587),
        secure: Number(process.env.SMTP_PORT || 587) === 465,
        auth: { user, pass },
      });

      await transporter.sendMail({
        from: process.env.EMAIL_FROM || "PRESSWORK Production <production@presswork.io>",
        to: `${input.recipientName} <${input.recipientEmail}>`,
        subject: input.subject,
        text: input.bodyText,
      });
      deliveryStatus = "SENT_SMTP";
    } catch (err) {
      console.error("[PRESSWORK Email] SMTP send failed, falling back to outbox log:", err);
      deliveryStatus = "SMTP_FALLBACK_LOGGED";
    }
  }

  const db = await getDb();
  await db.run(
    `INSERT INTO email_logs (id, recipient_email, recipient_name, subject, body_text, event_type, order_id, delivery_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    crypto.randomUUID(),
    input.recipientEmail,
    input.recipientName,
    input.subject,
    input.bodyText,
    input.eventType,
    input.orderId ?? null,
    deliveryStatus
  );
}
