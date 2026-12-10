import { Router, Request, Response } from 'express';
import userRoutes from './user.routes';
import authRoutes from './auth.routes';
import categoriesRoutes from './categories.routes';
import productsRoutes from './products.routes';
import movesRoutes from './moves.routes';
import dashboardRoutes from './dashboard.routes';
import { authenticateSession, requirePersonalPassword } from '../middlewares/auth.middleware';
import sectorRoutes from './sector.routes';
import { noStore } from '../middlewares/account-response.middleware';
import { RequestBudget } from '../services/request-limits';
import { operationError } from '../middlewares/operation-error.middleware';

const router = Router();

router.get('/ping', (req: Request, res: Response) => {
    res.json({ pong: true });
});

router.use('/auth', authRoutes);

const readBudget = new RequestBudget(60_000, 360);
router.use(authenticateSession, requirePersonalPassword, (req, _res, next) => {
    if (req.method === 'GET') readBudget.charge(req.identity!.userId);
    next();
});

router.use('/users', userRoutes);
router.use('/sectors', sectorRoutes);
router.use('/categories', noStore, categoriesRoutes, operationError);
router.use('/products', noStore, productsRoutes, operationError);
router.use('/moves', noStore, movesRoutes, operationError);
router.use('/dashboard', noStore, dashboardRoutes, operationError);

export default router;
