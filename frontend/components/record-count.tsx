import { formatRecordCount, type RecordEntity } from "@/lib/record-count";

export function RecordCount({ total, entity }: { total: number; entity: RecordEntity }) {
    return (
        <span className="record-count">
            Total: <strong className="font-semibold tabular-nums">{formatRecordCount(total)}</strong>{" "}
            {entity[total === 1 ? "singular" : "plural"]}
        </span>
    );
}
