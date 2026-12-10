import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { RecordCount } from "@/components/record-count";
import { recordEntities } from "@/lib/record-count";

const panel = "surface flex min-h-0 flex-col gap-2 p-3 sm:p-4";
export const productListScroll = "dashboard-list-scroll relative min-h-0 overflow-auto overscroll-contain rounded-sm pr-1";

interface ProductListProps {
    title: string;
    description: string;
    icon: LucideIcon;
    tone: "warning" | "stagnant";
    total?: number;
    message?: string;
    children?: ReactNode;
}

export function ProductList({ title, description, icon: Icon, tone, total, message, children }: ProductListProps) {
    return (
        <section className={cn(panel, tone === "warning"
            ? "dashboard-stock [--panel-accent:var(--dashboard-low-stock)]"
            : "dashboard-stagnant [--panel-accent:var(--dashboard-stagnant)]")}>
            <header className="flex shrink-0 flex-wrap items-start gap-x-2 gap-y-1">
                <div className="min-w-0 max-w-full">
                    <h2 className="panel-accent-text flex items-center gap-2 text-sm font-semibold">
                        <Icon className="size-4 shrink-0" aria-hidden="true" />
                        {title}
                    </h2>
                    <p className="mt-1 text-xs text-muted-foreground">{description}</p>
                </div>
                {total !== undefined && <div className="ml-auto max-w-full"><RecordCount total={total} entity={recordEntities.products} /></div>}
            </header>
            {message ? <p className="rounded-md bg-muted/50 px-3 py-4 text-sm text-muted-foreground">{message}</p> : children}
        </section>
    )
}

export function ProductListSkeleton({ className }: { className?: string }) {
    return (
        <div className={cn(panel, className)} aria-hidden="true">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-3 w-44 max-w-full" />
            <Skeleton className="mt-2 h-20 w-full" />
        </div>
    )
}
