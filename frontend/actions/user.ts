'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isAxiosError } from 'axios';
import { z } from 'zod';
import { ApiUnavailableError, apiUnavailableMessage, getApiClientErrorMessage, getServerApi } from '@/lib/server-api';
import { getCurrentUser, handleUnavailableSession, redirectOnAccessError, requireAdmin, requireMaster } from '@/services/auth';
import { accountIdentitySchema } from '@/schemas/user';
import type { ApiResponse } from '@/types/api';
import type { DeliveryCode, User } from '@/types/user';

type Intent = 'create' | 'profile' | 'self' | 'deactivate' | 'reactivate' | 'issue';
type State = { error?: string; success?: string; delivery?: DeliveryCode & { activation: boolean; name?: string; userCode: number }; validated?: true };

const uuid = z.uuid();
const messages: Record<string, string> = {
    'Employee required': 'Esta operação exige uma conta de usuário.',
    'Administrator required': 'Esta operação exige uma conta de administrador.',
    'Reative o setor antes de editá-lo.': 'Reative o setor antes de editá-lo.',
    'Select an active sector for the employee': 'Selecione um setor ativo.',
    'Account inactive': 'Reative a conta antes de fazer alterações.',
    'Select at least one sector': 'Informe pelo menos um setor para cadastrar um administrador.',
    'Sector already assigned': 'Um dos setores informados já tem um administrador responsável.',
    'Email already registered': 'Este e-mail já está cadastrado.',
    'Invalid sector selection': 'Um dos setores informados é inexistente, inativo ou inválido.',
    'Account or sector already exists': 'Já existe uma conta ou setor com esses dados.',
    'Sector name already registered': 'Já existe um setor cadastrado com esse nome.',
    'Active sector required': 'Um dos setores informados é inexistente, inativo ou inválido.',
    'Sector is still in use': 'O setor ainda está vinculado a funcionários ou administradores.',
    'Account already has this role': 'A conta já tem esse perfil.',
    'Account not found': 'Conta não encontrada.',
    'Sector not found': 'Setor não encontrado.',
    'Invalid request fields': 'Confira os campos e tente novamente.',
    'Too many attempts': 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
    'Incorrect current password': 'Confira a senha atual.',
    'Current password required': 'Informe a senha atual para alterar o e-mail.',
    'Choose upload or removal': 'Selecione uma nova foto ou marque a remoção da foto atual.',
    'Invalid avatar image': 'Selecione uma imagem JPEG, PNG ou WebP válida.',
    'Avatar is too large': 'A foto deve ter até 5 MB.',
    'Permission exceeds the sector administrator limit': 'Uma das permissões ultrapassa o limite do administrador ativo do setor. Atualize a página e confira a seleção.',
    'Advanced movements require an administrator': 'Movimentações avançadas exigem um perfil de administrador.',
    'Use sectorIds for administrators': 'Selecione os setores administrados para este perfil.',
    'Only administrators can receive sector assignments': 'Somente administradores podem receber setores administrados.',
};

function actionError(error: unknown, fallback: string) {
    const message = getApiClientErrorMessage(error);
    if (message !== 'Permission exceeds the sector administrator limit' && message !== 'Incorrect current password') {
        redirectOnAccessError(error);
    }
    return { error: message && Object.hasOwn(messages, message) ? messages[message] : fallback };
}

export async function accountAction(intent: Intent, id: string | null, _state: State, form: FormData): Promise<State> {
    return submitAccount(intent, id, form);
}

export async function validateUserRegistration(form: FormData): Promise<State> {
    return submitAccount('create', null, form, true);
}

