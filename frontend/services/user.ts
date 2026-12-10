import { ApiUnavailableError, getServerApi, logApiFailure, readApiPage } from '@/lib/server-api';
import { redirectOnAccessError } from '@/services/auth';
import type { ApiResponse } from '@/types/api';
import type { CatalogStatus } from '@/lib/catalog-status';
import type { Profile, Role, Sector, User } from '@/types/user';
import { isAxiosError } from 'axios';
import { notFound } from 'next/navigation';

type UserFilters = {
    offset: number; limit: number; status: CatalogStatus;
    name?: string; role?: Role; sectorId?: string;
};

async function read<T>(path: string, params?: object) {
    try {
        const api = await getServerApi();
        const { data } = await api.get<ApiResponse<T> & { total?: number }>(path, { params });
        if (data.data !== null) return { ...data, data: data.data };
    } catch (error) {
        redirectOnAccessError(error);
        if (isAxiosError(error) && error.response?.status === 404) notFound();
        if (error instanceof ApiUnavailableError) throw error;
        logApiFailure('Stock Control account or sector request failed', { status: isAxiosError(error) ? error.response?.status : undefined });
        throw new ApiUnavailableError();
    }
    logApiFailure('Stock Control API returned no account or sector data');
    throw new ApiUnavailableError();
}

export const userService = {
    getUsers: (filters: UserFilters) => read<(User & { sectorIds: string[] })[]>('/api/users', filters).then(readApiPage),
    getUserById: (id: string) => read<Profile>(`/api/users/${encodeURIComponent(id)}`).then(({ data }) => data),
    getSectors: (status?: CatalogStatus) => read<Sector[]>('/api/sectors', { status }).then(({ data }) => data),
};
