import type { RequestHandler } from 'express';
import { authenticate } from '../services/credential.service';
import { deny, requireAdministrator, unauthorized } from '../services/account-policy';

export const authenticateSession: RequestHandler = async (req, res, next) => {
    const match = /^Bearer ([a-f0-9]{64})$/i.exec(req.headers.authorization ?? '');
    if (!match) throw unauthorized();
    const { account, sessionId } = await authenticate(match[1]);
    req.user = account;
    req.identity = { userId: account.id, sessionId };
    next();
};

export const requirePersonalPassword: RequestHandler = (req, res, next) => {
    if (!req.user) throw unauthorized();
    if (req.user.mustChangePassword) deny();
    next();
};

export const requireAdmin: RequestHandler = (req, res, next) => {
    if (!req.user) throw unauthorized();
    requireAdministrator(req.user);
    next();
};
