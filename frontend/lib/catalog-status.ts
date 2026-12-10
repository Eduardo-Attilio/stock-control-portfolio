export type CatalogStatus = 'all' | 'active' | 'inactive';

export function getCatalogStatus(value: unknown): CatalogStatus {
    return value === 'active' || value === 'inactive' ? value : 'all';
}
