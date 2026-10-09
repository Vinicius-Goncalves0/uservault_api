import { Router } from 'express';
import { z } from 'zod';

import { auth } from '../service/authService.js';

const authRouter = Router();

authRouter.post('/', async (req, res) => {
  const result = authSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({ error: result.error.issues[0].message });
  }

  const { name, password } = result.data;

  try {
    const token = await auth(name, password);

    if (!token) {
      return res.status(401).json({ error: 'Invalid user or password' });
    }

    res.json({
      mensagem: 'Login successful.',
      token: token,
      expiresIn: '1h'
    });
  } catch (error) {
    console.error('Error during authentication:', error);
    res.status(500).json({ error: 'Authentication failed' });
  }
});

const authSchema = z.object({
  name: z
    .string({ error: 'Name and password are required' })
    .trim()
    .min(1, 'Name and password are required'),

  password: z
    .string({ error: 'Name and password are required' })
    .trim()
    .min(1, 'Name and password are required'),
});

export { authRouter }