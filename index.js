import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import nodemailer from 'nodemailer';
import pg from 'pg';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const scryptAsync = promisify(crypto.scrypt);

const app = express();
const ADMIN_PATH = process.env.ADMIN_ROUTE_PREFIX || '/ops-control-9x7k';

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
  max: 10
});

/* --------------------------------------------------------------------------
   1. SERVER-ENFORCED BOT & HARVESTER CATALOG
   -------------------------------------------------------------------------- */
const USD_TO_KES = 130.15;
const ksh = v => Number((v / USD_TO_KES).toFixed(2));

const PLAN_CATALOG = {
  bot: {
    beginner: { name: 'Beginner Bot', costUsd: ksh(1000), returnUsd: ksh(1800) },
    pro: { name: 'Pro Bot', costUsd: ksh(1500), returnUsd: ksh(2200) },
    master: { name: 'Master Bot', costUsd: ksh(3000), returnUsd: ksh(4500) }
  },
  harvester: {
    mini_harvester: { name: 'Mini Harvester', costUsd: ksh(3000), returnUsd: ksh(4000) },
    pro_harvester: { name: 'Pro Harvester', costUsd: ksh(5000), returnUsd: ksh(7000) },
    master_harvester: { name: 'Master Harvester', costUsd: ksh(7000), returnUsd: ksh(10000) }
  }
};

/* --------------------------------------------------------------------------
   2. EMAIL TRANSPORTER
   -------------------------------------------------------------------------- */
const mailTransporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: Number(process.env.SMTP_PORT || 465),
  secure: process.env.SMTP_SECURE !== 'false',
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
});

async function sendEmailOtp(toEmail, code, purpose) {
  const subjects = {
    signup: 'APEX Trading Platform — Verify Your Email Address',
    login: 'APEX Trading Platform — One-Time Login Code',
    reset: 'APEX Trading Platform — Password Reset Code'
  };
  await mailTransporter.sendMail({
    from: `"APEX Security" <${process.env.SMTP_USER}>`,
    to: toEmail,
    subject: subjects[purpose] || 'APEX Verification Code',
    text: `Your APEX Trading Platform verification code is: ${code}\n\nThis code expires in 5 minutes.`
  });
}

/* --------------------------------------------------------------------------
   3. SECURITY HEADERS, CORS & CSRF PROTECTION
   -------------------------------------------------------------------------- */
app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'", 'https://api.coingecko.com', 'https://api.frankfurter.app'],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"]
    }
  },
  hsts: { maxAge: 31536000, includeSubDomains: true, preload: true }
}));

// APP_ORIGIN can hold one or many origins, separated by commas.
const ALLOWED_ORIGINS = (process.env.APP_ORIGIN || 'http://localhost:8080')
  .split(',')
  .map(s => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

// Allow listed origins, plus any request coming from the same host that serves the site
// (this makes Vercel preview URLs and custom domains work without extra setup).
function isAllowedOrigin(origin, req) {
  if (!origin) return true;
  const clean = origin.replace(/\/+$/, '');
  if (ALLOWED_ORIGINS.includes(clean)) return true;
  try {
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

app.use(cors({ origin: ALLOWED_ORIGINS, credentials: true }));
app.use(express.json({ limit: '32kb' }));
app.use(cookieParser(process.env.SESSION_SECRET));

app.use('/api/', (req, res, next) => {
  if (['POST', 'PATCH', 'DELETE'].includes(req.method)) {
    const origin = req.headers.origin;
    if (!isAllowedOrigin(origin, req)) {
      return res.status(403).json({ error: 'Cross-site request blocked.' });
    }
  }
  next();
});

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 15, message: { error: 'Too many attempts. Try again in 15 minutes.' } });
const otpLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 5, message: { error: 'Too many OTP requests. Wait 10 minutes.' } });
app.use('/api/', rateLimit({ windowMs: 60 * 1000, max: 120 }));

/* --------------------------------------------------------------------------
   4. CRYPTOGRAPHY & SESSION HELPERS
   -------------------------------------------------------------------------- */
async function hashPassword(password, salt = crypto.randomBytes(32).toString('hex')) {
  const derived = await scryptAsync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return { salt, hash: derived.toString('hex') };
}

