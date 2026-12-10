import { Package } from "lucide-react";
import { dashboardService } from "@/services/dashboard";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, productCostLabel } from "@/lib/utils";
import { ProductList, productListScroll } from "./product-list";

interface StagnantListProps {
    startDate?: string;
    endDate?: string;
    showValues: boolean;
}

export async function StagnantList({ startDate, endDate, showValues }: StagnantListProps) {
    const { data, error } = await dashboardService.getStagnantProducts(startDate, endDate);
    const quantityCell = "text-right tabular-nums";

    return (
        <ProductList title="Produtos estagnados" icon={Package} tone="stagnant"
            description="Sem saídas no período selecionado"
            total={error ? undefined : data.length}
            message={error ? 'Não foi possível consultar os produtos sem saída.' : !data.length ? 'Nenhum produto estagnado no período.' : undefined}>
            {!error && data.length > 0 && (
                <Table aria-label="Produtos estagnados" scrollLabel="Tabela de produtos estagnados"
                    containerClassName={cn(productListScroll, "border-0 shadow-none")} className="text-xs">
                    <TableHeader className="sticky top-0">
                        <TableRow>
                            <TableHead scope="col" className="h-8">Produto</TableHead>
                            <TableHead scope="col" className={cn("h-8", quantityCell)}>Atual</TableHead>
                            <TableHead scope="col" className={cn("h-8", quantityCell)}>Mínimo</TableHead>
                            {showValues && <TableHead scope="col" className={cn("h-8", quantityCell)}>Custo unitário</TableHead>}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {data.map(product => (
                            <TableRow key={product.id}>
                                <TableCell className="min-w-24 wrap-anywhere font-medium whitespace-normal text-heading">{product.name}</TableCell>
                                <TableCell className={quantityCell}>{product.quantity} {product.unitType}</TableCell>
                                <TableCell className={quantityCell}>{product.minimumQuantity} {product.unitType}</TableCell>
                                {showValues && <TableCell className={cn(quantityCell, product.unitPrice == null ? "text-muted-foreground" : "font-medium text-dashboard-finance")}>
                                    {product.unitPrice === undefined ? '—' : productCostLabel(product)}
                                </TableCell>}
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            )}
        </ProductList>
    )
}
