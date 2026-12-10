import { dashboardService } from "@/services/dashboard";
import { SummaryCard } from "./summary-card";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

interface MovesCardsProps {
    startDate?: string;
    endDate?: string;
    showValues: boolean;
}

export async function MovesCards({ startDate, endDate, showValues }: MovesCardsProps) {
    const { data } = await dashboardService.getMovesSummary(startDate, endDate);

    const inValue = data?.in.value;
    const inCount = Number(data?.in.count ?? 0);

    const outValue = data?.out.value;
    const outCount = Number(data?.out.count ?? 0);

    return (
        <>
            <SummaryCard
                title="Entradas no período"
                value={showValues ? (inValue == null ? 'Indisponível' : formatCurrency(inValue)) : (data ? String(inCount) : 'Indisponível')}
                icon={ArrowDownLeft}
                tone="incoming"
                highlightValue={showValues && inValue != null && Number(inValue) >= 0}
                highlightCount={!showValues && !!data}
                description={showValues ? `${inCount} ${inCount === 1 ? "movimentação" : "movimentações"}` : "Movimentações"}
            />
            <SummaryCard
                title="Saídas no período"
                value={showValues ? (outValue == null ? 'Indisponível' : formatCurrency(outValue)) : (data ? String(outCount) : 'Indisponível')}
                icon={ArrowUpRight}
                tone="outgoing"
                highlightValue={showValues && outValue != null && Number(outValue) >= 0}
                highlightCount={!showValues && !!data}
                description={showValues ? `${outCount} ${outCount === 1 ? "movimentação" : "movimentações"}` : "Movimentações"}
            />
        </>
    )
}
