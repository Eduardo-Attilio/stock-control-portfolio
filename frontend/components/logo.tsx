import { cn } from "@/lib/utils";

export function Logo({ className, subtitle = false }: { className?: string; subtitle?: boolean }) {
    return (
        <div className={cn("flex min-w-0 items-center gap-2.5", className)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" width={36} height={36} className="shrink-0" />
            <div className="min-w-0 leading-tight group-data-[collapsible=icon]:sr-only">
                <span className="block font-brand text-base font-bold tracking-tight text-primary">Stock Control</span>
                {subtitle && <span className="block text-xs text-muted-foreground">Gestão de estoque</span>}
            </div>
        </div>
    );
}
