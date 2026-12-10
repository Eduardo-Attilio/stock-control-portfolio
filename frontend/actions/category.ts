'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { isAxiosError } from 'axios';
import { z } from 'zod';
import { ApiUnavailableError, apiUnavailableMessage, getApiClientErrorMessage, getServerApi } from '@/lib/server-api';
import { can, landingPath } from '@/lib/access';
import { getFieldErrors } from '@/lib/utils';
import { categorySchema } from '@/schemas/category';
import { getCurrentUser, handleUnavailableSession, redirectOnAccessError, requireCapability } from '@/services/auth';

type CategoryActionState = { error?: string; fieldErrors?: Record<string, string[]>; success?: string; validated?: true };
const creationDenied = 'Você não tem permissão para cadastrar categorias.';

export async function upsertCategoryAction(_state: unknown, form: FormData): Promise<CategoryActionState> {
    return submitCategory(form);
}

export async function validateCategoryRegistration(form: FormData): Promise<CategoryActionState> {
    return submitCategory(form, true);
}

async function submitCategory(form: FormData, validateOnly = false): Promise<CategoryActionState> {
    const id = validateOnly ? null : form.get('id');
    if (!id && !validateOnly && form.get('registrationConfirmed') !== 'yes') return { error: 'Confirme os dados antes de cadastrar a categoria.' };
    const user = await (id ? requireCapability('categories', 'update') : getCurrentUser()).catch(handleUnavailableSession);
    if (!user) return { error: apiUnavailableMessage };
    if (!id && !can(user, 'categories', 'create')) return { error: creationDenied };
    if (id && !z.uuid().safeParse(id).success) return { error: 'Informe um identificador de categoria válido.' };
    const validation = categorySchema.safeParse({ name: form.get('name') });
    if (!validation.success) return { error: 'Confira o nome da categoria.', fieldErrors: getFieldErrors(validation.error) };

    try {
        const api = await getServerApi();
        if (id) await api.put(`/api/categories/${id}`, validation.data);
        else {
            const response = await api.post(validateOnly ? '/api/categories/validate' : '/api/categories', validation.data);
            if (validateOnly) return response.data.error === null && response.data.data === null ? { validated: true } :
                { error: 'Não foi possível validar o cadastro da categoria.' };
        }
    } catch (error) {
        if (!id && isAxiosError(error) && error.response?.status === 403) return { error: creationDenied };
        redirectOnAccessError(error);
        if (error instanceof ApiUnavailableError) return { error: 'Não foi possível salvar a categoria. Tente novamente mais tarde.' };
        if (isAxiosError(error) && error.response?.status === 404) return { error: 'Categoria não encontrada ou inativa.' };
        const message = getApiClientErrorMessage(error);
        if (message === 'Reative a categoria antes de editá-la.' ||
            message === 'O nome da categoria está protegido pelo histórico de estoque.') return { error: message };
        if (message === 'Category name already registered') {
            return { error: 'Já existe uma categoria cadastrada com esse nome.' };
        }
        return { error: 'Não foi possível salvar a categoria. Confira os dados e se ela está ativa.' };
    }
    revalidatePath('/categories');
    if (id && !can(user, 'categories')) return { success: 'Categoria atualizada.' };
    redirect(can(user, 'categories') ? '/categories' : landingPath(user));
}

export async function deleteCategoryAction(id: string) {
    if (!await requireCapability('categories', 'deactivate').catch(handleUnavailableSession)) {
        return { error: apiUnavailableMessage };
    }
    if (!z.uuid().safeParse(id).success) return { error: 'Informe um identificador de categoria válido.' };
    try {
        const api = await getServerApi();
        await api.delete(`/api/categories/${id}`);
    } catch (error) {
        redirectOnAccessError(error);
        if (error instanceof ApiUnavailableError) return { error: 'Não foi possível inativar a categoria. Tente novamente mais tarde.' };
        if (getApiClientErrorMessage(error) === 'Category still has active products') {
            return { error: 'A categoria ainda contém produtos ativos.' };
        }
        return { error: 'Não foi possível inativar a categoria. Confira se ela está ativa.' };
    }
    revalidatePath('/categories');
    return { error: null };
}
