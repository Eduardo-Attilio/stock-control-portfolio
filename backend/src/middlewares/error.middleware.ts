import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { AppError } from "../utils/apperror";
import { acquisitionCostErrors } from "../validators/cost.validator";

export const globalErrorHandler: ErrorRequestHandler = (error, req, res, next) => {
    if (res.headersSent) {
        // The Express fallback closes the response without logging the original error.
        console.error('Request failed after response headers were sent', { method: req.method, route: req.route?.path });
        next(new Error('Response interrupted'));
        return;
    }
    if (error instanceof AppError && error.statusCode >= 400 && error.statusCode < 500) {
        if ('retryAfter' in error && typeof error.retryAfter === 'number') {
            res.set('Retry-After', String(error.retryAfter));
        }
        res.status(error.statusCode).json({
            error: error.message,
            data: null
        });
        return;
    }

    if (error instanceof ZodError || error?.type === 'entity.parse.failed') {
        const issue = error instanceof ZodError && error.issues.length === 1 ? error.issues[0] : null;
        const costError = issue?.code === 'custom' && (issue.path[0] === 'unitPrice' || issue.path[0] === 'correctedUnitPrice')
            ? Object.values(acquisitionCostErrors).find(message => message === issue.message) : undefined;
        res.status(400).json({ error: costError ?? 'Invalid request fields', data: null });
        return;
    }
    if (error?.type === 'entity.too.large') {
        res.status(413).json({ error: 'Request body is too large', data: null });
        return;
    }

    // Database and parser errors can contain bound parameters or request bodies.
    const databaseError = error?.cause?.name === 'PostgresError' ? error.cause : error;
    const code = databaseError?.code;
    const sqlState = databaseError?.name === 'PostgresError' && typeof code === 'string' && /^[A-Z0-9]{5}$/.test(code)
        ? code : undefined;
    console.error('Unhandled request error', { method: req.method, route: req.route?.path, sqlState });
    res.status(500).json({
        error: 'Internal server error',
        data: null
    });
}
