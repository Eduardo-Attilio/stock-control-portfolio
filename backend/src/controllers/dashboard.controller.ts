import type { RequestHandler } from 'express';
import * as service from '../services/dashboard.service';
import { dateRangeSchema } from '../validators/date-range.validator';
import { requireMaster, withActor } from '../services/account-policy';
import { withOperation } from '../services/operation-policy';

export const getInventoryValue: RequestHandler = async (req, res) => {
    const totalValue = await withActor(req.identity!, undefined, service.getInventoryValue);
    res.json({ error: null, data: { totalValue } });
};

export const getMovesSummary: RequestHandler = async (req, res) => {
    const data = await withOperation(req.identity!, 'dashboard', 'read', (tx, actor) =>
        service.getMovesSummary(tx, actor, dateRangeSchema.parse(req.query)));
    res.json({ error: null, data });
};

export const getMovesGraph: RequestHandler = async (req, res) => {
    const data = await withActor(req.identity!, undefined, (tx, actor) => {
        requireMaster(actor);
        return service.getMovesGraph(tx, actor, dateRangeSchema.parse(req.query));
    });
    res.json({ error: null, data });
};

export const getLowStockProducts: RequestHandler = async (req, res) => {
    const data = await withOperation(req.identity!, 'dashboard', 'read', service.getLowStockProducts);
    res.json({ error: null, data });
};

export const getStagnantProducts: RequestHandler = async (req, res) => {
    const data = await withOperation(req.identity!, 'dashboard', 'read', (tx, actor) =>
        service.getStagnantProducts(tx, actor, dateRangeSchema.parse(req.query)));
    res.json({ error: null, data });
};
