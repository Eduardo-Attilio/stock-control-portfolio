import z from 'zod';

const calendarDate = z.iso.date().refine(value => !value.startsWith('0000'), 'Invalid calendar year');

export const dateRangeFields = {
    startDate: calendarDate.optional(),
    endDate: calendarDate.optional(),
};

export type DateRangeInput = z.infer<z.ZodObject<typeof dateRangeFields>>;

export function isOrderedDateRange({ startDate, endDate }: DateRangeInput) {
    return !startDate || !endDate || startDate <= endDate;
}

export const dateRangeSchema = z.object(dateRangeFields).refine(isOrderedDateRange, 'Invalid date range');
