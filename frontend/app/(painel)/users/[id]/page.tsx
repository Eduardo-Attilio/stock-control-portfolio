import { notFound } from 'next/navigation';
import { z } from 'zod';
import { PageTitle } from '@/components/page-title';
import { UserForm } from '@/components/users/user-form';
import { BackButton } from '@/components/back-button';
import { userService } from '@/services/user';
import { requireAdmin } from '@/services/auth';

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
    const actor = await requireAdmin();
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) notFound();
    const user = await userService.getUserById(id);
    const sectors = await userService.getSectors();
    return (
        <div>
            <PageTitle title={user.deletedAt ? "Consultar usuário" : "Gerenciar usuário"} leftSide={<BackButton fallbackUrl="/users" />} />
            <UserForm key={`${user.id}-${user.role}-${user.deletedAt ?? ''}`} user={user} sectors={sectors}
                self={actor.id === user.id} master={actor.role === 'master'} editable={user.role !== 'master' || actor.id === user.id} />
        </div>
    );
}
