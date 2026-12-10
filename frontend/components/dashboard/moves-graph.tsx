"use client"

import type { MoveGraphItem } from "@/types/dashboard"
import { useId } from "react"
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, XAxis, YAxis, Tooltip } from "recharts"
import { formatCurrency } from "@/lib/utils"
import { Skeleton } from "@/components/ui/skeleton"

interface MovesGraphProps {
    data: MoveGraphItem[]
    unavailable?: boolean
    empty?: boolean
}

const chartCard = "surface flex flex-col gap-2 p-3 sm:p-4";
const chartTitle = "Valor diário das saídas";
const day = 86_400_000;
const compactCurrency = new Intl.NumberFormat("pt-BR", {
    notation: "compact", maximumFractionDigits: 1, style: "currency", currency: "BRL",
});
const dateFormatter = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", day: "2-digit", month: "2-digit" });
const fullDateFormatter = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", dateStyle: "short" });
const monthFormatter = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "short", year: "2-digit" });
const axisValue = (cents: number) => cents >= 10_000_000 ? compactCurrency.format(cents / 100) : formatCurrency(cents);

export function MovesGraph({ data, unavailable, empty }: MovesGraphProps) {
    const gradientId = useId();
    const titleId = useId();
    const points = data.map(item => ({ ...item, timestamp: Date.parse(item.date), chartValue: item.totalValue === null ? null : Number(item.totalValue) }));
    const first = points.at(0)?.timestamp ?? 0;
    const last = points.at(-1)?.timestamp ?? first;
    const isLongPeriod = last - first >= 366 * day;
    const isSingleDay = points.length === 1;

    return (
        <section className={chartCard} aria-labelledby={titleId}>
            <header>
                <h2 id={titleId} className="text-sm font-semibold text-primary">{chartTitle}</h2>
                <p className="mt-1 text-xs text-muted-foreground">Valor financeiro das saídas no período selecionado</p>
            </header>
            {data.some(item => item.totalValue === null) && (
                <p className="text-xs text-warning">Dias sem valor no gráfico incluem saídas legadas sem custo verificável.</p>
            )}
            {unavailable ? (
                <p role="alert" className="rounded-md bg-muted/50 p-3 text-sm text-muted-foreground">Não foi possível consultar os valores das saídas.</p>
            ) : empty || points.length === 0 ? (
                <p className="grid min-h-24 place-items-center rounded-md bg-muted/50 p-3 text-center text-sm text-muted-foreground">
                    Nenhuma saída no período selecionado.
                </p>
            ) : (
                <div className="dashboard-chart-plot w-full min-w-0 tabular-nums">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <AreaChart data={points} title={chartTitle} accessibilityLayer margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                            <defs>
                                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.28} />
                                    <stop offset="100%" stopColor="var(--primary)" stopOpacity={0.035} />
                                </linearGradient>
                            </defs>
                            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
                            <XAxis dataKey="timestamp" type="number" scale="utc" domain={isSingleDay ? [first - day / 2, first + day / 2] : ["dataMin", "dataMax"]}
                                ticks={isSingleDay ? [first] : undefined} tickCount={isLongPeriod ? 5 : 7} minTickGap={18}
                                tick={{ fill: "var(--muted-foreground)" }} tickMargin={8} fontSize={11}
                                tickLine={false} axisLine={false}
                                tickFormatter={value => (isLongPeriod ? monthFormatter : dateFormatter).format(value)} />
                            <YAxis width="auto" domain={[0, "auto"]} tickCount={5} allowDecimals={false}
                                tick={{ fill: "var(--muted-foreground)" }} tickMargin={8} fontSize={11}
                                tickLine={false} axisLine={false} tickFormatter={axisValue} />
                            <Tooltip cursor={{ stroke: "var(--chart-cursor)", strokeOpacity: 0.6, strokeDasharray: "3 4" }}
                                isAnimationActive={false} filterNull={false}
                                formatter={(_, name, item) => {
                                    const point = item.payload as MoveGraphItem | undefined;
                                    return [point?.totalValue == null ? "Indisponível" : formatCurrency(point.totalValue), name];
                                }}
                                labelFormatter={label => typeof label === "number" ? fullDateFormatter.format(label) : ""}
                                contentStyle={{
                                    backgroundColor: "var(--popover)", color: "var(--popover-foreground)",
                                    border: "1px solid var(--border)", borderRadius: "var(--radius)",
                                    boxShadow: "var(--surface-shadow)", fontSize: "0.8125rem",
                                }}
                                labelStyle={{ color: "var(--heading)", fontWeight: 600 }}
                                itemStyle={{ color: "var(--dashboard-finance)" }} />
                            <Area type="linear" dataKey="chartValue" name="Saídas" stroke="var(--primary)" strokeWidth={2}
                                fill={`url(#${gradientId})`} baseValue={0} isAnimationActive={false}
                                dot={points.length <= 31 ? { r: 2, fill: "var(--primary)", strokeWidth: 0 } : false}
                                activeDot={{ r: 4, fill: "var(--primary)", stroke: "var(--card)", strokeWidth: 2 }} />
                        </AreaChart>
                    </ResponsiveContainer>
                </div>
            )}
        </section>
    )
}

export function MovesGraphSkeleton() {
    return (
        <div className={chartCard} aria-hidden="true">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-56 max-w-full" />
            <Skeleton className="dashboard-chart-plot w-full bg-muted/50" />
        </div>
    )
}
