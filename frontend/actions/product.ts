'use server';

import { forbidden, redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { isAxiosError } from 'axios';
import { ApiUnavailableError, apiUnavailableMessage, getApiClientErrorMessage, getServerApi } from '@/lib/server-api';
import { can, landingPath, movementDirections } from '@/lib/access';
import { getFieldErrors } from '@/lib/utils';
import { getCatalogStatus, type CatalogStatus } from '@/lib/catalog-status';
import { normalizeProductSearch } from '@/lib/product-search';
import { acquisitionCost, acquisitionCostApiError, productSchema } from '@/schemas/product';
import { positiveQuantity } from '@/schemas/move';
import { getCurrentUser, handleUnavailableSession, redirectOnAccessError, requireCapability } from '@/services/auth';
import type { ApiListResponse } from '@/types/api';
import type { ProductOption } from '@/types/product';

type ProductActionState = { error: string; fieldErrors?: Record<string, string[]>; success?: string; canCreateEntry?: boolean; validated?: true };

const entryDenied = 'A entrada inicial exige permissão para criar entradas. Informe estoque inicial zero para cadastrar o produto.';
const creationDenied = 'Você não tem permissão para cadastrar produtos.';

export async function upsertProductAction(previousState: ProductActionState, form: FormData): Promise<ProductActionState> {
    return submitProduct(form, previousState);
}

export async function validateProductRegistration(form: FormData): Promise<ProductActionState> {
    return submitProduct(form, { error: '' }, true);
}

async function submitProduct(form: FormData, previousState: ProductActionState, validateOnly = false): Promise<ProductActionState> {
    const id = validateOnly ? null : form.get('id');
    if (!id && !validateOnly && form.get('registrationConfirmed') !== 'yes') return { error: 'Confirme os dados antes de cadastrar o produto.' };
    const actor = await (id ? requireCapability('products', 'update') : getCurrentUser()).catch(handleUnavailableSession);
    if (!actor) return { error: apiUnavailableMessage, canCreateEntry: previousState.canCreateEntry };
    if (!id && !can(actor, 'products', 'create')) return { error: creationDenied };
    if (id && !z.uuid().safeParse(id).success) return { error: 'Informe um identificador de produto válido.' };
    const partial = Boolean(id);
    const canCreateEntry = !partial && can(actor, 'moves', 'create_in');
    const entries = Object.entries(productSchema.shape).flatMap(([key]) => {
        const value = form.get(key);
        if (id && key === 'quantity') return [];
        return typeof value === 'string' && value.trim() ? [[key, value.trim()]] : [];
    });
    const validation = (partial ? productSchema.omit({ quantity: true }).partial() : productSchema)
        .safeParse(Object.fromEntries(entries));
    if (!validation.success) return { error: 'Confira os campos do produto.', fieldErrors: getFieldErrors(validation.error), canCreateEntry };
    let unitPrice: string | undefined;
    if (!id && 'quantity' in validation.data && positiveQuantity.safeParse(validation.data.quantity).success) {
        if (!canCreateEntry) return { error: entryDenied, canCreateEntry };
        const cost = acquisitionCost.safeParse(form.get('unitPrice'));
        if (!cost.success) return { error: 'Confira o custo de aquisição.', fieldErrors: { unitPrice: cost.error.issues.map(issue => issue.message) }, canCreateEntry };
        unitPrice = cost.data;
    }
    if (!Object.keys(validation.data).length) return { error: 'Preencha pelo menos um campo para editar.' };

    try {
        const api = await getServerApi();
        if (id) await api.put(`/api/products/${id}`, validation.data);
        else {
            const response = await api.post(validateOnly ? '/api/products/validate' : '/api/products',
                { quantity: '0', ...validation.data, ...(unitPrice !== undefined && { unitPrice }) });
            if (validateOnly) return response.data.error === null && response.data.data === null ? { error: '', validated: true, canCreateEntry } :
                { error: 'Não foi possível validar o cadastro do produto.', canCreateEntry };
        }
    } catch (error) {
        if (!partial && unitPrice !== undefined && isAxiosError(error) && error.response?.status === 403) {
            const latest = await getCurrentUser({ fresh: true }).catch(handleUnavailableSession);
            if (!latest) return { error: apiUnavailableMessage, canCreateEntry };
            if (can(latest, 'products', 'create') && !can(latest, 'moves', 'create_in')) {
                return { error: entryDenied, canCreateEntry: false };
            }
        }
        if (!partial && isAxiosError(error) && error.response?.status === 403) return { error: creationDenied, canCreateEntry };
        redirectOnAccessError(error);
        if (error instanceof ApiUnavailableError) return { error: 'Não foi possível salvar o produto. Tente novamente mais tarde.', canCreateEntry };
        const message = getApiClientErrorMessage(error);
        if (message === 'Product name already registered') {
            return { error: 'Já existe um produto cadastrado com esse nome.', canCreateEntry };
        }
        const costError = unitPrice !== undefined ? acquisitionCostApiError(message) : undefined;
        if (costError) return { error: 'Confira o custo de aquisição.', fieldErrors: { unitPrice: [costError] }, canCreateEntry };
        if (message === 'Maximum stock must be at least the minimum stock') {
            return { error: 'A quantidade máxima deve ser maior ou igual à mínima.', canCreateEntry };
        }
        if (message === 'Active product not found') return { error: 'Produto não encontrado ou inativo.', canCreateEntry };
        if (message === 'Reative o produto antes de editá-lo.' ||
            message === 'O nome, a categoria e a unidade de medida do produto estão protegidos pelo histórico de estoque.') {
            return { error: message, canCreateEntry };
        }
        if (message === 'Category not found') return { error: 'Selecione uma categoria ativa.', canCreateEntry };
        return { error: 'Não foi possível salvar o produto. Confira os campos.', canCreateEntry };
    }
    revalidatePath('/products');
    revalidatePath('/dashboard');
    if (unitPrice !== undefined) revalidatePath('/moves');
    if (id && !can(actor, 'products')) return { error: '', success: 'Produto atualizado.' };
    redirect(can(actor, 'products') ? '/products' : landingPath(actor));
}

export async function deleteProductAction(id: string) {
    if (!await requireCapability('products', 'deactivate').catch(handleUnavailableSession)) {
        return { error: apiUnavailableMessage };
    }
    if (!z.uuid().safeParse(id).success) return { error: 'Informe um identificador de produto válido.' };
    try {
        const api = await getServerApi();
        await api.delete(`/api/products/${id}`);
    } catch (error) {
        redirectOnAccessError(error);
        if (error instanceof ApiUnavailableError) return { error: 'Não foi possível inativar o produto. Tente novamente mais tarde.' };
        const message = getApiClientErrorMessage(error);
        if (isAxiosError(error) && error.response?.status === 409 && message &&
            /^Não é possível inativar este produto enquanto houver saldo em estoque\.(?: Estoque disponível: \d+(?:,\d+)? (?:unidades?|kg|g|l|ml)\.)?$/.test(message)) {
            revalidatePath('/products');
            return { error: message };
        }
        return { error: 'Não foi possível inativar o produto. Confira se ele está ativo.' };
    }
    revalidatePath('/products');
    revalidatePath('/dashboard');
    return { error: null };
}

export async function searchProductsAction(term: string) {
    const user = await getCurrentUser().catch(handleUnavailableSession);
    if (!user) return { error: apiUnavailableMessage, data: [] };
    if (!movementDirections(user).length && !can(user, 'moves', 'adjust')) forbidden();
    return readProductOptions('/api/moves/product-options', term);
}

export async function searchCatalogProductsAction(term: string, categoryId?: string, status?: CatalogStatus) {
    if (!await requireCapability('products').catch(handleUnavailableSession)) {
        return { error: apiUnavailableMessage, data: [] };
    }
    if (categoryId && !z.uuid().safeParse(categoryId).success) return { data: [] };
    return readProductOptions('/api/products/name-options', term, categoryId, getCatalogStatus(status));
}

async function readProductOptions(path: string, term: string, categoryId?: string, status?: CatalogStatus) {
    const name = normalizeProductSearch(term);
    if (name.length < 2 || name.length > 255) return { data: [] };
    try {
        const api = await getServerApi();
        const { data } = await api.get<ApiListResponse<ProductOption>>(path, { params: { name, categoryId, status } });
        return { data: data.data };
    } catch (error) {
        redirectOnAccessError(error);
        return { error: 'Não foi possível buscar os produtos.', data: [] };
    }
}
