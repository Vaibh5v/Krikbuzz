import { askTheMatch } from '../services/askService.js';

export async function askMatchController(req, res, next) {
  try {
    const { question } = req.validatedBody;
    const result = await askTheMatch(req.params.id, question);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

