import { dashboardService } from "@/services/dashboard";
import { MovesGraph } from "./moves-graph";
import type { MoveGraphItem } from "@/types/dashboard";

interface MovesGraphContainerProps {
    startDate?: string;
    endDate?: string;
}

const dayInMilliseconds = 86_400_000;
const isoDay = (timestamp: number) => new Date(timestamp).toISOString().slice(0, 10);

export async function MovesGraphContainer({ startDate, endDate }: MovesGraphContainerProps) {
    const { data, error } = await dashboardService.getMovesGraph(startDate, endDate);
    if (error) return <MovesGraph data={[]} unavailable />;
    if (data.length === 0) return <MovesGraph data={[]} empty />;

    const start = Date.parse(startDate ?? "");
    const end = Date.parse(endDate ?? "");
    const days = (end - start) / dayInMilliseconds + 1;

    if (days >= 1 && days <= 366) {
        const dataMap = new Map(data.map(item => [item.date, item.totalValue]));
        const filledData: MoveGraphItem[] = Array.from({ length: days }, (_, day) => {
            const date = isoDay(start + day * dayInMilliseconds);
            const totalValue = dataMap.get(date);
            return { date, totalValue: totalValue === undefined ? 0 : totalValue };
        });
        return <MovesGraph data={filledData} />;
    }

    // Bound each empty stretch with zeroes so the area stays at zero without allocating one point per day.
    const points: MoveGraphItem[] = [];
    const addEmptySpan = (first: number, last: number) => {
        if (first <= last) points.push({ date: isoDay(first), totalValue: 0 });
        if (first < last) points.push({ date: isoDay(last), totalValue: 0 });
    };
    let nextDay = start;
    for (const item of data) {
        const current = Date.parse(item.date);
        addEmptySpan(nextDay, current - dayInMilliseconds);
        points.push(item);
        nextDay = current + dayInMilliseconds;
    }
    addEmptySpan(nextDay, end);

    return <MovesGraph data={points} />;
}
