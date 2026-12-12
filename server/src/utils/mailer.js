/* Optional email sending (password reset) through ANY SMTP provider:
   Gmail (app password), Resend, Brevo, Mailgun, Outlook ... configured by env vars.
   If SMTP is not configured the app works exactly as before (admin resets passwords). */
const nodemailer = require('nodemailer');

const emailEnabled = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

let transporter = null;
function getTransport() {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT) || 587;
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,                 // 465 = implicit TLS, 587 = STARTTLS
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000,   // never hang a serverless function
    });
  }
  return transporter;
}

async function sendMail({ to, subject, text, html }) {
  const from = process.env.MAIL_FROM || `"DDU-IT Invigilation System" <${process.env.SMTP_USER}>`;
  return getTransport().sendMail({ from, to, subject, text, html });
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function resetEmail(name, link) {
  const text = `Hello ${name},\n\nWe received a request to reset your password for the DDU-IT Invigilation System.\n` +
    `Open this link within 1 hour to choose a new password:\n\n${link}\n\n` +
    `If you did not ask for this, ignore this email - your password stays the same.`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#18233d">
    <div style="background:#0b3d91;color:#fff;padding:18px 22px;border-radius:12px 12px 0 0;font-weight:700">DDU-IT Invigilation System</div>
    <div style="border:1px solid #e1e8f3;border-top:0;padding:22px;border-radius:0 0 12px 12px">
      <p>Hello <b>${esc(name)}</b>,</p>
      <p>We received a request to reset your password. Click the button below within <b>1 hour</b> to choose a new one.</p>
      <p style="text-align:center;margin:26px 0"><a href="${esc(link)}" style="background:#0b3d91;color:#fff;text-decoration:none;padding:12px 22px;border-radius:9px;font-weight:700">Reset my password</a></p>
      <p style="font-size:12px;color:#61708c">Button not working? Copy this link:<br>${esc(link)}</p>
      <p style="font-size:12px;color:#61708c">If you did not request this, ignore this email - your password stays the same.</p>
    </div></div>`;
  return { subject: 'Reset your password - DDU-IT Invigilation System', text, html };
}

module.exports = { emailEnabled, sendMail, resetEmail };
