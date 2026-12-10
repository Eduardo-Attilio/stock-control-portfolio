import { isAxiosError } from 'axios';
import { notFound } from 'next/navigation';
import { ApiUnavailableError, getServerApi, logApiFailure } from '@/lib/server-api';
import { redirectOnAccessError } from '@/services/auth';
import type { ApiResponse } from '@/types/api';
import type { CatalogStatus } from '@/lib/catalog-status';
import type { Category } from '@/types/category';

async function read<T>(path: string, params?: object) {
    try {
        const api = await getServerApi();
        const { data } = await api.get<ApiResponse<T>>(path, { params });
        if (data.data !== null) return data.data;
    } catch (error) {
        redirectOnAccessError(error);
        if (isAxiosError(error) && error.response?.status === 404) notFound();
        if (error instanceof ApiUnavailableError) throw error;
        logApiFailure('Stock Control category request failed', { status: isAxiosError(error) ? error.response?.status : undefined });
        throw new ApiUnavailableError();
    }
    logApiFailure('Stock Control API returned no category data');
    throw new ApiUnavailableError();
}

export const categoryService = {
    getAllCategories: (includeProductCount = false, status?: CatalogStatus) => read<Category[]>('/api/categories', { includeProductCount, status }),
    getCategoryById: (id: string) => read<Category>(`/api/categories/${id}`),
};
