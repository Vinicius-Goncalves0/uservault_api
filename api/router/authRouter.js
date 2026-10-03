import { Router } from 'express';
import { auth } from '../service/authService.js';

const authRouter = Router();

authRouter.post('/', async (req, res) => {
    const { name, password } = req.body ?? {};

    if (typeof name !== 'string' || typeof password !== 'string') {
        return res.status(400).json({ error: 'Name and password are required' });
    }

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