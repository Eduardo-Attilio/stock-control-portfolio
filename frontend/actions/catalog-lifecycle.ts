'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { apiUnavailableMessage, getApiClientErrorMessage, getServerApi } from '@/lib/server-api';
import { handleUnavailableSession, redirectOnAccessError, requireCapability, requireMaster } from '@/services/auth';
import { deleteProductAction } from './product';
import { deleteCategoryAction } from './category';

const lifecycleErrors: Record<string, string> = {
    'Sector is still in use': 'O setor ainda está vinculado a funcionários ou administradores.',
    'Reative a categoria antes de reativar este produto.': 'Reative a categoria antes de reativar este produto.',
    'Só é possível excluir definitivamente um produto inativo, sem saldo e sem movimentações.':
        'Só é possível excluir definitivamente um produto inativo, sem saldo e sem movimentações.',
    'Só é possível excluir definitivamente uma categoria inativa e sem produtos vinculados.':
        'Só é possível excluir definitivamente uma categoria inativa e sem produtos vinculados.',
    'Só é possível excluir definitivamente um setor inativo, sem vínculos e sem referências históricas.':
        'Só é possível excluir definitivamente um setor inativo, sem vínculos e sem referências históricas.',
};

export async function catalogLifecycleAction(resource: 'products' | 'categories' | 'sectors', id: string,
    intent: 'deactivate' | 'reactivate' | 'purge') {
    if (!z.uuid().safeParse(id).success || !['products', 'categories', 'sectors'].includes(resource) ||
        !['deactivate', 'reactivate', 'purge'].includes(intent)) return { error: 'Confira o cadastro e a operação selecionada.' };

    if (intent === 'deactivate' && resource === 'products') return deleteProductAction(id);
    if (intent === 'deactivate' && resource === 'categories') return deleteCategoryAction(id);

    const actor = await (intent === 'purge' || resource === 'sectors' ? requireMaster() :
        requireCapability(resource, 'deactivate')).catch(handleUnavailableSession);
    if (!actor) return { error: apiUnavailableMessage };

    try {
        const api = await getServerApi();
        const path = `/api/${resource}/${id}`;
        if (intent === 'reactivate') await api.post(`${path}/reactivate`);
        else if (intent === 'purge') await api.delete(`${path}/permanent`, { data: { confirm: true } });
        else await api.delete(path);
    } catch (error) {
        redirectOnAccessError(error);
        const message = getApiClientErrorMessage(error);
        return { error: message && Object.hasOwn(lifecycleErrors, message) ? lifecycleErrors[message] :
            'Não foi possível concluir a operação. Atualize a listagem e tente novamente.' };
    }
    revalidatePath(`/${resource}`);
    if (resource === 'products') revalidatePath('/dashboard');
    if (resource === 'sectors') revalidatePath('/users');
    return { error: null };
}
