import { eq } from 'drizzle-orm';
import { db } from './connection';
import { users } from './schema';
import { profileSchema } from '../validators/user.validator';
import { provision } from '../services/user.service';
import { issueCode } from '../services/credential.service';
import { AppError } from '../utils/apperror';

export async function provisionMaster(name: string, email: string) {
    const profile = profileSchema.parse({ name, email });
    return db.transaction(async tx => {
        const [master] = await tx.select({ id: users.id, userCode: users.code, email: users.email, pending: users.mustChangePassword })
            .from(users).where(eq(users.role, 'master')).for('update');
        if (master) {
            if (!master.pending || master.email !== email) throw new AppError('Installation master already exists', 409);
            return { ...await issueCode(tx, master.id, master.id, true), userCode: master.userCode };
        }
        // The partial unique index arbitrates simultaneous first-time provisioning.
        const account = await provision(tx, { ...profile, role: 'master', sectorId: null });
        return { ...account.activation, userCode: account.code };
    });
}
