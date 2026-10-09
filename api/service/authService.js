import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { AppDataSource } from '../config/data-source.js';

const userRepo = AppDataSource.getRepository('Users');

export async function auth(name, password) {
    const user = await userRepo.findOneBy({ name });

    if (!user) {
        return null;
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
        return null;
    }

    const payload = { id: user.id, name: user.name, role: user.role };

    const token = jwt.sign(payload, process.env.JWT_SECRET, {
        expiresIn: '1h'
    });

    return token;
};
