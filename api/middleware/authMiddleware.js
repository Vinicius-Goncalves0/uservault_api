import jwt from 'jsonwebtoken';

export function validateAuth(req, res, next) {
    const authHeader = req.headers['authorization'];

    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ erro: "Access denied! Token not provided." });
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        req.loggedUser = decoded;

        next();
    } catch (err) {
        return res.status(403).json({ erro: "Invalid or expired token!" });
    }
}