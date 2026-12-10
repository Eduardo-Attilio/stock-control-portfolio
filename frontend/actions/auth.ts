'use server'

import { cookies } from 'next/headers';
import { redirect, RedirectType } from 'next/navigation';
import { isAxiosError } from 'axios';
import { ApiUnavailableError, apiUnavailableMessage, getServerApi, logApiFailure } from '@/lib/server-api';
import { getCurrentUser, getSessionProfile, handleUnavailableSession, redirectOnAccessError } from '@/services/auth';
import { sessionCookieOptions } from '@/lib/session-cookie';

function configuredSessionCookie() {
    try {
        return sessionCookieOptions();
    } catch {
        logApiFailure('SESSION_COOKIE_SECURE must be true or false.');
        throw new ApiUnavailableError();
    }
}

async function clearSession(options = configuredSessionCookie()) {
    (await cookies()).set('session_token', '', { ...options, maxAge: 0 });
}

async function startSession(path: string, payload: object, pending = false) {
    const options = configuredSessionCookie();
    const api = await getServerApi();
    const { data } = await api.post<{ data: { token: string; expiresAt?: string } }>(path, payload);
    const session = data.data;
    const remaining = session?.expiresAt ? Math.floor((Date.parse(session.expiresAt) - Date.now()) / 1000) : 0;
    if (!session || typeof session.token !== 'string' || !session.token ||
        (pending && (!Number.isFinite(remaining) || remaining <= 0))) {
        logApiFailure('Stock Control API returned invalid session data');
        throw new ApiUnavailableError();
    }
    try {
        (await cookies()).set('session_token', session.token, options);
    } catch {
        logApiFailure('Stock Control could not set the session cookie');
        throw new ApiUnavailableError();
    }
}

function newPasswordError(form: FormData) {
    const password = String(form.get('newPassword') ?? '');
    if (password.length < 8) return 'A senha deve conter no mínimo 8 caracteres.';
    if (Buffer.byteLength(password, 'utf8') > 72) return 'A senha é muito longa. Escolha uma senha mais curta.';
    if (password !== form.get('confirmation')) return 'As senhas precisam ser iguais.';
}

function rejectedPassword(error: unknown) {
    if (!isAxiosError(error) || error.response?.status !== 400) return;
    const message = error.response.data?.error;
    if (message === 'Choose a different password') return 'Escolha uma senha diferente da senha atual.';
    if (message === 'Choose a personal password') return 'Escolha uma senha pessoal diferente do código temporário.';
}

const retryLater = 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';

async function passwordUpdated(): Promise<never> {
    await clearSession();
    redirect('/login?senha=atualizada', RedirectType.replace);
}

export async function loginAction(_state: unknown, form: FormData) {
    try {
        await startSession('/api/auth/login', { userCode: form.get('userCode'), password: form.get('password') });
    } catch (error) {
        if (error instanceof ApiUnavailableError) return { error: apiUnavailableMessage };
        if (isAxiosError(error) && error.response?.status === 429) return { error: retryLater };
        return { error: isAxiosError(error) && error.response?.status === 401
            ? 'ID ou senha inválidos.' : 'Não foi possível entrar. Tente novamente.' };
    }
    redirect('/', RedirectType.replace);
}

export async function activateAction(_state: unknown, form: FormData) {
    try {
        await startSession('/api/auth/activate', { userCode: form.get('userCode'), code: String(form.get('code') ?? '').trim() }, true);
    } catch (error) {
        if (error instanceof ApiUnavailableError) return { error: apiUnavailableMessage };
        const status = isAxiosError(error) ? error.response?.status : undefined;
        if (status === 429) return { error: retryLater };
        return { error: status === 400 || status === 401
            ? 'Confira o ID do usuário e o código de ativação. O código pode ter vencido.'
            : 'Não foi possível ativar a conta. Tente novamente.' };
    }
    redirect('/primeiro-acesso/senha');
}

export async function finishActivationAction(_state: unknown, form: FormData) {
    const profile = await getSessionProfile().catch(handleUnavailableSession);
    if (!profile) return { error: apiUnavailableMessage };
    if (!profile.mustChangePassword) redirect('/');
    const error = newPasswordError(form);
    if (error) return { error };
    try {
        const api = await getServerApi();
        await api.post('/api/auth/activate/password', { newPassword: form.get('newPassword') });
    } catch (cause) {
        if (isAxiosError(cause) && cause.response?.status === 401) {
            await clearSession();
            redirect('/primeiro-acesso');
        }
        redirectOnAccessError(cause);
        return { error: rejectedPassword(cause) ?? (cause instanceof ApiUnavailableError
            ? 'Não foi possível definir a senha. Tente novamente mais tarde.'
            : 'Não foi possível definir a senha. Confira os requisitos e tente novamente.') };
    }
    return passwordUpdated();
}

export async function resetPasswordAction(_state: unknown, form: FormData) {
    const error = newPasswordError(form);
    if (error) return { error };
    try {
        const api = await getServerApi();
        await api.post('/api/auth/reset-password', {
            userCode: form.get('userCode'), code: String(form.get('code') ?? '').trim(), newPassword: form.get('newPassword'),
        });
    } catch (cause) {
        const status = isAxiosError(cause) ? cause.response?.status : undefined;
        if (status === 429) return { error: retryLater };
        return { error: rejectedPassword(cause) ?? (status === 400 || status === 401
            ? 'Confira o ID do usuário e o código de redefinição. O código pode ter vencido.'
            : 'Não foi possível redefinir a senha. Tente novamente.') };
    }
    return passwordUpdated();
}

export async function changePasswordAction(_state: unknown, form: FormData) {
    if (!await getCurrentUser().catch(handleUnavailableSession)) return { error: apiUnavailableMessage };
    const error = newPasswordError(form);
    if (error) return { error };
    try {
        const api = await getServerApi();
        await api.post('/api/auth/change-password', {
            currentPassword: form.get('currentPassword'), newPassword: form.get('newPassword'),
        });
    } catch (cause) {
        if (isAxiosError(cause) && cause.response?.status === 429) return { error: retryLater };
        if (isAxiosError(cause) && cause.response?.status === 401 && cause.response.data?.error === 'Incorrect current password') {
            return { error: 'Confira a senha atual.' };
        }
        redirectOnAccessError(cause);
        return { error: rejectedPassword(cause) ?? 'Não foi possível trocar a senha.' };
    }
    return passwordUpdated();
}

export async function logoutAction() {
    const cookieStore = await cookies();
    let options;
    try {
        options = configuredSessionCookie();
    } catch {
        return { error: apiUnavailableMessage };
    }
    if (cookieStore.has('session_token')) {
        try {
            const api = await getServerApi();
            await api.post('/api/auth/logout');
        } catch (error) {
            if (!isAxiosError(error) || error.response?.status !== 401) {
                return { error: 'Não foi possível encerrar a sessão. Tente novamente.' };
            }
        }
    }
    await clearSession(options);
    redirect('/login', RedirectType.replace);
}
