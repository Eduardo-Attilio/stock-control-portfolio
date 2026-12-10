import { notFound } from 'next/navigation';
import { z } from 'zod';
import { BackButton } from '@/components/back-button';
import { PageTitle } from '@/components/page-title';
import { MoveForm } from '@/components/moves/move-form';
import { requireCapability } from '@/services/auth';
import { moveService } from '@/services/move';

export default async function ReversalPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
    await requireCapability('moves', 'read');
    await requireCapability('moves', 'reverse');
    const selected = z.uuid().safeParse((await searchParams).id);
    if (!selected.success) notFound();
    const { data: [original] } = await moveService.getMoves({ id: selected.data, limit: 1 });
    if (!original) notFound();
    return (
        <div>
            <PageTitle title="Estornar movimentação" leftSide={<BackButton fallbackUrl="/moves" />} />
            {!original.canReverse
                ? <p className="text-sm text-muted-foreground">O estorno está indisponível para esta movimentação no estado atual.</p>
                : <MoveForm key={original.id} nature="reversal" original={original} />}
        </div>
    );
}
