import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

interface SummaryCardProps {
    title: string;
    value: string;
    description?: string;
    icon: LucideIcon;
    tone: keyof typeof indicatorStyles;
    highlightValue?: boolean;
    highlightCount?: boolean;
    stockNotice?: 'warning' | 'error';
}

const indicatorStyles = {
    stock: '[--panel-accent:var(--dashboard-finance)]',
    incoming: '[--panel-accent:var(--info)]',
    outgoing: '[--panel-accent:var(--dashboard-outgoing)]',
    warning: '[--panel-accent:var(--dashboard-low-stock)]',
};

export function SummaryCard({ title, value, description, icon: Icon, tone, highlightValue, highlightCount, stockNotice }: SummaryCardProps) {
    return (
        <div className={cn('surface summary-indicator px-3 py-2.5 sm:px-4', indicatorStyles[tone])}>
            <div className="flex items-center justify-between gap-2">
                <h2 className="panel-accent-text text-sm font-semibold">{title}</h2>
                <span className="panel-accent-icon grid size-7 shrink-0 place-items-center rounded-md">
                    <Icon className="size-4" aria-hidden="true" />
                </span>
            </div>
            <div>
                <div className={cn('wrap-anywhere text-xl leading-tight font-bold tracking-tight tabular-nums sm:text-2xl',
                    highlightValue && 'text-dashboard-finance', highlightCount && 'panel-accent-text')}>{value}</div>
                {description && (
                    <p className={cn('mt-1 text-xs', stockNotice === 'warning' ? 'text-warning' : stockNotice === 'error' ? 'text-destructive' : 'text-muted-foreground')}>
                        {description}
                    </p>
                )}
            </div>
        </div>
    )
}

export function SummaryCardSkeleton() {
    return (
        <div className="surface px-3 py-2.5 sm:px-4" aria-hidden="true">
            <div className="flex items-center justify-between gap-3">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="size-7" />
            </div>
            <div className="pt-2">
                <Skeleton className="h-6 w-16" />
            </div>
        </div>
    )
}
