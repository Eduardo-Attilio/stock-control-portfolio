import { limitValidation } from '../middlewares/validation-budget.middleware';
import { Router } from 'express';
import { requireAdmin } from '../middlewares/auth.middleware';
import { noStore, accountError } from '../middlewares/account-response.middleware';
import { catalogStatusSchema, confirmPurgeSchema } from '../validators/catalog-status.validator';
import { requireMaster } from '../services/account-policy';
import { sectorSchema, sectorTransferSchema, userIdSchema } from '../validators/user.validator';
import * as service from '../services/sector.service';

const router = Router();
router.use(noStore, requireAdmin);
router.get('/', async (req, res) => {
    res.json({ error: null, data: await service.listSectors(req.identity!, catalogStatusSchema.optional().parse(req.query.status)) });
});
router.post('/', async (req, res) => {
    const { name } = sectorSchema.parse(req.body);
    res.status(201).json({ error: null, data: await service.createSector(req.identity!, name) });
});
router.post('/validate', limitValidation, async (req, res) => {
    const { name } = sectorSchema.parse(req.body);
    await service.validateSectorCreation(req.identity!, name);
    res.json({ error: null, data: null });
});
router.put('/:id', async (req, res) => {
    const { id } = userIdSchema.parse(req.params);
    res.json({ error: null, data: await service.editSector(req.identity!, id, sectorSchema.parse(req.body)) });
});
router.put('/:id/administrator', async (req, res) => {
    requireMaster(req.user!);
    const { id } = userIdSchema.parse(req.params);
    const { fromAdminId, toAdminId } = sectorTransferSchema.parse(req.body);
    await service.transferAssignment(req.identity!, id, fromAdminId, toAdminId);
    res.json({ error: null, data: null });
});
router.delete('/:id', async (req, res) => {
    const { id } = userIdSchema.parse(req.params);
    res.json({ error: null, data: await service.editSector(req.identity!, id, { active: false }) });
});
router.post('/:id/reactivate', async (req, res) => {
    const { id } = userIdSchema.parse(req.params);
    res.json({ error: null, data: await service.editSector(req.identity!, id, { active: true }) });
});
router.delete('/:id/permanent', async (req, res) => {
    requireMaster(req.user!);
    confirmPurgeSchema.parse(req.body);
    const { id } = userIdSchema.parse(req.params);
    await service.purgeSector(req.identity!, id);
    res.json({ error: null, data: null });
});
router.use(accountError);
export default router;
