'use strict';

const nodemailer = require('nodemailer');

function getMailConfig() {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM, APP_URL } = process.env;
  const port = Number(process.env.SMTP_PORT || 587);
  if (
    !SMTP_HOST ||
    !SMTP_USER ||
    !SMTP_PASS ||
    !SMTP_FROM ||
    !APP_URL ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    return null;
  }

  let appUrl;
  try {
    appUrl = new URL(APP_URL);
  } catch {
    return null;
  }
  const isLocalHttp =
    appUrl.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '::1', '[::1]'].includes(appUrl.hostname);
  if (
    (appUrl.protocol !== 'https:' && !isLocalHttp) ||
    appUrl.username ||
    appUrl.password ||
    appUrl.search ||
    appUrl.hash
  ) {
    return null;
  }

  return {
    host: SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE === 'true',
    user: SMTP_USER,
    password: SMTP_PASS,
    from: SMTP_FROM,
    appUrl: APP_URL.replace(/\/+$/, ''),
  };
}

function isMailConfigured() {
  return Boolean(getMailConfig());
}

async function sendPasswordResetEmail(email, token) {
  const config = getMailConfig();
  if (!config) {
    const error = new Error('Password reset email is not configured.');
    error.code = 'PASSWORD_RESET_UNAVAILABLE';
    error.status = 503;
    throw error;
  }

  const resetUrl = new URL(`${config.appUrl}/reset-password`);
  resetUrl.searchParams.set('token', token);
  try {
    const transport = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: { user: config.user, pass: config.password },
    });
    await transport.sendMail({
      from: config.from,
      to: email,
      subject: 'Reset your Offline Ai password',
      text: `Use this link within one hour to reset your Offline Ai password: ${resetUrl}`,
      html: `<p>Use this link within one hour to reset your Offline Ai password:</p><p><a href="${resetUrl}">Reset password</a></p>`,
    });
  } catch {
    const error = new Error('Unable to send the password reset email.');
    error.code = 'PASSWORD_RESET_DELIVERY_FAILED';
    error.status = 503;
    throw error;
  }
}

module.exports = { isMailConfigured, sendPasswordResetEmail };
