"use client";

import Link from 'next/link';
import { useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { periodOptions, type MovePeriod } from '@/lib/move-period';

type Props = {
    action: '/dashboard' | '/moves';
    applied: MovePeriod;
    children?: ReactNode;
};

export function PeriodFilterForm({ action, applied, children }: Props) {
    const form = useRef<HTMLFormElement>(null);
    const [period, setPeriod] = useState<string>(applied.period);
    const [startDate, setStartDate] = useState(applied.period === 'custom' ? applied.startDate ?? '' : '');
    const [endDate, setEndDate] = useState(applied.period === 'custom' ? applied.endDate ?? '' : '');

    const resetDraft = () => {
        form.current?.reset();
        if (action === '/dashboard') {
            form.current?.closest('.dashboard-layout')?.querySelectorAll('.dashboard-list-scroll').forEach(list => {
                list.scrollTop = 0;
            });
        }
        setPeriod(applied.period);
        setStartDate(applied.period === 'custom' ? applied.startDate ?? '' : '');
        setEndDate(applied.period === 'custom' ? applied.endDate ?? '' : '');
    };

    return (
        <form ref={form} action={action} method="get"
            className={cn(action === '/dashboard' ? 'flex flex-wrap items-end gap-2' : 'filter-bar')}>
            {children}
            <label className="grid min-w-0 gap-1 text-sm">
                <span className={action === '/dashboard' ? 'sr-only' : undefined}>Período</span>
                <select name="period" value={period} onChange={event => setPeriod(event.target.value)}
                    className="h-9 max-w-full rounded-md border border-input bg-background px-2">
                    {action === '/moves' && <option value="">Todo o período</option>}
                    {periodOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
            </label>
            {period === 'custom' && <>
                <label className="grid gap-1 text-sm">
                    Data inicial
                    <Input type="date" name="startDate" value={startDate} min="0001-01-01"
                        max="9999-12-31" required onChange={event => setStartDate(event.target.value)} />
                </label>
                <label className="grid gap-1 text-sm">
                    Data final
                    <Input type="date" name="endDate" value={endDate} min={startDate || '0001-01-01'}
                        max="9999-12-31" required onChange={event => setEndDate(event.target.value)} />
                </label>
            </>}
            <Button type="submit" variant={action === '/dashboard' ? 'default' : 'outline'}>Filtrar</Button>
            <Button asChild variant="ghost">
                <Link href={action} prefetch={false} onClick={resetDraft}>Limpar filtros</Link>
            </Button>
            {applied.error && <p role="alert" className="feedback w-full text-destructive">{applied.error}</p>}
        </form>
    );
}
