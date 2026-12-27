import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import { signToken } from '../middleware/auth.js';
import { createUser, findUserByEmail, sanitizeUser } from '../repositories/userRepository.js';

export async function signupUser({ name, email, password }) {
  const existing = await findUserByEmail(email);
  if (existing) {
    throw new AppError(409, 'An account with this email already exists', 'email_taken');
  }

  const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
  // Public signup ALWAYS assigns the 'fan' role — never trust client-supplied role fields.
  const user = await createUser({
    name,
    email,
    passwordHash,
    role: 'fan',
  });

  const token = signToken(user);
  return { token, user };
}

export async function loginUser({ email, password }) {
  const row = await findUserByEmail(email);
  if (!row) {
    throw new AppError(401, 'Invalid email or password', 'invalid_credentials');
  }

  const valid = await bcrypt.compare(password, row.password_hash);
  if (!valid) {
    throw new AppError(401, 'Invalid email or password', 'invalid_credentials');
  }

  const user = sanitizeUser(row);
  const token = signToken(user);
  return { token, user };
}

