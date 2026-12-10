"use client"

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { formatRecordCount, type RecordEntity } from "@/lib/record-count";

type Props = {
    page: number;
    limit: number;
    total: number;
    entity: RecordEntity;
};

export const Pagination = ({ page, limit, total, entity }: Props) => {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();

    const offset = (page - 1) * limit;
    const last = Math.min(offset + limit, total);

    const handlePageChange = (newPage: number) => {
        const params = new URLSearchParams(searchParams.toString());
        params.set("page", newPage.toString());
        router.push(`${pathname}?${params.toString()}`);
    };

    return (
        <nav aria-label="Paginação" className="mt-4 flex flex-wrap items-center justify-end gap-2">
            {offset < total && (
                <span className="mr-auto text-xs text-muted-foreground tabular-nums">
                    Exibindo {formatRecordCount(offset + 1)}–{formatRecordCount(last)} de {formatRecordCount(total)} {entity[total === 1 ? "singular" : "plural"]}
                </span>
            )}
            <span className="mr-1 text-xs text-muted-foreground tabular-nums">Página {page.toLocaleString("pt-BR")}</span>
            <Button
                variant="outline"
                disabled={page <= 1}
                onClick={() => handlePageChange(page - 1)}
            >
                Anterior
            </Button>
            <Button
                variant="outline"
                disabled={last >= total}
                onClick={() => handlePageChange(page + 1)}
            >
                Próximo
            </Button>
        </nav>
    );
}
