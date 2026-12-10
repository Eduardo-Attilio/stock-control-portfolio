import { Router } from "express";
import * as moveController from '../controllers/move.controller';

const router = Router();

// POST /api/moves - Create new move
router.post('/', moveController.addMove);
router.post('/adjustments', moveController.addAdjustment);
router.post('/corrections', moveController.addCorrection);
router.post('/reversals', moveController.addReversal);

// GET /api/moves - List all moves (with pagination)
router.get('/product-options', moveController.listProductOptions);
router.get('/', moveController.listMoves);

export default router;
