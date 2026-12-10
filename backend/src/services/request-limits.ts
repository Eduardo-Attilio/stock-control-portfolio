import { AppError } from '../utils/apperror';

const minute = 60_000;
export const credentialRestrictionMs = 3 * minute;
const capacity = 4096;

type Window = { until: number; count: number; pending: number };

export function retryAfter(seconds: number) {
    return Object.assign(new AppError('Too many attempts', 429), { retryAfter: seconds });
}

export class RequestBudget {
    private readonly windows = new Map<string, Window>();
    private nextCleanup = 0;

    constructor(private readonly duration: number, private readonly limit: number,
        private readonly now = Date.now, private readonly maxEntries = capacity) { }

    private get(key: string) {
        const time = this.now();
        if (time >= this.nextCleanup) {
            for (const [name, window] of this.windows) {
                if (!window.pending && window.until <= time) this.windows.delete(name);
            }
            this.nextCleanup = time + Math.min(this.duration, minute);
        }

        let window = this.windows.get(key);
        if (!window || (!window.pending && window.until <= time)) {
            if (!window && this.windows.size >= this.maxEntries) throw retryAfter(60);
            window = { until: time + this.duration, count: 0, pending: 0 };
            this.windows.set(key, window);
        }
        if (window.count >= this.limit) throw retryAfter(Math.max(1, Math.ceil((window.until - time) / 1000)));
        if (window.count + window.pending >= this.limit) throw retryAfter(1);
        return window;
    }

    charge(key: string) {
        this.get(key).count++;
    }

    async attempt<T>(key: string, action: () => Promise<T>, failed: (error: unknown) => boolean) {
        const window = this.get(key);
        window.pending++;
        try {
            const value = await action();
            window.count = 0;
            window.until = this.now() + this.duration;
            return value;
        } catch (error) {
            if (failed(error)) {
                window.count++;
                if (window.count === this.limit) window.until = this.now() + this.duration;
            }
            throw error;
        } finally {
            window.pending--;
            if (!window.pending && !window.count) this.windows.delete(key);
        }
    }
}

const origins = new RequestBudget(minute, 120);
const distributed = new RequestBudget(minute, 360);
const credentials = new RequestBudget(credentialRestrictionMs, 5);
let active = 0;

const auditWindows = new Map<string, number>();
function logSecurityEvent(flow: string, event: 'rejected' | 'limited') {
    const time = Date.now();
    const key = flow + '/' + event;
    if ((auditWindows.get(key) ?? 0) > time) return;
    auditWindows.set(key, time + minute);
    process.stderr.write(JSON.stringify({ event: 'authentication_' + event, flow }) + '\n');
}

export async function credentialAttempt<T>(flow: string, account: string, origin: string, action: () => Promise<T>) {
    try {
        return await credentials.attempt(JSON.stringify([flow, account, origin]), async () => {
            origins.charge(origin);
            distributed.charge('all');
            if (active >= 12) throw retryAfter(1);
            active++;
            try {
                return await action();
            } finally {
                active--;
            }
        }, error => error instanceof AppError && error.statusCode === 401);
    } catch (error) {
        if (error instanceof AppError && (error.statusCode === 401 || error.statusCode === 429)) {
            logSecurityEvent(flow, error.statusCode === 401 ? 'rejected' : 'limited');
        }
        throw error;
    }
}
