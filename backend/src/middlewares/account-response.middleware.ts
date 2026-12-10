import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/apperror';
import { catalogNameConflict } from './catalog-name-error';

export const noStore: RequestHandler = (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
};

export const accountError: ErrorRequestHandler = (error, _req, _res, next) => {
    if (error instanceof ZodError) {
        const invalidSector = error.issues.some(issue => issue.path[0] === 'sectorId' || issue.path[0] === 'sectorIds');
        return next(new AppError(invalidSector ? 'Invalid sector selection' : 'Invalid request fields', 400));
    }
    if (error?.cause?.code === '23505' && error.cause.constraint_name === 'users_email_unique') {
        return next(new AppError('Email already registered', 409));
    }
    const conflict = catalogNameConflict(error);
    if (conflict) return next(conflict);
    if (error?.cause?.code === '23505') return next(new AppError('Account or sector already exists', 409));
    next(error);
};
