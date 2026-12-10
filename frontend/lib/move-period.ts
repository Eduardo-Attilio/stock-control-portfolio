import { z } from 'zod';

export const periodOptions = [
    { value: '7', label: 'Últimos 7 dias' },
    { value: '30', label: 'Últimos 30 dias' },
    { value: 'this-month', label: 'Este mês' },
    { value: 'last-month', label: 'Mês anterior' },
    { value: 'custom', label: 'Período personalizado' },
] as const;

type Period = '' | typeof periodOptions[number]['value'];

export type PeriodParams = Partial<Record<'period' | 'startDate' | 'endDate', string | string[]>>;

export type MovePeriod = {
    period: Period;
    startDate?: string;
    endDate?: string;
    error?: string;
};

const calendarDate = z.iso.date().refine(value => !value.startsWith('0000'));
const localCalendar = new Intl.DateTimeFormat('en', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function resolveMovePeriod(params: PeriodParams, defaultPeriod: '' | '7', now = new Date()): MovePeriod {
    const period = periodOptions.find(option => option.value === params.period)?.value ?? defaultPeriod;
    if (period === 'custom') {
        const startDate = calendarDate.safeParse(params.startDate).data;
        const endDate = calendarDate.safeParse(params.endDate).data;
        const error = !startDate || !endDate
            ? 'Informe uma data inicial e uma data final válidas.'
            : startDate > endDate ? 'A data inicial deve ser igual ou anterior à data final.' : undefined;
        return { period, startDate, endDate, error };
    }
    if (!period) return { period };

    // Use UTC arithmetic on calendar days so the host time zone cannot shift a date.
    const parts = localCalendar.formatToParts(now);
    const year = Number(parts.find(part => part.type === 'year')?.value);
    const month = Number(parts.find(part => part.type === 'month')?.value) - 1;
    const day = Number(parts.find(part => part.type === 'day')?.value);
    const date = (monthOffset: number, dayOfMonth: number) =>
        new Date(Date.UTC(year, month + monthOffset, dayOfMonth)).toISOString().slice(0, 10);

    if (period === 'this-month') return { period, startDate: date(0, 1), endDate: date(1, 0) };
    if (period === 'last-month') return { period, startDate: date(-1, 1), endDate: date(0, 0) };
    return { period, startDate: date(0, day - Number(period) + 1), endDate: date(0, day) };
}
