import { Request, Response, NextFunction } from 'express';
import prisma from '../config/db.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { signAuthToken } from '../utils/jwt.js';
import {
  createPasswordResetOtp,
  verifyPasswordResetOtp,
  isPasswordResetVerified,
  clearPasswordResetOtp,
} from '../utils/otp.js';
import { sendPasswordResetOtpEmail } from '../utils/mailer.js';
import { verifyTurnstileToken } from '../utils/turnstile.js';
import type {
  RegisterInput,
  LoginInput,
  ForgotPasswordInput,
  VerifyOtpInput,
  ResetPasswordInput,
} from '../validations/auth.validation.js';

// Whitelist of `User` columns safe to return to the client.
// Never select `passwordHash` when returning user objects from auth endpoints.
const PUBLIC_USER_SELECT = {
  id: true,
  username: true,
  email: true,
  displayName: true,
  bio: true,
  avatarUrl: true,
  createdAt: true,
  updatedAt: true,
} as const;

/*!
* @brief `POST /api/auth/register` — Create a new user account and issue an initial JWT
*
* Input is pre-validated by `validateBody(registerSchema)`.
* Checks case-insensitive uniqueness on both `username` and `email` before inserting,
* hashes the password with bcrypt (12 rounds), and returns `201 Created` with `{ token, user }`.
*/
export async function register(
    request: Request<unknown, unknown, RegisterInput>,
    response: Response,
    next: NextFunction
): Promise<void> {
  try {
    const { username, email, password, displayName, turnstileToken } = request.body;

    // Verify Cloudflare Turnstile challenge before touching the database
    const isHuman = await verifyTurnstileToken(turnstileToken, request.ip);
    if (!isHuman) {
      response.status(400).json({
        error: 'Bot verification failed. Please complete the challenge and try again.',
      });
      return;
    }

    // Case-insensitive lookup so "Alice" and "alice" cannot register two separate accounts
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { username: { equals: username, mode: 'insensitive' } },
          { email: { equals: email, mode: 'insensitive' } },
        ],
      },
      select: { username: true, email: true },
    });

    if (existingUser) {
      const isEmailConflict =
          existingUser.email.toLowerCase() === email.toLowerCase();

      // Return `field` alongside `error` so `AuthModal` can highlight the exact input box
      response.status(409).json({
        error: isEmailConflict
            ? 'Email is already registered'
            : 'Username is already taken',
        field: isEmailConflict ? 'email' : 'username',
      });
      return;
    }

    const passwordHash = await hashPassword(password);

    const user = await prisma.user.create({
      data: {
        username,
        email,
        passwordHash,
        displayName: displayName || username, // Default display name to username when omitted
      },
      select: PUBLIC_USER_SELECT,
    });

    const token = signAuthToken({
      sub: user.id,
      username: user.username,
    });

    response.status(201).json({
      token,
      user,
    });
  } catch (error) {
    next(error); // Forward unexpected DB errors to the global Express error handler
  }
}

/*!
* @brief `POST /api/auth/login` — Authenticate using email or username + password
*
* Input is pre-validated by `validateBody(loginSchema)`.
* NOTE: Both "user not found" and "wrong password" return the exact same generic
* `401 Invalid credentials` response to prevent attackers from enumerating valid accounts.
*/
export async function login(
    request: Request<unknown, unknown, LoginInput>,
    response: Response,
    next: NextFunction
): Promise<void> {
  try {
    const { identifier, password } = request.body;

    // Allow users to sign in with either their email address or their handle
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: { equals: identifier, mode: 'insensitive' } },
          { username: { equals: identifier, mode: 'insensitive' } },
        ],
      },
    });

    if (!user) {
      response.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    const isPasswordValid = await verifyPassword(password, user.passwordHash);

    if (!isPasswordValid) {
      response.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    const token = signAuthToken({
      sub: user.id,
      username: user.username,
    });

    // Manually pick public fields since `user` above included `passwordHash` for verification
    response.status(200).json({
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        displayName: user.displayName,
        bio: user.bio,
        avatarUrl: user.avatarUrl,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
    });
  } catch (error) {
    next(error);
  }
}

/*!
* @brief `GET /api/auth/me` — Return the currently authenticated user
*
* Protected by `requireAuth`, which already verified the JWT and hydrated `request.user`.
*/
export function getMe(request: Request, response: Response): void {
  response.status(200).json({ user: request.user });
}

/*!
* @brief `POST /api/auth/forgot-password` — Step 1: issue a 5-minute 6-digit OTP
*
* Always responds with `200 OK` and a generic message whether or not the email exists,
* so this endpoint cannot be abused to probe registered email addresses.
*/
export async function forgotPassword(
  request: Request<unknown, unknown, ForgotPasswordInput>,
  response: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { email } = request.body;

    const user = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { email: true },
    });

    if (user) {
      const otp = createPasswordResetOtp(user.email); // Stored hashed in memory (5m TTL, 3 tries)
      await sendPasswordResetOtpEmail(user.email, otp); // Emails via SMTP or logs to console in dev
    }

    response.status(200).json({
      message: 'If an account with that email exists, a 6-digit code has been sent.',
    });
  } catch (error) {
    next(error);
  }
}

/*!
* @brief `POST /api/auth/verify-otp` — Step 2: check the 6-digit OTP within 3 attempts
*
* On success, marks the OTP record as verified so `resetPassword` will accept the new password.
* On failure, reports `attemptsLeft` so the UI knows when to force requesting a fresh code.
*/
export function verifyResetOtp(
  request: Request<unknown, unknown, VerifyOtpInput>,
  response: Response
): void {
  const { email, otp } = request.body;
  const result = verifyPasswordResetOtp(email, otp);

  if (result.ok) {
    response.status(200).json({ message: 'OTP verified. You may now set a new password.' });
    return;
  }

  if (result.reason === 'max_attempts') {
    response.status(400).json({
      error: 'Too many failed attempts. Please request a new code.',
      attemptsLeft: 0, // Signals `AuthModal` to bounce the user back to Step 1
    });
    return;
  }

  if (result.reason === 'invalid') {
    const left = result.attemptsLeft ?? 0;
    response.status(400).json({
      error: `Invalid code. ${left} ${left === 1 ? 'attempt' : 'attempts'} remaining.`,
      attemptsLeft: left,
    });
    return;
  }

  // Covers both `'missing'` and `'expired'` with one clear message
  response.status(400).json({
    error: 'Code is invalid or has expired. Please request a new one.',
  });
}

/*!
* @brief `POST /api/auth/reset-password` — Step 3: overwrite password after OTP verification
*
* Refuses the request unless `verifyResetOtp` succeeded within the 5-minute OTP window.
* Clears the OTP record immediately after updating `User.passwordHash` so it cannot be reused.
*/
export async function resetPassword(
  request: Request<unknown, unknown, ResetPasswordInput>,
  response: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { email, newPassword } = request.body;

    if (!isPasswordResetVerified(email)) {
      response.status(400).json({
        error: 'Please verify your OTP first or request a new code.',
      });
      return;
    }

    const user = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id: true, email: true },
    });

    if (!user) {
      clearPasswordResetOtp(email); // Defensive cleanup in case account was deleted mid-flow
      response.status(404).json({ error: 'Account not found' });
      return;
    }

    const passwordHash = await hashPassword(newPassword);

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    clearPasswordResetOtp(user.email); // One-time use: burn the verified OTP right away

    response.status(200).json({
      message: 'Password updated successfully. You can now log in.',
    });
  } catch (error) {
    next(error);
  }
}