async function verifyPassword(password, salt, expectedHash) {
  const { hash } = await hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function signHmac(data) {
  return crypto.createHmac('sha256', process.env.OTP_HMAC_SECRET).update(data).digest('hex');
}

function setSessionCookie(res, payload) {
  const json = JSON.stringify({ ...payload, exp: Date.now() + 12 * 3600 * 1000 });
  const b64 = Buffer.from(json).toString('base64url');
  const sig = crypto.createHmac('sha256', process.env.SESSION_SECRET).update(b64).digest('base64url');
  res.cookie('apex_sid', `${b64}.${sig}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 12 * 3600 * 1000,
    path: '/'
  });
}

function parseSession(req) {
  const raw = req.cookies?.apex_sid;
  if (!raw || !raw.includes('.')) return null;
  const [b64, sig] = raw.split('.');
  const expected = crypto.createHmac('sha256', process.env.SESSION_SECRET).update(b64).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
    return data.exp && data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

function requireAuth(req, res, next) {
  const sess = parseSession(req);
  if (!sess) return res.status(401).json({ error: 'Authentication required.' });
  req.user = sess;
  next();
}

async function requireAdmin(req, res, next) {
  const sess = parseSession(req);
  if (!sess) return res.status(404).send('Not Found');
  const { rows } = await pool.query('SELECT id, username, role FROM users WHERE id = $1', [sess.id]);
  if (!rows[0] || rows[0].role !== 'admin') {
    return res.status(404).send('Not Found');
  }
  req.user = rows[0];
  next();
}

async function auditLog(clientOrPool, actorId, action, targetType, targetId, metadata = {}, ip = null) {
  await clientOrPool.query(
    `INSERT INTO audit_logs (actor_id, action, target_type, target_id, metadata, ip_address)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
    [actorId, action, targetType, String(targetId), JSON.stringify(metadata), ip]
  );
}

/* --------------------------------------------------------------------------
   5. OTP & AUTHENTICATION ROUTES
   -------------------------------------------------------------------------- */
app.post('/api/v1/otp/send', otpLimiter, async (req, res) => {
  const parsed = z.object({
    email: z.string().trim().toLowerCase().email(),
    purpose: z.enum(['signup', 'login', 'reset'])
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid email address.' });

  const { email, purpose } = parsed.data;
  if (purpose === 'login' || purpose === 'reset') {
    const exists = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (!exists.rows[0]) return res.status(404).json({ error: 'No account registered with that email address.' });
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const codeHmac = signHmac(`${email}:${purpose}:${code}`);

  await pool.query('DELETE FROM otp_challenges WHERE email = $1 AND purpose = $2', [email, purpose]);
  await pool.query(
    `INSERT INTO otp_challenges (email, purpose, code_hmac, expires_at)
     VALUES ($1, $2, $3, NOW() + INTERVAL '5 minutes')`,
    [email, purpose, codeHmac]
  );

  try {
    await sendEmailOtp(email, code, purpose);
    res.json({ ok: true });
  } catch (err) {
    console.error('SMTP Error:', err.message);
    res.status(502).json({ error: 'Unable to send verification email.' });
  }
});

app.post('/api/v1/otp/verify', authLimiter, async (req, res) => {
  const parsed = z.object({
    email: z.string().trim().toLowerCase().email(),
    purpose: z.enum(['signup', 'login', 'reset']),
    code: z.string().regex(/^\d{6}$/)
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid 6-digit code.' });

  const { email, purpose, code } = parsed.data;
  const { rows } = await pool.query(
    `SELECT id, code_hmac, attempts, expires_at FROM otp_challenges
     WHERE email = $1 AND purpose = $2 ORDER BY created_at DESC LIMIT 1`,
    [email, purpose]
  );
  const row = rows[0];
  if (!row || new Date(row.expires_at) < new Date()) {
    return res.status(400).json({ error: 'Code expired. Request a new one.' });
  }
  if (row.attempts >= 5) {
    await pool.query('DELETE FROM otp_challenges WHERE id = $1', [row.id]);
    return res.status(429).json({ error: 'Too many invalid attempts.' });
  }

  const expected = signHmac(`${email}:${purpose}:${code}`);
  if (!crypto.timingSafeEqual(Buffer.from(row.code_hmac, 'hex'), Buffer.from(expected, 'hex'))) {
    await pool.query('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = $1', [row.id]);
    return res.status(400).json({ error: 'Incorrect verification code.' });
  }

  const verifiedToken = crypto.randomBytes(24).toString('hex');
  await pool.query('UPDATE otp_challenges SET verified_token = $1 WHERE id = $2', [verifiedToken, row.id]);
  res.json({ ok: true, verifiedToken });
});

app.post('/api/v1/auth/signup', authLimiter, async (req, res) => {
  const parsed = z.object({
    fullName: z.string().trim().min(2).max(80),
    username: z.string().trim().toLowerCase().regex(/^[a-z0-9._]{3,30}$/),
    email: z.string().trim().toLowerCase().email(),
    password: z.string().min(8).max(128),
    verifiedToken: z.string().length(48),
    isAdultConfirmed: z.literal(true),
    marketingOptIn: z.boolean().optional().default(false)
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid registration details.' });

  const { fullName, username, email, password, verifiedToken, isAdultConfirmed, marketingOptIn } = parsed.data;
  const otpCheck = await pool.query(
    `DELETE FROM otp_challenges
     WHERE email = $1 AND purpose = 'signup' AND verified_token = $2 AND expires_at > NOW()
     RETURNING id`,
    [email, verifiedToken]
  );
  if (!otpCheck.rows[0]) return res.status(403).json({ error: 'Email verification required before signup.' });

  const { salt, hash } = await hashPassword(password);
  try {
    const { rows } = await pool.query(
      `INSERT INTO users (username, full_name, email, email_verified, role, password_hash, password_salt, is_adult_confirmed, marketing_opt_in)
       VALUES ($1, $2, $3, TRUE, 'consumer', $4, $5, $6, $7)
       RETURNING id, username, full_name AS name, email, email_verified AS "emailVerified", role`,
      [username, fullName, email, hash, salt, isAdultConfirmed, marketingOptIn]
    );
    const u = rows[0];
    setSessionCookie(res, { id: u.id, username: u.username, role: u.role });
    res.status(201).json({ user: u });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Username or email is already registered.' });
    res.status(500).json({ error: 'Registration failed.' });
  }
});

app.post('/api/v1/auth/login', authLimiter, async (req, res) => {
  const parsed = z.object({
    identifier: z.string().trim().min(3).max(255),
    password: z.string().min(1).max(128)
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter your credentials.' });

  const ident = parsed.data.identifier.toLowerCase().replace(/^@/, '');
  const { rows } = await pool.query(
    `SELECT id, username, full_name, email, email_verified, role, password_hash, password_salt,
            failed_login_attempts, locked_until
     FROM users WHERE username = $1 OR email = $1 LIMIT 1`,
    [ident]
  );
  const user = rows[0];
  if (!user) {
    await hashPassword(parsed.data.password);
    return res.status(401).json({ error: 'Invalid credentials.' });
  }

  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    const mins = Math.ceil((new Date(user.locked_until) - new Date()) / 60000);
    return res.status(423).json({ error: `Account locked due to failed attempts. Try again in ${mins} min.` });
  }

  const ok = await verifyPassword(parsed.data.password, user.password_salt, user.password_hash);
  if (!ok) {
    const nextAttempts = user.failed_login_attempts + 1;
    const lockUntil = nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
    await pool.query('UPDATE users SET failed_login_attempts = $1, locked_until = $2 WHERE id = $3', [lockUntil ? 0 : nextAttempts, lockUntil, user.id]);
    await auditLog(pool, user.id, 'LOGIN_FAILED', 'user', user.id, { attempts: nextAttempts }, req.ip);
    return res.status(lockUntil ? 423 : 401).json({
      error: lockUntil ? 'Maximum login attempts reached. Locked for 15 minutes.' : `Invalid credentials. ${5 - nextAttempts} attempt(s) remaining.`
    });
  }

  await pool.query('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1', [user.id]);
  setSessionCookie(res, { id: user.id, username: user.username, role: user.role });

  res.json({
    user: { id: user.id, username: user.username, name: user.full_name, email: user.email, emailVerified: user.email_verified, role: user.role },
    redirectTo: user.role === 'admin' ? ADMIN_PATH : '/'
  });
});

app.post('/api/v1/auth/otp-login', authLimiter, async (req, res) => {
  const parsed = z.object({
    email: z.string().trim().toLowerCase().email(),
    verifiedToken: z.string().length(48)
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid verification request.' });

  const { email, verifiedToken } = parsed.data;
  const otp = await pool.query(
    `DELETE FROM otp_challenges WHERE email = $1 AND purpose = 'login' AND verified_token = $2 AND expires_at > NOW() RETURNING id`,
    [email, verifiedToken]
  );
  if (!otp.rows[0]) return res.status(403).json({ error: 'Invalid or expired OTP token.' });

  const { rows } = await pool.query('SELECT id, username, full_name, email, email_verified, role FROM users WHERE email = $1', [email]);
  const user = rows[0];
  if (!user) return res.status(404).json({ error: 'Account not found.' });

  setSessionCookie(res, { id: user.id, username: user.username, role: user.role });
  res.json({
    user: { id: user.id, username: user.username, name: user.full_name, email: user.email, emailVerified: user.email_verified, role: user.role },
    redirectTo: user.role === 'admin' ? ADMIN_PATH : '/'
  });
});

app.post('/api/v1/auth/reset-password', authLimiter, async (req, res) => {
  const parsed = z.object({
    email: z.string().trim().toLowerCase().email(),
    verifiedToken: z.string().length(48),
    newPassword: z.string().min(8).max(128)
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid password reset request.' });

  const { email, verifiedToken, newPassword } = parsed.data;
  const otp = await pool.query(
    `DELETE FROM otp_challenges WHERE email = $1 AND purpose = 'reset' AND verified_token = $2 AND expires_at > NOW() RETURNING id`,
    [email, verifiedToken]
  );
  if (!otp.rows[0]) return res.status(403).json({ error: 'Invalid or expired reset token.' });

  const { salt, hash } = await hashPassword(newPassword);
  const { rows } = await pool.query(
    `UPDATE users SET password_hash = $1, password_salt = $2, failed_login_attempts = 0, locked_until = NULL, updated_at = NOW()
     WHERE email = $3 RETURNING id, username, full_name, email, email_verified, role`,
    [hash, salt, email]
  );
  const user = rows[0];
  if (!user) return res.status(404).json({ error: 'Account not found.' });

  setSessionCookie(res, { id: user.id, username: user.username, role: user.role });
  res.json({
    user: { id: user.id, username: user.username, name: user.full_name, email: user.email, emailVerified: user.email_verified, role: user.role },
    redirectTo: user.role === 'admin' ? ADMIN_PATH : '/'
  });
});

app.post('/api/v1/auth/logout', (_req, res) => {
  res.clearCookie('apex_sid', { path: '/' });
  res.json({ ok: true });
});

/* --------------------------------------------------------------------------
   6. CUSTOMER PORTFOLIO, PROFILE, WALLET, TRADES & BOTS
   -------------------------------------------------------------------------- */
app.get('/api/v1/me/state', requireAuth, async (req, res) => {
  const [uRes, txRes, trRes, yRes, cfgRes] = await Promise.all([
    pool.query('SELECT id, username, full_name AS name, email, email_verified AS "emailVerified", role, wallet_balance_usd AS balance FROM users WHERE id = $1', [req.user.id]),
    pool.query('SELECT id, tx_type AS type, amount_usd AS amt, note, status, created_at AS t FROM ledger_transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100', [req.user.id]),
    pool.query('SELECT id, asset_id AS "assetId", symbol, side, stake_usd AS stake, entry_price AS "entryPrice", close_price AS "closePrice", pnl_usd AS pnl, payout_usd AS payout, status, created_at AS t FROM trades WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100', [req.user.id]),
    pool.query('SELECT id, category, plan_id AS "planId", plan_name AS name, cost_usd AS price, return_usd AS ret, status, started_at AS t, matures_at AS "maturesAt" FROM yield_positions WHERE user_id = $1 ORDER BY started_at DESC', [req.user.id]),
    pool.query('SELECT auto_confirm_trades, min_deposit_usd, max_deposit_usd, min_withdraw_usd, withdraw_hold_hours, maintenance_mode FROM platform_settings WHERE id = 1')
  ]);
  if (!uRes.rows[0]) return res.status(401).json({ error: 'User not found.' });
  res.json({
    user: uRes.rows[0],
    transactions: txRes.rows,
    trades: trRes.rows,
    yieldPositions: yRes.rows,
    config: cfgRes.rows[0],
    redirectTo: uRes.rows[0].role === 'admin' ? ADMIN_PATH : '/'
  });
});

app.patch('/api/v1/me/profile', requireAuth, async (req, res) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(80),
    username: z.string().trim().toLowerCase().regex(/^[a-z0-9._]{3,30}$/),
    email: z.string().trim().toLowerCase().email()
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Enter a valid name, username, and email.' });

  try {
    const { rows } = await pool.query(
      `UPDATE users SET full_name = $1, username = $2, email = $3, updated_at = NOW()
       WHERE id = $4 RETURNING id, username, full_name AS name, email, email_verified AS "emailVerified", role`,
      [parsed.data.name, parsed.data.username, parsed.data.email, req.user.id]
    );
    setSessionCookie(res, { id: rows[0].id, username: rows[0].username, role: rows[0].role });
    res.json({ user: rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Username or email already in use.' });
    res.status(500).json({ error: 'Profile update failed.' });
  }
});

app.post('/api/v1/wallet/deposit', requireAuth, async (req, res) => {
  const parsed = z.object({ amountUsd: z.number().positive() }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid deposit amount.' });

  const { rows: cfg } = await pool.query('SELECT min_deposit_usd, max_deposit_usd FROM platform_settings WHERE id = 1');
  if (parsed.data.amountUsd < Number(cfg[0].min_deposit_usd) || parsed.data.amountUsd > Number(cfg[0].max_deposit_usd)) {
    return res.status(400).json({ error: `Deposit must be between $${cfg[0].min_deposit_usd} and $${cfg[0].max_deposit_usd}.` });
  }

  await pool.query(
    `INSERT INTO ledger_transactions (user_id, tx_type, amount_usd, note, status)
     VALUES ($1, 'deposit', $2, 'M-Pesa · Awaiting Backend Confirmation', 'Pending Backend Confirmation')`,
    [req.user.id, parsed.data.amountUsd.toFixed(2)]
  );
  res.status(201).json({ ok: true });
});

app.post('/api/v1/wallet/withdraw', requireAuth, async (req, res) => {
  const parsed = z.object({ amountUsd: z.number().positive() }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid withdrawal amount.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: cfg } = await client.query('SELECT min_withdraw_usd, withdraw_hold_hours FROM platform_settings WHERE id = 1');
    if (parsed.data.amountUsd < Number(cfg[0].min_withdraw_usd)) {
      throw new Error(`Minimum withdrawal is $${cfg[0].min_withdraw_usd}.`);
    }

    const { rows: uRows } = await client.query('SELECT wallet_balance_usd FROM users WHERE id = $1 FOR UPDATE', [req.user.id]);
    if (Number(uRows[0].wallet_balance_usd) < parsed.data.amountUsd) {
      throw new Error('Insufficient confirmed balance.');
    }

    await client.query('UPDATE users SET wallet_balance_usd = wallet_balance_usd - $1 WHERE id = $2', [parsed.data.amountUsd.toFixed(2), req.user.id]);
    await client.query(
      `INSERT INTO ledger_transactions (user_id, tx_type, amount_usd, note, status)
       VALUES ($1, 'withdraw', $2, $3, 'Pending Admin Review')`,
      [req.user.id, parsed.data.amountUsd.toFixed(2), `${cfg[0].withdraw_hold_hours}h Admin Trade Verification`]
    );
    await client.query('COMMIT');
    res.status(201).json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.post('/api/v1/trades', requireAuth, async (req, res) => {
  const parsed = z.object({
    assetId: z.string().trim().min(2).max(32),
    symbol: z.string().trim().min(2).max(24),
    side: z.enum(['BUY', 'SELL']),
    stakeUsd: z.number().min(1).max(100000),
    entryPrice: z.number().positive()
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid trade order.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: cfg } = await client.query('SELECT auto_confirm_trades, maintenance_mode FROM platform_settings WHERE id = 1');
    if (cfg[0].maintenance_mode) throw new Error('Platform is temporarily in maintenance mode.');

    const { rows: uRows } = await client.query('SELECT wallet_balance_usd FROM users WHERE id = $1 FOR UPDATE', [req.user.id]);
    if (Number(uRows[0].wallet_balance_usd) < parsed.data.stakeUsd) {
      throw new Error('Insufficient confirmed balance.');
    }

    await client.query('UPDATE users SET wallet_balance_usd = wallet_balance_usd - $1 WHERE id = $2', [parsed.data.stakeUsd.toFixed(2), req.user.id]);
    const status = cfg[0].auto_confirm_trades ? 'Open' : 'Pending Authorization';
    await client.query(
      `INSERT INTO trades (user_id, asset_id, symbol, side, stake_usd, entry_price, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [req.user.id, parsed.data.assetId, parsed.data.symbol, parsed.data.side, parsed.data.stakeUsd.toFixed(2), parsed.data.entryPrice, status]
    );
    await client.query('COMMIT');
    res.status(201).json({ ok: true, status });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.post('/api/v1/trades/:id/close', requireAuth, async (req, res) => {
  const tradeId = z.string().uuid().safeParse(req.params.id);
  const body = z.object({ closePrice: z.number().positive() }).strict().safeParse(req.body);
  if (!tradeId.success || !body.success) return res.status(400).json({ error: 'Invalid close request.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT * FROM trades WHERE id = $1 AND user_id = $2 FOR UPDATE', [tradeId.data, req.user.id]);
    const tr = rows[0];
    if (!tr || tr.status !== 'Open') throw new Error('Open trade not found.');

    const rawPct = (body.data.closePrice - Number(tr.entry_price)) / Number(tr.entry_price);
    const dir = tr.side === 'BUY' ? 1 : -1;
    const pnl = Number((Number(tr.stake_usd) * rawPct * dir * 10).toFixed(2));
    const payout = Math.max(0, Number((Number(tr.stake_usd) + pnl).toFixed(2)));

    await client.query(
      `UPDATE trades SET status = 'Closed', close_price = $1, pnl_usd = $2, payout_usd = $3, closed_at = NOW() WHERE id = $4`,
      [body.data.closePrice, pnl, payout, tr.id]
    );
    if (payout > 0) {
      await client.query('UPDATE users SET wallet_balance_usd = wallet_balance_usd + $1 WHERE id = $2', [payout.toFixed(2), req.user.id]);
    }
    await client.query('COMMIT');
    res.json({ ok: true, pnl, payout });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.post('/api/v1/yield/activate', requireAuth, async (req, res) => {
  const parsed = z.object({
    category: z.enum(['bot', 'harvester']),
    planId: z.string().min(2).max(32)
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid plan selection.' });

  const plan = PLAN_CATALOG[parsed.data.category]?.[parsed.data.planId];
  if (!plan) return res.status(404).json({ error: 'Plan not found.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: uRows } = await client.query('SELECT wallet_balance_usd FROM users WHERE id = $1 FOR UPDATE', [req.user.id]);
    if (Number(uRows[0].wallet_balance_usd) < plan.costUsd) throw new Error('Insufficient confirmed balance.');

    await client.query('UPDATE users SET wallet_balance_usd = wallet_balance_usd - $1 WHERE id = $2', [plan.costUsd.toFixed(2), req.user.id]);
    await client.query(
      `INSERT INTO yield_positions (user_id, category, plan_id, plan_name, cost_usd, return_usd, matures_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW() + INTERVAL '30 days')`,
      [req.user.id, parsed.data.category, parsed.data.planId, plan.name, plan.costUsd, plan.returnUsd]
    );
    await client.query('COMMIT');
    res.status(201).json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.post('/api/v1/yield/:id/claim', requireAuth, async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) return res.status(400).json({ error: 'Invalid position ID.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT * FROM yield_positions WHERE id = $1 AND user_id = $2 FOR UPDATE', [id.data, req.user.id]);
    const pos = rows[0];
    if (!pos || pos.status !== 'Active') throw new Error('Active position not found.');
    if (new Date(pos.matures_at) > new Date()) throw new Error('1-month (30-day) maturity cycle not yet complete.');

    await client.query(`UPDATE yield_positions SET status = 'Completed', claimed_at = NOW() WHERE id = $1`, [pos.id]);
    await client.query('UPDATE users SET wallet_balance_usd = wallet_balance_usd + $1 WHERE id = $2', [Number(pos.return_usd).toFixed(2), req.user.id]);
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.delete('/api/v1/account', requireAuth, async (req, res) => {
  const parsed = z.object({ password: z.string().min(1) }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Password required.' });

  const { rows } = await pool.query('SELECT id, role, password_hash, password_salt FROM users WHERE id = $1', [req.user.id]);
  const user = rows[0];
  if (!user || user.role === 'admin') return res.status(403).json({ error: 'Admin accounts cannot be self-deleted.' });
  if (!(await verifyPassword(parsed.data.password, user.password_salt, user.password_hash))) {
    return res.status(403).json({ error: 'Incorrect password.' });
  }
  await auditLog(pool, user.id, 'CONSUMER_SELF_DELETED', 'user', user.id, {}, req.ip);
  await pool.query('DELETE FROM users WHERE id = $1', [user.id]);
  res.clearCookie('apex_sid', { path: '/' });
  res.json({ ok: true });
});

/* --------------------------------------------------------------------------
   7. ISOLATED ADMIN ANALYTICS & OPERATIONS API
   -------------------------------------------------------------------------- */
app.get('/api/v1/admin/overview', requireAdmin, async (_req, res) => {
  const [kpiRes, clientsRes, tradesRes, txRes, cfgRes, logsRes] = await Promise.all([
    pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM users WHERE role = 'consumer') AS total_consumers,
        (SELECT COALESCE(SUM(wallet_balance_usd), 0) FROM users WHERE role = 'consumer') AS total_client_balances,
        (SELECT COALESCE(SUM(amount_usd), 0) FROM ledger_transactions WHERE tx_type = 'deposit' AND status = 'Backend Confirmed') AS total_confirmed_deposits,
        (SELECT COALESCE(SUM(amount_usd), 0) FROM ledger_transactions WHERE tx_type = 'withdraw' AND status = 'Released by Admin') AS total_released_withdrawals,
        (SELECT COALESCE(SUM(stake_usd), 0) FROM trades WHERE status = 'Open') AS active_trade_exposure,
        (SELECT COALESCE(SUM(return_usd), 0) FROM yield_positions WHERE status = 'Active') AS active_yield_liabilities,
        (SELECT COUNT(*)::int FROM trades WHERE status = 'Pending Authorization') AS pending_trades_count,
        (SELECT COUNT(*)::int FROM ledger_transactions WHERE status IN ('Pending Backend Confirmation', 'Pending Admin Review')) AS pending_ledger_count
    `),
    pool.query(`
      SELECT
        u.id, u.username, u.full_name, u.email, u.wallet_balance_usd, u.created_at,
        COALESCE((SELECT SUM(amount_usd) FROM ledger_transactions l WHERE l.user_id = u.id AND l.tx_type = 'deposit' AND l.status = 'Backend Confirmed'), 0) AS total_deposited,
        COALESCE((SELECT SUM(amount_usd) FROM ledger_transactions l WHERE l.user_id = u.id AND l.tx_type = 'withdraw' AND l.status = 'Released by Admin'), 0) AS total_withdrawn,
        (SELECT COUNT(*)::int FROM trades t WHERE t.user_id = u.id) AS total_trades,
        COALESCE((SELECT SUM(pnl_usd) FROM trades t WHERE t.user_id = u.id AND t.status = 'Closed'), 0) AS realized_pnl,
        (SELECT COUNT(*)::int FROM yield_positions y WHERE y.user_id = u.id AND y.status = 'Active') AS active_yield_count
      FROM users u
      WHERE u.role = 'consumer'
      ORDER BY u.wallet_balance_usd DESC, u.created_at DESC
    `),
    pool.query(`
      SELECT t.id, t.symbol, t.side, t.stake_usd, t.entry_price, t.pnl_usd, t.status, t.created_at, u.username AS owner
      FROM trades t JOIN users u ON u.id = t.user_id
      ORDER BY (t.status = 'Pending Authorization') DESC, t.created_at DESC LIMIT 100
    `),
    pool.query(`
      SELECT l.id, l.tx_type, l.amount_usd, l.note, l.status, l.created_at, u.username AS owner
      FROM ledger_transactions l JOIN users u ON u.id = l.user_id
      ORDER BY (l.status LIKE 'Pending%') DESC, l.created_at DESC LIMIT 100
    `),
    pool.query('SELECT * FROM platform_settings WHERE id = 1'),
    pool.query(`
      SELECT a.id, a.action, a.target_type, a.target_id, a.metadata, a.created_at, u.username AS actor
      FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
      ORDER BY a.created_at DESC LIMIT 30
    `)
  ]);

  res.json({
    kpis: kpiRes.rows[0],
    clients: clientsRes.rows,
    trades: tradesRes.rows,
    transactions: txRes.rows,
    settings: cfgRes.rows[0],
    auditLogs: logsRes.rows
  });
});

app.patch('/api/v1/admin/trades/:id/authorize', requireAdmin, async (req, res) => {
  const tradeId = z.string().uuid().safeParse(req.params.id);
  const body = z.object({ decision: z.enum(['authorize', 'reject']) }).strict().safeParse(req.body);
  if (!tradeId.success || !body.success) return res.status(400).json({ error: 'Invalid input.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT * FROM trades WHERE id = $1 FOR UPDATE', [tradeId.data]);
    const tr = rows[0];
    if (!tr || tr.status !== 'Pending Authorization') throw new Error('Pending trade not found.');

    const nextStatus = body.data.decision === 'authorize' ? 'Open' : 'Rejected';
    await client.query(
      'UPDATE trades SET status = $1, authorized_by = $2, authorized_at = NOW() WHERE id = $3',
      [nextStatus, req.user.id, tr.id]
    );
    if (nextStatus === 'Rejected') {
      await client.query('UPDATE users SET wallet_balance_usd = wallet_balance_usd + $1 WHERE id = $2', [Number(tr.stake_usd).toFixed(2), tr.user_id]);
    }
    await auditLog(client, req.user.id, `ADMIN_TRADE_${nextStatus.toUpperCase()}`, 'trade', tr.id, { symbol: tr.symbol, stake: tr.stake_usd }, req.ip);
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.post('/api/v1/admin/trades/authorize-all', requireAdmin, async (req, res) => {
  const { rowCount } = await pool.query(
    `UPDATE trades SET status = 'Open', authorized_by = $1, authorized_at = NOW() WHERE status = 'Pending Authorization'`,
    [req.user.id]
  );
  await auditLog(pool, req.user.id, 'ADMIN_AUTHORIZE_ALL_TRADES', 'trade', 'batch', { count: rowCount }, req.ip);
  res.json({ ok: true, count: rowCount });
});

app.patch('/api/v1/admin/ledger/:id', requireAdmin, async (req, res) => {
  const txId = z.string().uuid().safeParse(req.params.id);
  const body = z.object({ action: z.enum(['confirm_deposit', 'release_withdrawal', 'reject']) }).strict().safeParse(req.body);
  if (!txId.success || !body.success) return res.status(400).json({ error: 'Invalid input.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT * FROM ledger_transactions WHERE id = $1 FOR UPDATE', [txId.data]);
    const tx = rows[0];
    if (!tx || !tx.status.startsWith('Pending')) throw new Error('Pending transaction not found.');

    if (body.data.action === 'confirm_deposit' && tx.tx_type === 'deposit') {
      await client.query(`UPDATE ledger_transactions SET status = 'Backend Confirmed', reviewed_by = $1, updated_at = NOW() WHERE id = $2`, [req.user.id, tx.id]);
      await client.query('UPDATE users SET wallet_balance_usd = wallet_balance_usd + $1 WHERE id = $2', [Number(tx.amount_usd).toFixed(2), tx.user_id]);
    } else if (body.data.action === 'release_withdrawal' && tx.tx_type === 'withdraw') {
      await client.query(`UPDATE ledger_transactions SET status = 'Released by Admin', reviewed_by = $1, updated_at = NOW() WHERE id = $2`, [req.user.id, tx.id]);
    } else if (body.data.action === 'reject') {
      await client.query(`UPDATE ledger_transactions SET status = 'Rejected', reviewed_by = $1, updated_at = NOW() WHERE id = $2`, [req.user.id, tx.id]);
      if (tx.tx_type === 'withdraw') {
        await client.query('UPDATE users SET wallet_balance_usd = wallet_balance_usd + $1 WHERE id = $2', [Number(tx.amount_usd).toFixed(2), tx.user_id]);
      }
    } else {
      throw new Error('Invalid action for transaction type.');
    }

    await auditLog(client, req.user.id, `ADMIN_LEDGER_${body.data.action.toUpperCase()}`, 'ledger', tx.id, { amount: tx.amount_usd }, req.ip);
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally {
    client.release();
  }
});

app.patch('/api/v1/admin/settings', requireAdmin, async (req, res) => {
  const parsed = z.object({
    auto_confirm_trades: z.boolean(),
    maintenance_mode: z.boolean(),
    min_deposit_usd: z.number().min(1),
    max_deposit_usd: z.number().min(10),
    min_withdraw_usd: z.number().min(1),
    withdraw_hold_hours: z.number().int().min(0).max(168)
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid settings.' });

  const s = parsed.data;
  await pool.query(
    `UPDATE platform_settings SET
       auto_confirm_trades = $1, maintenance_mode = $2, min_deposit_usd = $3,
       max_deposit_usd = $4, min_withdraw_usd = $5, withdraw_hold_hours = $6,
       updated_by = $7, updated_at = NOW()
     WHERE id = 1`,
    [s.auto_confirm_trades, s.maintenance_mode, s.min_deposit_usd, s.max_deposit_usd, s.min_withdraw_usd, s.withdraw_hold_hours, req.user.id]
  );
  await auditLog(pool, req.user.id, 'ADMIN_SETTINGS_UPDATED', 'settings', '1', s, req.ip);
  res.json({ ok: true });
});

/* --------------------------------------------------------------------------
   8. PRIVATE ADMIN PORTAL GATE (STEALTH 404 FOR UNAUTHORIZED USERS)
   -------------------------------------------------------------------------- */
app.get(ADMIN_PATH, requireAdmin, (_req, res) => {
  res.sendFile(path.join(ROOT_DIR, 'admin_portal', 'admin.html'));
});

app.get(`${ADMIN_PATH}/admin.js`, requireAdmin, (_req, res) => {
  res.sendFile(path.join(ROOT_DIR, 'admin_portal', 'admin.js'));
});

// Local development fallback (Vercel serves public/ directly via CDN)
if (process.env.VERCEL !== '1') {
  app.use(express.static(path.join(ROOT_DIR, 'public')));
  const PORT = Number(process.env.PORT || 8080);
  app.listen(PORT, () => console.log(`APEX Server listening on http://localhost:${PORT}`));
}

export default app;
