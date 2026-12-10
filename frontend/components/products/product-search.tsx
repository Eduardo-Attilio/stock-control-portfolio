'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button } from '../ui/button';
import { searchCatalogProductsAction } from '@/actions/product';
import { CatalogStatusFilter } from '@/components/catalog-status-filter';
import { getCatalogStatus, type CatalogStatus } from '@/lib/catalog-status';
import { ProductAutocomplete } from './product-autocomplete';

export function ProductSearch({ name, categoryId, categories, status }: {
    name?: string; categoryId?: string; status: CatalogStatus; categories: { id: string; name: string }[];
}) {
    const [term, setTerm] = useState(name ?? '');
    const [category, setCategory] = useState(categoryId ?? '');
    const [selectedStatus, setSelectedStatus] = useState(status);
    return (
        <form className="filter-bar">
            <div data-slot="filter-field" className="grid gap-1 text-sm sm:min-w-56">
                <label htmlFor="product-name">Nome</label>
                <ProductAutocomplete id="product-name" name="name" value={term} categoryId={category || undefined} status={selectedStatus}
                    onChange={setTerm} onSelect={product => setTerm(product.name)} search={searchCatalogProductsAction} overlay />
            </div>
            <label className="grid gap-1 text-sm">Categoria
                <select name="categoryId" value={category} onChange={event => setCategory(event.target.value)}
                    className="h-9 rounded-md border border-input bg-background px-2">
                    <option value="">Todas</option>
                    {categoryId && !categories.some(item => item.id === categoryId) &&
                        <option value={categoryId}>Categoria indisponível</option>}
                    {categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
            </label>
            <CatalogStatusFilter value={selectedStatus} onChange={event => setSelectedStatus(getCatalogStatus(event.target.value))} />
            <Button type="submit" variant="outline">Filtrar</Button>
            {(name || categoryId || status !== 'all') && <Button asChild variant="ghost"><Link href="/products">Limpar filtros</Link></Button>}
        </form>
    );
}
