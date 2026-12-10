import { Router } from 'express';
import * as auth from '../controllers/auth.controller';
import { authenticateSession, requirePersonalPassword } from '../middlewares/auth.middleware';
import { noStore, accountError } from '../middlewares/account-response.middleware';
import { uploadAvatar } from '../middlewares/upload.middleware';

const router = Router();
router.use(noStore);
router.post('/login', auth.login);
router.post('/activate', auth.activate);
router.post('/reset-password', auth.reset);
router.use(authenticateSession);
router.get('/me', auth.getMe);
router.post('/logout', auth.logout);
router.post('/activate/password', auth.finishActivation);
router.use(requirePersonalPassword);
router.get('/avatars/:id', auth.avatar);
router.patch('/me', uploadAvatar, auth.editMe);
router.post('/change-password', auth.changePassword);
router.use(accountError);

export default router;
