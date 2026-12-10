import { BackButton } from '@/components/back-button';
import { PageTitle } from '@/components/page-title';
import { MoveForm } from '@/components/moves/move-form';
import { forbidden } from 'next/navigation';
import { getCurrentUser } from '@/services/auth';
import { can, movementDirections } from '@/lib/access';

export default async function NewMovePage() {
    const user = await getCurrentUser();
    const directions = movementDirections(user);
    if (!directions.length) forbidden();
    return (
        <div>
            <PageTitle title="Nova movimentação" leftSide={<BackButton fallbackUrl={can(user, 'moves') ? '/moves' : '/conta'} />} />
            <MoveForm directions={directions} />
        </div>
    );
}
