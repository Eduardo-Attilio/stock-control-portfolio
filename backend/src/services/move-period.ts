import { and, sql } from 'drizzle-orm';
import { moves } from '../db/schema';
import type { DateRangeInput } from '../validators/date-range.validator';

const timeZone = 'America/Sao_Paulo';

// The existing timestamp column stores UTC without a time zone.
function utcMidnight(localMidnight: ReturnType<typeof sql>) {
    return sql`(${localMidnight} AT TIME ZONE ${timeZone} AT TIME ZONE 'UTC')`;
}

export function movePeriod({ startDate, endDate }: DateRangeInput) {
    return and(
        startDate ? sql`${moves.createdAt} >= ${utcMidnight(sql`${startDate}::date::timestamp`)}` : undefined,
        endDate ? sql`${moves.createdAt} < ${utcMidnight(sql`(${endDate}::date + 1)::timestamp`)}` : undefined,
    );
}

export const moveLocalDay = sql<string>`TO_CHAR(
    ${moves.createdAt} AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone}, 'YYYY-MM-DD'
)`.as('local_day');