async function submitAccount(intent: Intent, id: string | null, form: FormData, validateOnly = false): Promise<State> {
    if (intent === 'create' && !validateOnly && form.get('registrationConfirmed') !== 'yes') {
        return { error: 'Confirme os dados antes de cadastrar a conta.' };
    }
    if (intent !== 'create') {
        const authorize = intent === 'self' ? getCurrentUser : requireAdmin;
        if (!await authorize().catch(handleUnavailableSession)) return { error: apiUnavailableMessage };
    }

    if (intent !== 'create' && intent !== 'self' && !uuid.safeParse(id).success) return { error: 'Conta inválida.' };
    const target = intent === 'self' ? '/api/auth/me' : `/api/users/${id}`;
    const role = form.get('role');
    const sectorId = form.get('sectorId');
    const sector = role === 'admin' ? {} : { sectorId };
    const permissions = form.has('editPermissions') ? form.getAll('permission').map(value => {
        const [resource, operation] = String(value).split(':');
        return { resource, operation };
    }) : undefined;

    try {
        const api = await getServerApi();
        switch (intent) {
            case 'create':
            case 'self':
            case 'profile': {
                const email = form.get('email');
                if (intent === 'create') {
                    const profile = accountIdentitySchema.safeParse({ name: form.get('name'), email });
                    if (!profile.success) return { error: 'Informe um nome válido e confira o e-mail.' };
                    const response = await api.post<ApiResponse<User & { activation: DeliveryCode }>>(validateOnly ? '/api/users/validate' : '/api/users', {
                        ...profile.data, role, permissions, ...(role === 'admin' ? { sectorIds: form.getAll('sectorIds') } : sector),
                    });
                    if (validateOnly) return response.data.error === null && response.data.data === null ? { validated: true } :
                        { error: 'Não foi possível validar o cadastro da conta.' };
                    const { data } = response;
                    if (!data.data) return { error: 'Não foi possível confirmar a criação da conta.' };
                    revalidatePath('/users');
                    revalidatePath('/sectors');
                    return { delivery: { ...data.data.activation, activation: true, name: data.data.name, userCode: data.data.code } };
                }

                const profile = accountIdentitySchema.partial({ name: true }).safeParse({
                    email, name: form.get('name') ?? undefined,
                });
                if (!profile.success) return { error: 'Confira o nome e o e-mail.' };
                const changingRole = intent === 'profile' && form.get('roleChanged') === 'yes';
                if (changingRole && form.get('confirmRole') !== 'on') {
                    return { error: 'Confirme a alteração do perfil de acesso.' };
                }
                const access = intent === 'profile' ? {
                    role: changingRole ? role : undefined,
                    sectorId: sectorId ?? undefined,
                    sectorIds: form.has('editSectors') ? form.getAll('sectorIds') : undefined,
                    permissions,
                } : undefined;
                const method = intent === 'self' ? 'patch' : 'put';
                const avatar = form.get('avatar');
                const currentPassword = intent === 'self' ? form.get('currentPassword') : null;
                const removeAvatar = form.get('removeAvatar') === 'on';
                const fields = {
                    ...profile.data, access, removeAvatar: removeAvatar ? true : undefined,
                    currentPassword: typeof currentPassword === 'string' && currentPassword ? currentPassword : undefined,
                };
                if (avatar instanceof File && avatar.size > 0) {
                    if (avatar.size > 5 * 1024 * 1024) return { error: messages['Avatar is too large'] };
                    const payload = new FormData();
                    payload.set('email', profile.data.email);
                    if (profile.data.name !== undefined) payload.set('name', profile.data.name);
                    payload.set('avatar', avatar);
                    if (access) payload.set('access', JSON.stringify(access));
                    if (fields.currentPassword) payload.set('currentPassword', fields.currentPassword);
                    if (removeAvatar) payload.set('removeAvatar', 'true');
                    await api[method](target, payload, {
                        headers: { 'Content-Type': 'multipart/form-data' },
                    });
                } else await api[method](target, fields);
                break;
            }
            case 'issue': {
                const { data } = await api.post<ApiResponse<DeliveryCode & { activation: boolean; userCode: number }>>(`${target}/reset-code`);
                if (!data.data) return { error: 'Não foi possível confirmar a emissão do código.' };
                return { delivery: data.data };
            }
            case 'deactivate':
                if (form.get('confirm') !== 'on') return { error: 'Confirme a inativação da conta.' };
                await api.delete(target);
                break;
            case 'reactivate':
                await api.post(`${target}/reactivate`);
                break;
            default:
                return { error: 'Operação inválida.' };
        }
    } catch (error) {
        if (getApiClientErrorMessage(error) === 'Permission exceeds the sector administrator limit') {
            return { error: messages['Permission exceeds the sector administrator limit'] };
        }
        if (intent === 'create') {
            const status = isAxiosError(error) ? error.response?.status : undefined;
            if (status === 403) return { error: 'Você não tem permissão para cadastrar essa conta.' };
            if (validateOnly && !status) return { error: 'Não foi possível validar o cadastro da conta. Tente novamente em instantes.' };
            if (error instanceof ApiUnavailableError && error.status !== undefined) {
                return { error: 'O servidor não conseguiu concluir o cadastro. Tente novamente em instantes.' };
            }
            if (!status) return { error: 'Não foi possível confirmar o cadastro. Verifique a conexão e consulte a lista de contas antes de tentar novamente.' };
            return actionError(error, 'Não foi possível criar a conta com os dados informados.');
        }
        return actionError(error, 'Não foi possível atualizar a conta.');
    }
    revalidatePath('/users');
    if (intent === 'self') revalidatePath('/conta');
    if (intent === 'reactivate' || intent === 'deactivate') redirect(`/users/${id}`);
    if (intent === 'profile') {
        revalidatePath('/sectors');
        redirect('/users?salvo=1');
    }
    return { success: 'Alterações salvas.' };
}

export async function sectorAction(id: string | null, _state: State, form: FormData): Promise<State> {
    return submitSector(id, form);
}

export async function validateSectorRegistration(form: FormData): Promise<State> {
    return submitSector(null, form, true);
}

async function submitSector(id: string | null, form: FormData, validateOnly = false): Promise<State> {
    const actor = await (id ? requireMaster() : getCurrentUser()).catch(handleUnavailableSession);
    if (!actor) return { error: apiUnavailableMessage };
    const creationDenied = 'Você não tem permissão para cadastrar setores.';
    if (!id && actor.role !== 'master') return { error: creationDenied };
    if (id !== null && !uuid.safeParse(id).success) return { error: 'Setor inválido.' };
    const name = String(form.get('name') ?? '').trim();
    try {
        const api = await getServerApi();
        if (!name || name.length > 255) return { error: 'Informe um nome com até 255 caracteres.' };
        if (id) await api.put(`/api/sectors/${id}`, { name });
        else if (validateOnly) {
            const response = await api.post('/api/sectors/validate', { name });
            return response.data.error === null && response.data.data === null ? { validated: true } :
                { error: 'Não foi possível validar o cadastro do setor.' };
        } else if (form.get('registrationConfirmed') === 'yes') await api.post('/api/sectors', { name });
        else return { error: 'Confirme os dados antes de cadastrar o setor.' };
    } catch (error) {
        if (!id && isAxiosError(error) && error.response?.status === 403) return { error: creationDenied };
        return actionError(error, 'Não foi possível atualizar o setor.');
    }
    revalidatePath('/sectors');
    revalidatePath('/users');
    return { success: 'Setor atualizado.' };
}
