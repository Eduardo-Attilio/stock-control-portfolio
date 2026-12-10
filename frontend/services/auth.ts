import { ApiUnavailableError, getServerApi, logApiFailure } from '@/lib/server-api';
import { can } from '@/lib/access';
import type { ApiResponse } from '@/types/api';
import type { Operation, Profile, Resource } from '@/types/user';
import { isAxiosError } from 'axios';
import { forbidden, redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { cache } from 'react';

type ActivationProfile = { id: string; mustChangePassword: true; role?: never };

export function handleUnavailableSession(error: unknown): null {
    if (error instanceof ApiUnavailableError) return null;
    // Preserve Next.js redirects and forbidden responses.
    throw error;
}

export function redirectOnAccessError(error: unknown) {
    if (!isAxiosError(error)) return;
    if (error.response?.status === 401) redirect('/login');
    if (error.response?.status === 403) forbidden();
}

async function readSessionProfile(): Promise<Profile | ActivationProfile | null> {
    if (!(await cookies()).get('session_token')?.value) return null;
    const api = await getServerApi();
    try {
        const { data } = await api.get<ApiResponse<Profile | ActivationProfile>>('/api/auth/me');
        if (data.data) return data.data;
    } catch (error) {
        if (isAxiosError(error) && error.response?.status === 401) return null;
        redirectOnAccessError(error);
        if (error instanceof ApiUnavailableError) throw error;
        logApiFailure('Stock Control profile request failed', { status: isAxiosError(error) ? error.response?.status : undefined });
        throw new ApiUnavailableError();
    }
    logApiFailure('Stock Control API returned no session profile');
    throw new ApiUnavailableError();
}

export const getOptionalSessionProfile = cache(readSessionProfile);

export async function getSessionProfile() {
    const profile = await getOptionalSessionProfile();
    if (!profile) redirect('/login');
    return profile;
}

export async function getCurrentUser({ fresh = false } = {}): Promise<Profile> {
    const profile = await (fresh ? readSessionProfile() : getOptionalSessionProfile());
    if (!profile) redirect('/login');
    if (profile.mustChangePassword) redirect('/primeiro-acesso/senha');
    if (profile.role !== 'master' && profile.role !== 'admin' && profile.role !== 'user') redirect('/login');
    return profile;
}

export async function requireAdmin() {
    const user = await getCurrentUser();
    if (user.role === 'user') forbidden();
    return user;
}

export async function requireMaster() {
    const user = await getCurrentUser();
    if (user.role !== 'master') forbidden();
    return user;
}

export async function requireCapability(resource: Resource, operation: Operation = 'read') {
    const user = await getCurrentUser();
    if (!can(user, resource, operation)) forbidden();
    return user;
}
