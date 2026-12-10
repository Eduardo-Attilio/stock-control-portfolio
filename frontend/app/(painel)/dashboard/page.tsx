import { requireCapability } from "@/services/auth"
import { dashboardService } from "@/services/dashboard"
import { Suspense } from "react"
import { PeriodFilterForm } from "@/components/period-filter-form"
import { InventoryValueCard } from "@/components/dashboard/inventory-value-card"
import { MovesCards } from "@/components/dashboard/moves-cards"
import { MovesGraphContainer } from "@/components/dashboard/moves-graph-container"
import { LowStockCard, LowStockList } from "@/components/dashboard/low-stock-list"
import { StagnantList } from "@/components/dashboard/stagnant-list"
import { SummaryCardSkeleton } from "@/components/dashboard/summary-card"
import { MovesGraphSkeleton } from "@/components/dashboard/moves-graph"
import { ProductListSkeleton } from "@/components/dashboard/product-list"
import { PageTitle } from "@/components/page-title"
import { resolveMovePeriod, type PeriodParams } from "@/lib/move-period"
import { cn } from "@/lib/utils"

export default async function DashboardPage(props: {
    searchParams: Promise<PeriodParams>
}) {
    const user = await requireCapability('dashboard');
    const isMaster = user.role === 'master';
    const applied = resolveMovePeriod(await props.searchParams, '7');
    const { startDate, endDate, error } = applied;
    const periodKey = JSON.stringify(applied);
    const lowStock = dashboardService.getLowStock();

    const stockPanel = (
        <Suspense fallback={<ProductListSkeleton className="dashboard-stock" />}>
            <LowStockList result={lowStock} showValues={isMaster} />
        </Suspense>
    );
    const stagnantPanel = !error && (
        <Suspense fallback={<ProductListSkeleton />}>
            <StagnantList startDate={startDate} endDate={endDate} showValues={isMaster} />
        </Suspense>
    );

    return (
        <div className={cn("dashboard-layout flex min-w-0 flex-col gap-3", isMaster && !error && "dashboard-layout-master")}>
            <PageTitle title="Dashboard" section="Visão geral" className="dashboard-heading" rightSide={
                <PeriodFilterForm key={periodKey} action="/dashboard" applied={applied} />
            } />

            {(isMaster || !error) && (
                <div className={cn("grid gap-3 min-[360px]:grid-cols-2", isMaster && !error && "xl:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]")}>
                    {isMaster && <Suspense fallback={<SummaryCardSkeleton />}>
                        <InventoryValueCard />
                    </Suspense>}

                    {!error && <Suspense fallback={<><SummaryCardSkeleton /><SummaryCardSkeleton /></>}>
                        <MovesCards startDate={startDate} endDate={endDate} showValues={isMaster} />
                    </Suspense>}

                    {isMaster && <Suspense fallback={<SummaryCardSkeleton />}>
                        <LowStockCard result={lowStock} />
                    </Suspense>}
                </div>
            )}

            {isMaster && !error ? (
                <div key={periodKey} className="dashboard-panels grid gap-3 min-[75rem]:grid-cols-12 [&>.dashboard-stock]:min-[75rem]:col-span-4">
                    <div className="dashboard-main-column grid min-h-0 min-w-0 gap-3 min-[75rem]:col-span-8">
                        <Suspense fallback={<MovesGraphSkeleton />}>
                            <MovesGraphContainer startDate={startDate} endDate={endDate} />
                        </Suspense>
                        {stagnantPanel}
                    </div>
                    {stockPanel}
                </div>
            ) : (
                <div key={periodKey} className={cn("dashboard-panels grid gap-3", !error && "lg:grid-cols-2")}>
                    {stockPanel}
                    {stagnantPanel}
                </div>
            )}
        </div>
    )
}
