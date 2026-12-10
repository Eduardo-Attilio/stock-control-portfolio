import { ApiUnavailableError, getServerApi, logApiFailure, readApiPage } from '@/lib/server-api';
import { redirectOnAccessError } from '@/services/auth';
import type { ApiResponse } from '@/types/api';
import type { CatalogStatus } from '@/lib/catalog-status';
import type { Product } from '@/types/product';
import { notFound } from 'next/navigation';
import { isAxiosError } from 'axios';

async function read<T>(path: string, params?: object) {
    try {
        const api = await getServerApi();
        const { data } = await api.get<ApiResponse<T> & { total?: number }>(path, { params });
        if (data.data !== null) return { ...data, data: data.data };
    } catch (error) {
        redirectOnAccessError(error);
        if (isAxiosError(error) && error.response?.status === 404) notFound();
        if (error instanceof ApiUnavailableError) throw error;
        logApiFailure('Stock Control product request failed', { status: isAxiosError(error) ? error.response?.status : undefined });
        throw new ApiUnavailableError();
    }
    logApiFailure('Stock Control API returned no product data');
    throw new ApiUnavailableError();
}

export const productService = {
    getProducts: (offset: number, limit: number, name?: string, categoryId?: string, status?: CatalogStatus) =>
        read<Product[]>('/api/products', { offset, limit, name, categoryId, status }).then(readApiPage),
    getProductById: (id: string) => read<Product>(`/api/products/${id}`).then(({ data }) => data),
    getCategoryOptions: (operation: 'read' | 'create' | 'update', status?: CatalogStatus) =>
        read<{ id: string; name: string }[]>('/api/products/category-options', { operation, status }).then(({ data }) => data),
};
