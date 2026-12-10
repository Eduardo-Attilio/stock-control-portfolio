import type { RequestHandler } from 'express';
import * as schema from '../validators/move.validator';
import * as service from '../services/move.service';
import { deny, withActor } from '../services/account-policy';
import { allowsOperation, withOperation } from '../services/operation-policy';

import { productOptions } from '../services/product.service';

export const listProductOptions: RequestHandler = async (req, res) => {
    const data = await withActor(req.identity!, undefined, async (tx, actor) => {
        if (!await allowsOperation(tx, actor, 'moves', 'create_in') &&
            !await allowsOperation(tx, actor, 'moves', 'create_out') && !await allowsOperation(tx, actor, 'moves', 'adjust')) deny();
        return productOptions(tx, schema.productOptionsSchema.parse(req.query).name);
    });
    res.json({ error: null, data });
};

export const addMove: RequestHandler = async (req, res) => {
    const { move } = await withActor(req.identity!, undefined, async (tx, actor) => {
        if (!await allowsOperation(tx, actor, 'moves', 'create_in') &&
            !await allowsOperation(tx, actor, 'moves', 'create_out')) deny();
        return service.recordMove(tx, actor, { ...schema.createMoveSchema.parse(req.body), nature: 'normal' });
    });
    res.status(201).json({ error: null, data: move });
};

export const addAdjustment: RequestHandler = async (req, res) => {
    const { move } = await withOperation(req.identity!, 'moves', 'adjust', (tx, actor) => {
        return service.recordMove(tx, actor, { ...schema.adjustmentSchema.parse(req.body), nature: 'adjustment' });
    });
    res.status(201).json({ error: null, data: move });
};

export const addCorrection: RequestHandler = async (req, res) => {
    const { move } = await withOperation(req.identity!, 'moves', 'correct', (tx, actor) => {
        return service.correctMove(tx, actor, schema.correctionSchema.parse(req.body));
    });
    res.status(201).json({ error: null, data: move });
};

export const addReversal: RequestHandler = async (req, res) => {
    const { move } = await withOperation(req.identity!, 'moves', 'reverse', (tx, actor) => {
        const { originalMoveId, justification } = schema.reversalSchema.parse(req.body);
        return service.reverseMove(tx, actor, originalMoveId, justification);
    });
    res.status(201).json({ error: null, data: move });
};

export const listMoves: RequestHandler = async (req, res) => {
    const result = await withOperation(req.identity!, 'moves', 'read', (tx, actor) =>
        service.listMoves(tx, actor, schema.listMovesSchema.parse(req.query)));
    res.json({ error: null, ...result });
};
