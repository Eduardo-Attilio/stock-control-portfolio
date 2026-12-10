import { catalogNameConflictMessages, catalogNameIndexes } from '../utils/catalog-name';
import { AppError } from '../utils/apperror';

export function catalogNameConflict(error: unknown) {
    if (!(error instanceof Error)) return;
    const cause = error.cause instanceof Error ? error.cause : error;
    if (cause.name !== 'PostgresError' || !('code' in cause) || cause.code !== '23505' ||
        !('constraint_name' in cause)) return;

    switch (cause.constraint_name) {
        case catalogNameIndexes.products: return new AppError(catalogNameConflictMessages.products, 409);
        case catalogNameIndexes.categories: return new AppError(catalogNameConflictMessages.categories, 409);
        case catalogNameIndexes.sectors: return new AppError(catalogNameConflictMessages.sectors, 409);
    }
}
