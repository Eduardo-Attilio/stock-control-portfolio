import { isAxiosError } from 'axios';
import { z } from 'zod';
import { getServerApi } from '@/lib/server-api';

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) return new Response(null, { status: 404, headers });
    try {
        const api = await getServerApi();
        const image = await api.get<ArrayBuffer>('/api/auth/avatars/' + id, {
            responseType: 'arraybuffer', maxContentLength: 5 * 1024 * 1024, signal: request.signal,
        });
        return new Response(new Uint8Array(image.data), {
            headers: { ...headers, 'Content-Type': String(image.headers['content-type']) },
        });
    } catch (error) {
        const status = isAxiosError(error) ? error.response?.status : undefined;
        return new Response(null, { status: status && [401, 403, 404].includes(status) ? status : 503, headers });
    }
}
