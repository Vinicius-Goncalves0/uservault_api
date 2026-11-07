import jwt from 'jsonwebtoken';
import { obterClienteRedisConectado } from '../config/redis.js';

export function criarValidadorAuth({ obterCliente = obterClienteRedisConectado } = {}) {
  return async function validateAuth(req, res, next) {
    const authHeader = req.headers['authorization'];

    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ erro: "Access denied! Token not provided." });
    }

    let tokenDecodificado;

    try {
        tokenDecodificado = jwt.verify(token, process.env.JWT_SECRET);
    } catch (erro) {
        return res.status(403).json({ erro: "Invalid or expired token!" });
    }

    try {
        const clienteRedis = await obterCliente();
        const versaoTokenAtual = await clienteRedis.get(
            `auth:token-version:${tokenDecodificado.id}`,
        );

        if (!versaoTokenAtual || Number(versaoTokenAtual) !== Number(tokenDecodificado.tokenVersion)) {
            return res.status(401).json({ erro: 'Token revogado. Faça login novamente.' });
        }
    } catch (erro) {
        console.error('Erro ao validar a sessão do token no Redis:', erro);
        return res.status(503).json({ erro: 'Serviço de autenticação indisponível.' });
    }

    req.loggedUser = tokenDecodificado;
    next();
  };
}

export const validateAuth = criarValidadorAuth();