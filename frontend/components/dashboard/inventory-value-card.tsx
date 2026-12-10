import { dashboardService } from "@/services/dashboard";
import { SummaryCard } from "./summary-card";
import { Wallet } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

export async function InventoryValueCard() {
    const { data } = await dashboardService.getInventoryValue();
    const value = data?.totalValue;

    return (
        <SummaryCard
            title="Estoque a custo"
            value={value == null ? 'Indisponível' : formatCurrency(value)}
            icon={Wallet}
            tone="stock"
            highlightValue={value != null && Number(value) >= 0}
            stockNotice={value === null ? 'warning' : data ? undefined : 'error'}
            description={value === null ? "Há saldo de dados legados sem base de custo verificável" : data
                ? "Valor estimado a custo médio"
                : "Não foi possível consultar o valor do estoque"}
        />
    )
}
