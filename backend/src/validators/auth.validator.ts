import z from 'zod';

export const userCodeSchema = z.string().max(32).regex(/^[0-9]+$/).transform(Number)
    .pipe(z.number().int().min(10000).max(2147483647));
const code = z.string().regex(/^[a-f0-9]{64}$/);
const newPassword = z.string().min(8).refine(value => Buffer.byteLength(value) <= 72, 'Password exceeds 72 bytes');
export const authLoginSchema = z.strictObject({ userCode: userCodeSchema, password: z.string().min(1).max(1024) });
export const activationSchema = z.strictObject({ userCode: userCodeSchema, code });
export const personalPasswordSchema = z.strictObject({ newPassword });
export const resetSchema = z.strictObject({ userCode: userCodeSchema, code, newPassword });
export const changePasswordSchema = z.strictObject({ currentPassword: z.string().min(1), newPassword });
