import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'node:url';
import { pool, query } from '../src/config/db.js';
import { env } from '../src/config/env.js';

/**
 * Trusted server-side admin bootstrap script.
 * Public signup NEVER grants the admin role.
 * Configure ADMIN_EMAIL, ADMIN_PASSWORD, and optionally ADMIN_NAME in your environment.
 */
export async function bootstrapAdmin() {
  const email = env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = env.ADMIN_PASSWORD;
  const name = env.ADMIN_NAME?.trim() || 'Match Admin';

  if (!email || !password) {
    console.warn(
      '[seed:admin] ADMIN_EMAIL and ADMIN_PASSWORD must be set in environment to create/update the admin account.'
    );
    return null;
  }

  if (password.length < 10) {
    throw new Error('ADMIN_PASSWORD must be at least 10 characters long.');
  }

  const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
  const res = await query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, LOWER($2), $3, 'admin')
     ON CONFLICT (email) DO UPDATE
       SET role = 'admin',
           name = EXCLUDED.name,
           password_hash = EXCLUDED.password_hash
     RETURNING id, name, email, role, created_at`,
    [name, email, passwordHash]
  );

  console.log(`[seed:admin] Admin account ready: ${res.rows[0].email}`);
  return res.rows[0];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  bootstrapAdmin()
    .then(async () => {
      await pool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('[seed:admin] Failed:', err.message);
      await pool.end();
      process.exit(1);
    });
}

