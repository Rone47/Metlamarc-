import 'server-only'
import nodemailer from 'nodemailer'

// Optional outgoing email (password reset, email confirmation).
// Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM.
export const emailConfigured = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM)

export async function sendEmail(to: string, subject: string, text: string) {
  if (!emailConfigured()) return false
  const port = Number(process.env.SMTP_PORT || 587)
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  })
  await transport.sendMail({ from: process.env.SMTP_FROM, to, subject, text })
  return true
}
