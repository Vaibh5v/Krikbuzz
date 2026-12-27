import { loginUser, signupUser } from '../services/authService.js';

export async function signup(req, res, next) {
  try {
    const { name, email, password } = req.validatedBody;
    const result = await signupUser({ name, email, password });
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const { email, password } = req.validatedBody;
    const result = await loginUser({ email, password });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function me(req, res) {
  return res.status(200).json({ user: req.user });
}

