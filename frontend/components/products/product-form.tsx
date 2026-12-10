'use client';

import { startTransition, useActionState, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldError } from '@/components/field-error';
import { upsertProductAction, validateProductRegistration } from '@/actions/product';
import { AcquisitionCostField } from '@/components/acquisition-cost-field';
import { QuantityInput } from '@/components/quantity-input';
import { positiveQuantity } from '@/schemas/move';
import { getFieldErrors, productCostLabel } from '@/lib/utils';
import { acquisitionCost, productSchema, validStockLimits } from '@/schemas/product';
import { useRegistrationConfirmation } from '@/components/registration-confirmation';
import { LockedFieldNote } from '@/components/locked-field-note';
import type { Product } from '@/types/product';

type Props = {
    categories: { id: string; name: string }[];
    product?: Product;
    canCreateEntry?: boolean;
    byId?: boolean;
    readOnly?: boolean;
    canCorrectIdentity?: boolean;
};

export function ProductForm({ categories, product, canCreateEntry = false, byId = false, readOnly = false, canCorrectIdentity = false }: Props) {
    const [state, action, pending] = useActionState(upsertProductAction, { error: '' });
    const confirmation = useRegistrationConfirmation(action, validateProductRegistration);
    const [validation, setValidation] = useState<{ error: string; fields?: Record<string, string[]> }>();
    const [quantity, setQuantity] = useState('0');
    const [unitPrice, setUnitPrice] = useState('');
    const editing = Boolean(product) || byId;
    const entryAllowed = confirmation.result?.canCreateEntry ?? state.canCreateEntry ?? canCreateEntry;
    if (!editing && !entryAllowed && (quantity !== '0' || unitPrice !== '')) {
        setQuantity('0');
        setUnitPrice('');
    }
    const required = !byId;
    const inactive = Boolean(product?.deletedAt);
    const immutableIdentity = Boolean(product && (product.hasMovementHistory || !/^0(?:\.0+)?$/.test(product.quantity)));
    const consultation = inactive || readOnly;
    const lockUnit = consultation || immutableIdentity;
    const lockIdentity = consultation || (immutableIdentity && !canCorrectIdentity);
    const fieldErrors = validation ? validation.fields : confirmation.result?.fieldErrors ?? state.fieldErrors;
    const field = (name: string) => <FieldError errors={fieldErrors?.[name]} />;
    const error = validation?.error || confirmation.error || state.error;

    return (
        <form action={action} onChangeCapture={confirmation.onChange} onSubmit={event => {
                event.preventDefault();
                if (pending || confirmation.pending || consultation) return;
                const fields = new FormData(event.currentTarget);
                setValidation(undefined);
                if (editing) {
                    startTransition(() => action(fields));
                    return;
                }
                const result = productSchema.safeParse(Object.fromEntries(fields));
                if (!result.success) {
                    setValidation({ error: 'Confira os campos do produto.', fields: getFieldErrors(result.error) });
                    return;
                }
                const { name, categoryId, unitType, quantity, minimumQuantity, maximumQuantity } = result.data;
                if (!validStockLimits(minimumQuantity, maximumQuantity)) {
                    setValidation({ error: 'A quantidade máxima deve ser maior ou igual à mínima.' });
                    return;
                }
                const initialStock = positiveQuantity.safeParse(quantity).success;
                if (initialStock) {
                    const cost = acquisitionCost.safeParse(fields.get('unitPrice'));
                    if (!cost.success) {
                        setValidation({ error: 'Confira o custo de aquisição.', fields: { unitPrice: cost.error.issues.map(issue => issue.message) } });
                        return;
                    }
                }
                const details: [string, string][] = [
                    ['Produto', name], ['Categoria', categories.find(category => category.id === categoryId)?.name ?? '—'],
                    ['Unidade de medida', unitType], ['Estoque inicial', quantity ?? '0'],
                    ['Quantidade mínima', minimumQuantity], ['Quantidade máxima', maximumQuantity],
                ];
                if (initialStock) details.push(['Custo unitário de aquisição', 'R$ ' + unitPrice.replace('.', ',')]);
                void confirmation.prepare(event, fields, { details, warning: 'Após a primeira movimentação, a unidade de medida fica fixa. Somente o Master poderá corrigir o nome e a categoria.' });
            }} className="surface max-w-2xl space-y-4 p-4 sm:p-5">
            {inactive && <LockedFieldNote>Reative o produto antes de editá-lo.</LockedFieldNote>}
            {immutableIdentity && <LockedFieldNote>{canCorrectIdentity
                ? 'O histórico de estoque protege a unidade de medida.'
                : 'O histórico de estoque protege a unidade de medida. Somente o Master pode corrigir o nome e a categoria.'}
            </LockedFieldNote>}
            {product && <input type="hidden" name="id" value={product.id} />}
            {byId && <>
                <label className="grid gap-2 text-sm font-medium">Identificador do produto (UUID)<Input name="id" required /></label>
                <p className="text-sm text-muted-foreground">Preencha apenas os campos que deseja alterar.</p>
            </>}
            <div className="space-y-2">
                <Label htmlFor="name">Nome do produto</Label>
                <Input id="name" name="name" maxLength={255} defaultValue={product?.name} readOnly={lockIdentity} required={required} />
                {field('name')}
            </div>
            <div className="space-y-2">
                <Label htmlFor="categoryId">Categoria</Label>
                <select id="categoryId" name="categoryId" defaultValue={product?.categoryId ?? ''} required={required} disabled={lockIdentity}
                    className="h-9 w-full rounded-md border border-input bg-background px-3">
                    <option value="">{byId ? 'Manter categoria atual' : 'Selecione uma categoria'}</option>
                    {product && !categories.some(category => category.id === product.categoryId) &&
                        <option value={product.categoryId}>{product.categoryName ?? 'Categoria indisponível'}</option>}
                    {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
                {field('categoryId')}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                    <Label htmlFor="unitType">Unidade de medida</Label>
                    <select id="unitType" name="unitType" defaultValue={product?.unitType ?? (byId ? '' : 'un')}
                        className="h-9 w-full rounded-md border border-input bg-background px-3" disabled={lockUnit} required={required}>
                        {byId && <option value="">Manter unidade atual</option>}
                        <option value="un">Unidade (un)</option><option value="kg">Quilograma (kg)</option>
                        <option value="g">Grama (g)</option><option value="l">Litro (l)</option><option value="ml">Mililitro (ml)</option>
                    </select>
                    {field('unitType')}
                </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
                {product && <div className="space-y-2">
                    <Label htmlFor="quantity">Estoque atual</Label>
                    <Input id="quantity" type="number" readOnly value={product.quantity} />
                </div>}
                {!editing && <div className="space-y-2">
                    <Label htmlFor="quantity">Estoque inicial</Label>
                    {entryAllowed
                        ? <QuantityInput id="quantity" name="quantity" value={quantity} onValueChange={setQuantity} />
                        : <>
                            <QuantityInput id="quantity" value="0" disabled />
                            <input type="hidden" name="quantity" value="0" />
                        </>}
                    {field('quantity')}
                </div>}
                <div className="space-y-2">
                    <Label htmlFor="minimumQuantity">Qtd. mínima</Label>
                    <QuantityInput id="minimumQuantity" name="minimumQuantity"
                        defaultValue={product?.minimumQuantity ?? (byId ? undefined : '0')} required={required} readOnly={consultation} />
                    {field('minimumQuantity')}
                </div>
                <div className="space-y-2">
                    <Label htmlFor="maximumQuantity">Qtd. máxima</Label>
                    <QuantityInput id="maximumQuantity" name="maximumQuantity"
                        defaultValue={product?.maximumQuantity ?? (byId ? undefined : '0')} required={required} readOnly={consultation} />
                    {field('maximumQuantity')}
                </div>
            </div>
            {!editing && entryAllowed && positiveQuantity.safeParse(quantity).success &&
                <div className="grid gap-4 sm:grid-cols-2">
                    <AcquisitionCostField required errors={fieldErrors?.unitPrice} value={unitPrice} onChange={setUnitPrice} />
                </div>}
            {!editing && !entryAllowed && <p className="text-sm text-muted-foreground">O estoque será registrado posteriormente por um usuário com permissão de entrada.</p>}
            {product?.unitPrice !== undefined && <p className="text-sm text-muted-foreground">Custo médio vigente {productCostLabel(product)}</p>}
            {error && <p role="alert" className="feedback text-destructive">{error}</p>}
            {state.success && <p role="status" className="feedback text-success">{state.success}</p>}
            {!consultation && <Button type="submit" disabled={pending || confirmation.pending || (!editing && !categories.length)}>
                {confirmation.pending ? 'Validando…' : pending ? 'Salvando…' : editing ? 'Salvar alterações' : 'Criar produto'}
            </Button>}
            {confirmation.dialog}
        </form>
    );
}
