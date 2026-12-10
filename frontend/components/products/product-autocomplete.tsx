'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { normalizeProductSearch } from '@/lib/product-search';
import { cn } from '@/lib/utils';
import type { CatalogStatus } from '@/lib/catalog-status';
import type { ProductOption } from '@/types/product';

type SearchResult = { data: ProductOption[]; error?: string };

type Props = {
    id: string;
    name?: string;
    value: string;
    categoryId?: string;
    status?: CatalogStatus;
    onChange: (value: string) => void;
    onSelect: (product: ProductOption) => void;
    search: (term: string, categoryId?: string, status?: CatalogStatus) => Promise<SearchResult>;
    overlay?: boolean;
    showUnit?: boolean;
    placeholder?: string;
};

export function ProductAutocomplete({ id, name, value, categoryId, status, onChange, onSelect, search, overlay, showUnit, placeholder }: Props) {
    const listId = useId();
    const input = useRef<HTMLInputElement>(null);
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(-1);
    const [result, setResult] = useState<{ key: string; response: SearchResult }>();
    const term = normalizeProductSearch(value);
    const key = JSON.stringify([term, categoryId, status]);
    const show = open && term.length >= 2;
    const response = show && result?.key === key ? result.response : undefined;
    const options = response?.data ?? [];
    const expanded = options.length > 0;
    const highlighted = options[active];

    useEffect(() => {
        if (!show) return;
        let stale = false;
        const timer = setTimeout(async () => {
            try {
                const response = await search(term, categoryId, status);
                if (!stale) setResult({ key, response });
            } catch {
                if (!stale) setResult({ key, response: { data: [], error: 'Não foi possível buscar os produtos. Tente novamente.' } });
            }
        }, 300);
        return () => {
            stale = true;
            clearTimeout(timer);
        };
    }, [categoryId, key, search, show, status, term]);

    function close() {
        setOpen(false);
        setActive(-1);
        setResult(undefined);
    }

    function select(product: ProductOption) {
        input.current?.focus();
        close();
        onSelect(product);
    }

    return (
        <div className="relative" onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) close();
        }}>
            <Input ref={input} id={id} name={name} type={name ? 'search' : 'text'} value={value} placeholder={placeholder}
                maxLength={255} autoComplete="off" role="combobox" aria-autocomplete="list"
                aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
                aria-activedescendant={highlighted ? `${listId}-${active}` : undefined}
                onFocus={() => setOpen(true)}
                onChange={event => {
                    setActive(-1);
                    setOpen(true);
                    const value = event.target.value;
                    if (normalizeProductSearch(value) !== term) setResult(undefined);
                    onChange(value);
                }}
                onKeyDown={event => {
                    if (event.nativeEvent.isComposing) return;
                    if (event.key === 'Escape' && show) {
                        event.preventDefault();
                        close();
                    }
                    if (event.key === 'Enter') {
                        if (highlighted) {
                            event.preventDefault();
                            select(highlighted);
                        } else close();
                    }
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                        if (!open && term.length >= 2) {
                            event.preventDefault();
                            setOpen(true);
                        } else if (expanded) {
                            event.preventDefault();
                            const next = event.key === 'ArrowDown'
                                ? (active + 1) % options.length
                                : (active <= 0 ? options.length : active) - 1;
                            setActive(next);
                            document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: 'nearest' });
                        }
                    }
                }} />
            {show && <div className={cn('mt-2', overlay && 'absolute inset-x-0 top-full z-20 rounded-md border bg-popover text-popover-foreground shadow-surface')}>
                {!response && <p role="status" className="px-3 py-2 text-sm text-muted-foreground">Buscando produtos…</p>}
                {response?.error && <p role="alert" className="px-3 py-2 text-sm text-destructive">{response.error}</p>}
                {response && !response.error && !expanded && <p role="status" className="px-3 py-2 text-sm text-muted-foreground">{status && status !== 'active' ? 'Nenhum produto encontrado.' : 'Nenhum produto ativo encontrado.'}</p>}
                {expanded && <ul id={listId} role="listbox" aria-label="Sugestões de produtos"
                    className={cn('max-h-60 overflow-y-auto rounded-md bg-popover text-popover-foreground', !overlay && 'border')}>
                    {options.map((product, index) => (
                        <li key={product.id} id={`${listId}-${index}`} role="option" tabIndex={-1} aria-selected={index === active}
                            className="cursor-pointer break-words border-b px-3 py-2 text-sm last:border-0 hover:bg-accent aria-selected:bg-accent aria-selected:text-accent-foreground"
                            onMouseDown={event => event.preventDefault()} onClick={() => select(product)}>
                            {product.name}{showUnit && ` (${product.unitType})`}
                        </li>
                    ))}
                </ul>}
            </div>}
        </div>
    );
}
