import { isAxiosError } from 'axios';
import { ApiUnavailableError, getServerApi, logApiFailure, readApiPage } from '@/lib/server-api';
import { redirectOnAccessError } from '@/services/auth';
import type { ApiPageResponse } from '@/types/api';
import type { Move, MoveNature, MoveType } from '@/types/move';

type Filters = {
    offset?: number; limit?: number; type?: MoveType; nature?: MoveNature; id?: string; originalMoveId?: string;
    startDate?: string; endDate?: string;
};

export const moveService = {
    async getMoves(params: Filters) {
        try {
            const api = await getServerApi();
            const { data } = await api.get<ApiPageResponse<Move>>('/api/moves', { params });
            return readApiPage(data);
        } catch (error) {
            redirectOnAccessError(error);
            if (error instanceof ApiUnavailableError) throw error;
            logApiFailure('Stock Control movement request failed', { status: isAxiosError(error) ? error.response?.status : undefined });
            throw new ApiUnavailableError();
        }
    },
};
