import 'dotenv/config';
import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import pg from 'pg';

const PEPPER = process.env.PASSWORD_PEPPER || process.env.SESSION_SECRET || '';
if (!PEPPER) {
  console.error('FATAL: Set PASSWORD_PEPPER or SESSION_SECRET in your environment first.');
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

function hashPasswordEnhanced(password) {
  const salt = crypto.randomBytes(32).toString('hex');
  const peppered = crypto.createHmac('sha256', PEPPER).update(password).digest();
  const derived = crypto.scryptSync(peppered, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return { salt, hash: `v2:${derived.toString('hex')}` };
}

async function main() {
  const rl = readline.createInterface({ input, output });
  try {
    console.log('\n=== APEX HARDENED ADMIN PROVISIONING ===\n');
    const fullName = (await rl.question('Admin Full Name: ')).trim();
    const username = (await rl.question('Admin Username (lowercase): ')).trim().toLowerCase();
    const email = (await rl.question('Admin Email: ')).trim().toLowerCase();
    const password = await rl.question('Admin Password (min 12 chars, upper, lower, number & symbol): ');

    if (!/^[a-z0-9._]{3,30}$/.test(username)) throw new Error('Invalid username format.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Invalid email format.');
    if (password.length < 12 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      throw new Error('Password must be 12+ chars with upper, lower, number, and special symbol.');
    }

    const { salt, hash } = hashPasswordEnhanced(password);

    const { rows } = await pool.query(
      `INSERT INTO users (username, full_name, email, email_verified, role, password_hash, password_salt, is_adult_confirmed)
       VALUES ($1, $2, $3, TRUE, 'admin', $4, $5, TRUE)
       ON CONFLICT (email) DO UPDATE
       SET role = 'admin', password_hash = EXCLUDED.password_hash, password_salt = EXCLUDED.password_salt, updated_at = NOW()
       RETURNING id, username, email, role`,
      [username, fullName, email, hash, salt]
    );

    console.log('\n[SUCCESS] Hardened Admin account created:');
    console.table(rows);
  } finally {
    rl.close();
    await pool.end();
  }
}

main().catch(err => {
  console.error('\n[ERROR]', err.message);
  process.exit(1);
});