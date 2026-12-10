import { isNotNull, isNull, type AnyColumn } from 'drizzle-orm';
import type { CatalogStatus } from '../validators/catalog-status.validator';

export function catalogStatus(deletedAt: AnyColumn, status: CatalogStatus) {
    if (status === 'all') return undefined;
    return status === 'active' ? isNull(deletedAt) : isNotNull(deletedAt);
}
