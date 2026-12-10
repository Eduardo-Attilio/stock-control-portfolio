import { TriangleAlert } from "lucide-react";
import type { dashboardService } from "@/services/dashboard";
import { cn, productCostLabel } from "@/lib/utils";
import { ProductList, productListScroll } from "./product-list";
import { SummaryCard } from "./summary-card";

type LowStockResult = ReturnType<typeof dashboardService.getLowStock>;

export async function LowStockCard({ result }: { result: LowStockResult }) {
    const { data, error } = await result;
    if (error) return null;

    return <SummaryCard title="Estoque baixo" value={data.length.toLocaleString("pt-BR")}
        icon={TriangleAlert} tone="warning" highlightCount
        description="Produtos próximos ou abaixo do mínimo" />;
}

export async function LowStockList({ result, showValues }: { result: LowStockResult; showValues: boolean }) {
    const { data, error } = await result;

    return (
        <ProductList title="Atenção ao estoque" icon={TriangleAlert} tone="warning"
            description="Produtos próximos ou abaixo do mínimo"
            total={error ? undefined : data.length}
            message={error ? 'Não foi possível consultar o estoque baixo.' : !data.length ? 'Nenhum produto com estoque baixo.' : undefined}>
            {!error && data.length > 0 && (
                <div role="region" aria-label="Produtos em atenção ao estoque" tabIndex={0} className={productListScroll}>
                    <ul className="divide-y divide-border">
                        {data.map(product => {
                            const minimum = Number(product.minimumQuantity);
                            const current = Number(product.quantity);
                            const ratio = minimum > 0 ? Math.min(1, Math.max(0, current / minimum)) : null;
                            return (
                                <li key={product.id} className="grid gap-1.5 py-2.5 first:pt-1 last:pb-1">
                                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                                        <p className="min-w-0 wrap-anywhere text-sm font-semibold text-heading">{product.name}</p>
                                        {showValues && product.unitPrice !== undefined && (
                                            <p className={cn("text-xs font-medium tabular-nums", product.unitPrice === null ? "text-muted-foreground" : "text-dashboard-finance")}>
                                                <span className="sr-only">Custo unitário </span>{productCostLabel(product)}
                                            </p>
                                        )}
                                    </div>
                                    <p className="text-xs text-muted-foreground tabular-nums">
                                        Atual <strong className="font-semibold text-foreground">{product.quantity} {product.unitType}</strong>
                                        <span aria-hidden="true"> · </span>
                                        Mínimo {product.minimumQuantity} {product.unitType}
                                    </p>
                                    {ratio !== null && <div aria-hidden="true" className="h-1 rounded-full bg-muted">
                                        <div className="h-full rounded-full bg-[var(--panel-accent)]" style={{ width: `${ratio * 100}%` }} />
                                    </div>}
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}
        </ProductList>
    )
}
