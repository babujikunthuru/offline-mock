'use strict';

const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const request = require('supertest');

const app = require('../server').app;
const logger = require('../utils/logger');
const mailService = require('../services/mailService');
const User = require('../models/User');

const mailEnvironment = {
  SMTP_HOST: 'smtp.example.test',
  SMTP_PORT: '587',
  SMTP_SECURE: 'false',
  SMTP_USER: 'mailer',
  SMTP_PASS: 'test-password',
  SMTP_FROM: 'Offline Ai <no-reply@example.test>',
  APP_URL: 'http://localhost:5173',
};
const originalMailEnvironment = {};
const originalJwtSecret = process.env.JWT_SECRET;

beforeEach(() => {
  jest.restoreAllMocks();
  for (const [key, value] of Object.entries(mailEnvironment)) {
    originalMailEnvironment[key] = process.env[key];
    process.env[key] = value;
  }
  process.env.JWT_SECRET = 'password-reset-test-secret';
});

afterEach(() => {
  for (const key of Object.keys(mailEnvironment)) {
    if (originalMailEnvironment[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = originalMailEnvironment[key];
    }
  }
  if (originalJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = originalJwtSecret;
  }
});

test('forgot password stores only a hashed, expiring token and emails the raw token', async () => {
  let savedToken;
  const user = {
    email: 'student@example.test',
    save: jest.fn().mockResolvedValue(undefined),
  };
  jest.spyOn(User, 'findOne').mockResolvedValue(user);
  jest.spyOn(mailService, 'sendPasswordResetEmail').mockImplementation(async (email, token) => {
    expect(email).toBe(user.email);
    savedToken = token;
  });

  const response = await request(app)
    .post('/api/auth/forgot-password')
    .send({ email: user.email });

  expect(response.status).toBe(200);
  expect(response.body.data.message).toMatch(/if an account exists/i);
  expect(savedToken).toMatch(/^[a-f\d]{64}$/i);
  expect(user.passwordResetTokenHash).toBe(
    crypto.createHash('sha256').update(savedToken).digest('hex'),
  );
  expect(user.passwordResetTokenHash).not.toBe(savedToken);
  expect(user.passwordResetExpiresAt.getTime()).toBeGreaterThan(Date.now());
  expect(JSON.stringify(response.body)).not.toContain(savedToken);
});

test('forgot password returns the same response when the email is not registered', async () => {
  jest.spyOn(User, 'findOne').mockResolvedValue(null);
  const sendEmail = jest.spyOn(mailService, 'sendPasswordResetEmail');

  const response = await request(app)
    .post('/api/auth/forgot-password')
    .send({ email: 'unknown@example.test' });

  expect(response.status).toBe(200);
  expect(response.body.data.message).toMatch(/if an account exists/i);
  expect(sendEmail).not.toHaveBeenCalled();
});

test('forgot password reports missing SMTP configuration without looking up the account', async () => {
  delete process.env.SMTP_HOST;
  const findUser = jest.spyOn(User, 'findOne');

  const response = await request(app)
    .post('/api/auth/forgot-password')
    .send({ email: 'student@example.test' });

  expect(response.status).toBe(503);
  expect(response.body.error.code).toBe('PASSWORD_RESET_UNAVAILABLE');
  expect(findUser).not.toHaveBeenCalled();
});

test('password reset refuses to generate links to insecure non-local URLs', () => {
  process.env.APP_URL = 'http://talkready.example';
  expect(mailService.isMailConfigured()).toBe(false);
});

test('email delivery failures stay generic and do not leave a usable token', async () => {
  const user = {
    email: 'student@example.test',
    save: jest.fn().mockResolvedValue(undefined),
  };
  jest.spyOn(User, 'findOne').mockResolvedValue(user);
  jest.spyOn(mailService, 'sendPasswordResetEmail').mockRejectedValue(new Error('SMTP failure'));
  jest.spyOn(logger, 'warn').mockImplementation(() => {});

  const response = await request(app)
    .post('/api/auth/forgot-password')
    .send({ email: user.email });

  expect(response.status).toBe(200);
  expect(response.body.data.message).toMatch(/if an account exists/i);
  expect(user.passwordResetTokenHash).toBeUndefined();
  expect(user.passwordResetExpiresAt).toBeUndefined();
  expect(user.save).toHaveBeenCalledTimes(2);
  expect(logger.warn).toHaveBeenCalled();
});

test('reset password hashes the new password and atomically consumes the token', async () => {
  const token = 'ab'.repeat(32);
  const findAndUpdate = jest.spyOn(User, 'findOneAndUpdate').mockResolvedValue({ _id: 'user-id' });

  const response = await request(app)
    .post('/api/auth/reset-password')
    .send({ token, password: 'a-new-strong-password' });

  expect(response.status).toBe(200);
  const [filter, update] = findAndUpdate.mock.calls[0];
  expect(filter.passwordResetTokenHash).toBe(
    crypto.createHash('sha256').update(token).digest('hex'),
  );
  expect(filter.passwordResetExpiresAt.$gt).toBeInstanceOf(Date);
  expect(await bcrypt.compare('a-new-strong-password', update.$set.passwordHash)).toBe(true);
  expect(update.$unset).toEqual({
    passwordResetTokenHash: 1,
    passwordResetExpiresAt: 1,
  });
  expect(update.$inc).toEqual({ authVersion: 1 });
});

test('resetting a password invalidates previously-issued sessions', async () => {
  const userId = new mongoose.Types.ObjectId().toString();
  jest.spyOn(User, 'findById').mockResolvedValue({
    _id: userId,
    authVersion: 1,
  });
  const token = jwt.sign(
    { id: userId, role: 'student', authVersion: 0 },
    process.env.JWT_SECRET,
  );

  const response = await request(app)
    .get('/api/auth/me')
    .set('Authorization', `Bearer ${token}`);

  expect(response.status).toBe(401);
  expect(response.body.error.code).toBe('AUTH_REQUIRED');
});

test('reset password rejects an expired or previously consumed token', async () => {
  jest.spyOn(User, 'findOneAndUpdate').mockResolvedValue(null);

  const response = await request(app)
    .post('/api/auth/reset-password')
    .send({ token: 'cd'.repeat(32), password: 'a-new-strong-password' });

  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe('INVALID_RESET_TOKEN');
});
