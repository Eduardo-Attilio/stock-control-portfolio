import Link from 'next/link';
import { CatalogLifecycleActions } from '@/components/catalog-lifecycle-actions';
import { CatalogStatusFilter, CatalogStatusLabel } from '@/components/catalog-status-filter';
import { PageTitle } from '@/components/page-title';
import { RecordCount } from '@/components/record-count';
import { recordEntities } from '@/lib/record-count';
import { Button } from '@/components/ui/button';
import { SectorForm } from '@/components/users/sector-form';
import { getCatalogStatus } from '@/lib/catalog-status';
import { requireMaster } from '@/services/auth';
import { userService } from '@/services/user';

export default async function SectorsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
    await requireMaster();
    const status = getCatalogStatus((await searchParams).status);
    const sectors = await userService.getSectors(status);
    return (
        <div className="space-y-3">
            <PageTitle title="Setores" section="Administração" count={<RecordCount total={sectors.length} entity={recordEntities.sectors} />} />
            <div className="surface flex flex-wrap items-start justify-between gap-3 p-3 sm:px-4">
                <div className="min-w-0 max-w-sm flex-[1_1_20rem]"><SectorForm /></div>
                <form key={status} className="flex flex-wrap items-end gap-2">
                    <CatalogStatusFilter defaultValue={status} />
                    <Button type="submit" variant="outline">Filtrar</Button>
                    {status !== 'all' && <Button asChild variant="ghost"><Link href="/sectors">Limpar filtros</Link></Button>}
                </form>
            </div>
            {sectors.length ? <div className="sector-grid grid gap-3">
                {sectors.map(sector => {
                    const inactive = Boolean(sector.deletedAt);
                    const linked = Boolean(sector.adminId || sector.hasUsers);
                    const lockedReason = inactive ? 'Reative o setor antes de editá-lo.' : undefined;
                    return <section key={`${sector.id}-${sector.deletedAt ?? ''}`} className="surface flex flex-col gap-2 p-3">
                        <div className="flex items-start justify-between gap-2">
                            <h2 className="min-w-0 wrap-anywhere font-semibold text-info">{sector.name}</h2>
                            <span className="shrink-0 text-sm"><CatalogStatusLabel inactive={inactive} /></span>
                        </div>
                        <SectorForm sector={sector} lockedReason={lockedReason} />
                        <CatalogLifecycleActions resource="sectors" id={sector.id} name={sector.name} inactive={inactive}
                            canChangeStatus
                            canPurge={!linked && sector.hasHistory === false}
                            inactiveReason={linked ? 'O setor ainda está vinculado a funcionários ou administradores.' : undefined} />
                    </section>;
                })}
            </div> : <p className="surface px-4 py-6 text-sm text-muted-foreground">Nenhum setor encontrado.</p>}
        </div>
    );
}
