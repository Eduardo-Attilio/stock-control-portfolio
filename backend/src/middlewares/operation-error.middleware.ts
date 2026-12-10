import type { ErrorRequestHandler } from 'express';
import { AppError } from '../utils/apperror';
import { catalogNameConflict } from './catalog-name-error';

export const operationError: ErrorRequestHandler = (error, _req, _res, next) => {
    const conflict = catalogNameConflict(error);
    if (conflict) return next(conflict);
    if (error?.cause?.constraint_name === 'products_stock_limits') {
        return next(new AppError('Maximum stock must be at least the minimum stock', 400));
    }
    if (error?.cause?.constraint_name === 'stock_history_balance') {
        return next(new AppError('Correction would make historical stock negative', 409));
    }
    if (error?.cause?.constraint_name === 'stock_history_mismatch') {
        return next(new AppError('Legacy movement history cannot be reconciled', 409));
    }
    if (error?.cause?.constraint_name === 'stock_cost_basis') {
        return next(new AppError('No valid stock cost basis', 409));
    }
    next(error);
};
