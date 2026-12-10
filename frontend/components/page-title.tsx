import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Props = {
    title: string;
    section?: string;
    className?: string;
    leftSide?: ReactNode;
    rightSide?: ReactNode;
    count?: ReactNode;
};

export function PageTitle({ title, section, className, leftSide, rightSide, count }: Props) {
    return (
        <header data-slot="page-heading" className={cn("page-heading flex flex-wrap items-center gap-x-4 gap-y-2", className)}>
            <div className={cn("flex min-w-0 flex-1 items-center gap-2", count && "basis-auto")}>
                {leftSide}
                <div className="min-w-0">
                    {section && <p className="mb-0.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{section}</p>}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <h1 className={cn("min-w-0 wrap-anywhere text-xl leading-tight font-semibold tracking-tight text-heading sm:text-2xl",
                            count && "grid min-h-[1lh] content-center")}>
                            {count ? <span className="[text-box:trim-both_cap_alphabetic]">{title}</span> : title}
                        </h1>
                        {count}
                    </div>
                </div>
            </div>
            {rightSide && <div className="min-w-0 max-w-full">{rightSide}</div>}
        </header>
    );
}
