import { BackButton } from '@/components/back-button';
import { PageTitle } from '@/components/page-title';
import { MoveForm } from '@/components/moves/move-form';
import { requireCapability } from '@/services/auth';

export default async function AdjustmentPage() {
    await requireCapability('moves', 'adjust');
    return (
        <div>
            <PageTitle title="Ajuste físico" leftSide={<BackButton fallbackUrl="/moves" />} />
            <MoveForm nature="adjustment" />
        </div>
    );
}
