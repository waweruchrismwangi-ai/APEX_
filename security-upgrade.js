import crypto from 'node:crypto';
import { promisify } from 'node:util';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';

const scryptAsync = promisify(crypto.scrypt);
const router = express.Router();

const PEPPER = process.env.PASSWORD_PEPPER || process.env.SESSION_SECRET || '';
const ADMIN_PATH = process.env.ADMIN_ROUTE_PREFIX || '/ops-control-9x7k';

const BLOCKED_PASSWORDS = new Set([
  'password123', 'password123!', 'admin12345', 'qwerty12345',
  '1234567890', 'welcome123', 'letmein123', 'apex123456'
]);

/* --------------------------------------------------------------------------
   1. ENHANCED PASSWORD HASHING (32-BYTE SALT + HMAC PEPPER + SCRYPT N=32768)
   -------------------------------------------------------------------------- */
export async function hashPasswordEnhanced(password, salt = crypto.randomBytes(32).toString('hex')) {
  // Pre-hash with server-side secret pepper so database dumps alone cannot be cracked offline
  const peppered = crypto.createHmac('sha256', PEPPER).update(password).digest();
  const derived = await scryptAsync(peppered, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return { salt, hash: `v2:${derived.toString('hex')}` };
}

export async function verifyPasswordEnhanced(password, salt, storedHash) {
  if (!salt || !storedHash) return false;

  // Support v2 peppered high-cost hashes
  if (storedHash.startsWith('v2:')) {
    const { hash } = await hashPasswordEnhanced(password, salt);
    const a = Buffer.from(hash, 'utf8');
    const b = Buffer.from(storedHash, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  // Backward compatibility for legacy v1 hashes (auto-upgraded on login)
  const legacyDerived = await scryptAsync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  const a = Buffer.from(legacyDerived.toString('hex'), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const strongPasswordSchema = z.string()
  .min(10, 'Password must be at least 10 characters long.')
  .max(128, 'Password must be at most 128 characters.')
  .refine(pw => /[A-Z]/.test(pw), 'Include at least one uppercase letter.')
  .refine(pw => /[a-z]/.test(pw), 'Include at least one lowercase letter.')
  .refine(pw => /\d/.test(pw), 'Include at least one number.')
  .refine(pw => /[^A-Za-z0-9]/.test(pw), 'Include at least one special character (e.g. !@#$%).')
  .refine(pw => !BLOCKED_PASSWORDS.has(pw.toLowerCase()), 'Choose a less predictable password.');

/* --------------------------------------------------------------------------
   2. ASYNC ROUTE WRAPPER (PREVENTS UNHANDLED PROMISE CRASHES)
   -------------------------------------------------------------------------- */
const asyncHandler = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createSecurityRouter({ pool, setSessionCookie, auditLog }) {
  const strictAuthLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 12,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Try again in 15 minutes.' }
  });

  // Direct Sign Up (No OTP required, immediate strong password hashing)
  router.post('/auth/signup', strictAuthLimiter, asyncHandler(async (req, res) => {
    const parsed = z.object({
      fullName: z.string().trim().min(2, 'Enter your full name.').max(80),
      username: z.string().trim().toLowerCase().regex(/^[a-z0-9._]{3,30}$/, 'Username must be 3–30 lowercase letters, numbers, dots, or underscores.'),
      email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
      password: strongPasswordSchema,
      isAdultConfirmed: z.literal(true, { errorMap: () => ({ message: 'You must confirm you are 18 or older.' }) }),
      marketingOptIn: z.boolean().optional().default(false)
    }).strict().safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
    }

    const { fullName, username, email, password, isAdultConfirmed, marketingOptIn } = parsed.data;
    const { salt, hash } = await hashPasswordEnhanced(password);

    try {
      const { rows } = await pool.query(
        `INSERT INTO users (username, full_name, email, email_verified, role, password_hash, password_salt, is_adult_confirmed, marketing_opt_in)
         VALUES ($1, $2, $3, TRUE, 'consumer', $4, $5, $6, $7)
         RETURNING id, username, full_name AS name, email, email_verified AS "emailVerified", role`,
        [username, fullName, email, hash, salt, isAdultConfirmed, marketingOptIn]
      );
      const u = rows[0];
      setSessionCookie(res, { id: u.id, username: u.username, role: u.role });
      await auditLog(pool, u.id, 'CONSUMER_SIGNED_UP', 'user', u.id, { username: u.username }, req.ip);
      return res.status(201).json({ user: u, redirectTo: '/' });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: 'Username or email is already registered.' });
      }
      throw err;
    }
  }));

  // Hardened Login (No OTP, automatic v1 -> v2 hash upgrade, lockout protection)
  router.post('/auth/login', strictAuthLimiter, asyncHandler(async (req, res) => {
    const parsed = z.object({
      identifier: z.string().trim().min(3).max(255),
      password: z.string().min(1).max(128)
    }).strict().safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter your email/username and password.' });
    }

    const ident = parsed.data.identifier.toLowerCase().replace(/^@/, '');
    const { rows } = await pool.query(
      `SELECT id, username, full_name, email, email_verified, role, password_hash, password_salt,
              failed_login_attempts, locked_until
       FROM users WHERE username = $1 OR email = $1 LIMIT 1`,
      [ident]
    );

    const user = rows[0];
    if (!user) {
      // Constant-time work to prevent user enumeration
      await hashPasswordEnhanced(parsed.data.password);
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      const mins = Math.ceil((new Date(user.locked_until) - new Date()) / 60000);
      return res.status(423).json({ error: `Account temporarily locked. Try again in ${mins} min.` });
    }

    const ok = await verifyPasswordEnhanced(parsed.data.password, user.password_salt, user.password_hash);
    if (!ok) {
      const nextAttempts = user.failed_login_attempts + 1;
      const lockUntil = nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
      await pool.query(
        'UPDATE users SET failed_login_attempts = $1, locked_until = $2 WHERE id = $3',
        [lockUntil ? 0 : nextAttempts, lockUntil, user.id]
      );
      await auditLog(pool, user.id, 'LOGIN_FAILED', 'user', user.id, { attempts: nextAttempts }, req.ip);
      return res.status(lockUntil ? 423 : 401).json({
        error: lockUntil
          ? 'Maximum login attempts reached. Locked for 15 minutes.'
          : `Invalid credentials. ${5 - nextAttempts} attempt(s) remaining.`
      });
    }

    // Transparently upgrade legacy password hashes to v2 peppered scrypt
    if (!user.password_hash.startsWith('v2:')) {
      const upgraded = await hashPasswordEnhanced(parsed.data.password);
      await pool.query(
        'UPDATE users SET password_hash = $1, password_salt = $2, failed_login_attempts = 0, locked_until = NULL WHERE id = $3',
        [upgraded.hash, upgraded.salt, user.id]
      );
    } else {
      await pool.query('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1', [user.id]);
    }

    setSessionCookie(res, { id: user.id, username: user.username, role: user.role });
    return res.json({
      user: {
        id: user.id,
        username: user.username,
        name: user.full_name,
        email: user.email,
        emailVerified: user.email_verified,
        role: user.role
      },
      redirectTo: user.role === 'admin' ? ADMIN_PATH : '/'
    });
  }));

  // Direct Authenticated Password Change (Replaces OTP Password Reset)
  router.post('/auth/change-password', strictAuthLimiter, asyncHandler(async (req, res) => {
    const parsed = z.object({
      identifier: z.string().trim().min(3).max(255),
      currentPassword: z.string().min(1).max(128),
      newPassword: strongPasswordSchema
    }).strict().safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password update data.' });
    }

    const ident = parsed.data.identifier.toLowerCase().replace(/^@/, '');
    const { rows } = await pool.query(
      'SELECT id, username, full_name, email, email_verified, role, password_hash, password_salt FROM users WHERE username = $1 OR email = $1 LIMIT 1',
      [ident]
    );
    const user = rows[0];
    if (!user || !(await verifyPasswordEnhanced(parsed.data.currentPassword, user.password_salt, user.password_hash))) {
      return res.status(401).json({ error: 'Current email/username or password is incorrect.' });
    }

    const { salt, hash } = await hashPasswordEnhanced(parsed.data.newPassword);
    await pool.query(
      'UPDATE users SET password_hash = $1, password_salt = $2, failed_login_attempts = 0, locked_until = NULL, updated_at = NOW() WHERE id = $3',
      [hash, salt, user.id]
    );
    await auditLog(pool, user.id, 'PASSWORD_CHANGED', 'user', user.id, {}, req.ip);
    setSessionCookie(res, { id: user.id, username: user.username, role: user.role });

    return res.json({
      ok: true,
      user: { id: user.id, username: user.username, name: user.full_name, email: user.email, emailVerified: user.email_verified, role: user.role },
      redirectTo: user.role === 'admin' ? ADMIN_PATH : '/'
    });
  }));

  // Explicitly disable legacy OTP endpoints with clean JSON response
  router.all(['/otp/send', '/otp/verify', '/auth/otp-login', '/auth/reset-password'], (_req, res) => {
    res.status(410).json({ error: 'OTP verification has been disabled. Use direct password authentication.' });
  });

  return router;
}

/* --------------------------------------------------------------------------
   3. GLOBAL JSON ERROR HANDLER (ELIMINATES "UNEXPECTED END OF JSON INPUT")
   -------------------------------------------------------------------------- */
export function jsonErrorMiddleware(err, _req, res, _next) {
  console.error('[APEX API ERROR]', err);
  if (res.headersSent) return;
  const status = err.status || err.statusCode || 500;
  res.status(status).json({
    error: status === 500 ? 'Internal server error. Verify database connection and environment variables.' : err.message
  });
}