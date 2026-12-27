import { query } from '../config/db.js';

export function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
  };
}

export async function findUserByEmail(email, client = null) {
  const executor = client || { query };
  const res = await executor.query(
    `SELECT id, name, email, password_hash, role, created_at
     FROM users
     WHERE LOWER(email) = LOWER($1)
     LIMIT 1`,
    [email]
  );
  return res.rows[0] || null;
}

export async function findUserById(id, client = null) {
  const executor = client || { query };
  const res = await executor.query(
    `SELECT id, name, email, role, created_at
     FROM users
     WHERE id = $1
     LIMIT 1`,
    [id]
  );
  return sanitizeUser(res.rows[0]);
}

export async function createUser({ name, email, passwordHash, role = 'fan' }, client = null) {
  const executor = client || { query };
  const res = await executor.query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, LOWER($2), $3, $4)
     RETURNING id, name, email, role, created_at`,
    [name.trim(), email.trim(), passwordHash, role]
  );
  return sanitizeUser(res.rows[0]);
}

