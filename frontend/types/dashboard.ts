type DashboardCents = number | `${number}`;

export type InventoryValue = {
    totalValue: DashboardCents | null;
};

export type MoveSummaryItem = {
    value?: DashboardCents | null;
    count: number | `${number}`;
};

export type MovesSummary = {
    in: MoveSummaryItem;
    out: MoveSummaryItem;
};

export type MoveGraphItem = {
    date: string;
    totalValue: DashboardCents | null;
};
