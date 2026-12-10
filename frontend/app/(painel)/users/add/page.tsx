import { forbidden } from 'next/navigation';
import { PageTitle } from '@/components/page-title';
import { UserForm } from '@/components/users/user-form';
import { BackButton } from '@/components/back-button';
import { requireAdmin } from '@/services/auth';
import { userService } from '@/services/user';

export default async function NewUserPage() {
    const actor = await requireAdmin();
    const sectors = await userService.getSectors();
    if (actor.role === 'admin' && !sectors.some(sector => !sector.deletedAt)) forbidden();
    return (
        <div>
            <PageTitle title="Novo usuário" leftSide={<BackButton fallbackUrl="/users" />} />
            <UserForm sectors={sectors} master={actor.role === 'master'} />
        </div>
    );
}
