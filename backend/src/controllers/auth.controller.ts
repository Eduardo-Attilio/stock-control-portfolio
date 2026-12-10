import type { RequestHandler } from 'express';
import * as schema from '../validators/auth.validator';
import * as credentials from '../services/credential.service';
import { credentialOrigin } from '../services/auth-origin';
import { credentialAttempt } from '../services/request-limits';
import { unauthorized } from '../services/account-policy';
import { editOwnProfileSchema, userIdSchema } from '../validators/user.validator';
import { getAvatar, getOwnProfile, updateProfile } from '../services/user.service';

const origin = (req: Parameters<RequestHandler>[0]) =>
    credentialOrigin(req.socket.remoteAddress, req.get('x-stock-auth-origin'));

function publicAttempt<T>(req: Parameters<RequestHandler>[0], flow: string, action: () => Promise<T>) {
    const id = schema.userCodeSchema.safeParse(req.body?.userCode);
    return credentialAttempt(flow, id.success ? String(id.data) : 'invalid', origin(req), action);
}

export const login: RequestHandler = async (req, res) => {
    const data = await publicAttempt(req, 'login', () => {
        const parsed = schema.authLoginSchema.safeParse(req.body);
        return parsed.success ? credentials.login(parsed.data.userCode, parsed.data.password)
            : credentials.login(undefined, '');
    });
    res.json({ error: null, data });
};

export const logout: RequestHandler = async (req, res) => {
    await credentials.logout(req.identity!);
    res.json({ error: null, data: { message: 'Signed out' } });
};

export const getMe: RequestHandler = async (req, res) => {
    res.json({ error: null, data: await getOwnProfile(req.identity!) });
};

export const editMe: RequestHandler = async (req, res) => {
    const data = editOwnProfileSchema.parse(req.body);
    res.json({ error: null, data: await updateProfile(req.identity!, undefined, data, req.file, undefined, origin(req)) });
};

export const avatar: RequestHandler = async (req, res) => {
    const { id } = userIdSchema.parse(req.params);
    const { image, type } = await getAvatar(req.identity!, id);
    res.set('Cache-Control', 'private, no-store').set('X-Content-Type-Options', 'nosniff').type(type).send(image);
};

export const activate: RequestHandler = async (req, res) => {
    const data = await publicAttempt(req, 'activate', async () => {
        const parsed = schema.activationSchema.safeParse(req.body);
        if (!parsed.success) throw unauthorized();
        return credentials.activate(parsed.data.userCode, parsed.data.code);
    });
    res.json({ error: null, data });
};

export const finishActivation: RequestHandler = async (req, res) => {
    const { newPassword } = schema.personalPasswordSchema.parse(req.body);
    res.json({ error: null, data: await credentials.finishActivation(req.identity!, newPassword) });
};

export const reset: RequestHandler = async (req, res) => {
    await publicAttempt(req, 'reset', async () => {
        const parsed = schema.resetSchema.safeParse(req.body);
        if (!parsed.success) throw unauthorized();
        const { userCode, code, newPassword } = parsed.data;
        await credentials.resetPassword(userCode, code, newPassword);
    });
    res.json({ error: null, data: null });
};

export const changePassword: RequestHandler = async (req, res) => {
    const { currentPassword, newPassword } = schema.changePasswordSchema.parse(req.body);
    await credentialAttempt('change-password', req.identity!.userId, origin(req),
        () => credentials.changePassword(req.identity!, currentPassword, newPassword));
    res.json({ error: null, data: null });
};
