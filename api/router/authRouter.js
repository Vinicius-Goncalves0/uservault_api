import { Router } from 'express';

import { authSchema } from '../validator/schema/authSchema.js';
import { validateBody } from '../validator/validator.js';

import { auth } from '../service/authService.js';

const authRouter = Router();

authRouter.post('/', validateBody(authSchema), async (req, res) => {
  const { name, password } = req.body;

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

export { authRouter }