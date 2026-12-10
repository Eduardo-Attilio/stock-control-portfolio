import type { RequestHandler } from 'express';
import { RequestBudget } from '../services/request-limits';

const validationBudget = new RequestBudget(60_000, 45);

export const limitValidation: RequestHandler = (req, _res, next) => {
    validationBudget.charge(req.identity!.userId);
    next();
};
