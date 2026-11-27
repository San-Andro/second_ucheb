const crypto = require("crypto");
const { db } = require("./db");

const SESSION_SECRET = process.env.SESSION_SECRET || "autoservice-session-secret-key-2026";
const COOKIE_NAME = "autoservice_session";

function verifyPassword(password, storedHash) {
    if (!storedHash || !storedHash.includes(":")) return false;
    const [salt, key] = storedHash.split(":");
    const keyBuf = Buffer.from(key, "hex");
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function signToken(payloadObj) {
    const payload = Buffer.from(JSON.stringify(payloadObj)).toString("base64url");
    const sig = crypto
        .createHmac("sha256", SESSION_SECRET)
        .update(payload)
        .digest("base64url");
    return `${payload}.${sig}`;
}

function verifyToken(token) {
    if (!token || !token.includes(".")) return null;
    const [payload, sig] = token.split(".");
    const expectedSig = crypto
        .createHmac("sha256", SESSION_SECRET)
        .update(payload)
        .digest("base64url");

    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    try {
        const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
        if (!data.userId || (data.exp && Date.now() > data.exp)) return null;
        return data;
    } catch {
        return null;
    }
}

function parseCookies(req) {
    const header = req.headers.cookie;
    const cookies = {};
    if (!header) return cookies;
    for (const part of header.split(";")) {
        const idx = part.indexOf("=");
        if (idx === -1) continue;
        const name = part.slice(0, idx).trim();
        const val = decodeURIComponent(part.slice(idx + 1).trim());
        cookies[name] = val;
    }
    return cookies;
}

function setSessionCookie(res, userId) {
    const token = signToken({
        userId,
        exp: Date.now() + 7 * 24 * 60 * 60 * 1000
    });
    res.cookie(COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "lax",
        maxAge: 7 * 24 * 60 * 60 * 1000,
        path: "/"
    });
}

function clearSessionCookie(res) {
    res.clearCookie(COOKIE_NAME, { path: "/" });
}

function attachUser(req, res, next) {
    const cookies = parseCookies(req);
    const token = cookies[COOKIE_NAME];
    const data = verifyToken(token);
    if (data) {
        const user = db
            .prepare("SELECT id, login, phone_number, email, role FROM users WHERE id = ?")
            .get(data.userId);
        if (user) {
            req.user = user;
        }
    }
    next();
}

function requireAuth(req, res, next) {
    if (!req.user) {
        return res.status(401).json({ error: "Требуется авторизация" });
    }
    next();
}

function requireAdmin(req, res, next) {
    if (!req.user) {
        return res.status(401).json({ error: "Требуется авторизация" });
    }
    if (req.user.role !== "admin") {
        return res.status(403).json({ error: "Доступ разрешен только администратору" });
    }
    next();
}

module.exports = {
    verifyPassword,
    setSessionCookie,
    clearSessionCookie,
    attachUser,
    requireAuth,
    requireAdmin
};
