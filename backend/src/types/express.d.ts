import type { Account, Identity } from '../services/account-policy';

declare global {
    namespace Express {
        interface Request {
            user?: Account;
            identity?: Identity;
        }
    }
}
