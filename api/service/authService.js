import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { AppDataSource } from '../config/data-source.js';
import { obterClienteRedis } from '../config/redis.js';

const userRepo = AppDataSource.getRepository('Users');
const TEMPO_EXPIRACAO_TOKEN_EM_SEGUNDOS = 60 * 60;

export function criarServicoAuth({
    repositorioUsuarios = userRepo,
    clienteRedis = obterClienteRedis(),
} = {}) {
  return async function auth(name, password) {
    const user = await repositorioUsuarios.findOneBy({ name });

    if (!user) {
        return null;
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
        return null;
    }

    const chaveVersaoToken = `auth:token-version:${user.id}`;
    const versaoToken = await clienteRedis.incr(chaveVersaoToken);
    await clienteRedis.expire(chaveVersaoToken, TEMPO_EXPIRACAO_TOKEN_EM_SEGUNDOS);

    const payload = {
        id: user.id,
        name: user.name,
        role: user.role,
        tokenVersion: versaoToken,
    };

    const token = jwt.sign(payload, process.env.JWT_SECRET, {
        expiresIn: '1h'
    });

    return token;
  };
};

export const auth = criarServicoAuth();
