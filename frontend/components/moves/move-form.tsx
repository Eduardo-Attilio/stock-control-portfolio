'use client';

import { useRouter } from 'next/navigation';
import { positiveQuantity } from '@/schemas/move';
import { normalizeQuantity } from '@/schemas/product';
import { startTransition, useActionState, useRef, useState } from 'react';
import { formatAccountCode } from '@/lib/account-code';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { FieldError } from '@/components/field-error';
import { AcquisitionCostField } from '@/components/acquisition-cost-field';
import { QuantityInput } from '@/components/quantity-input';
import { ProductAutocomplete } from '@/components/products/product-autocomplete';
import { createMoveAction } from '@/actions/move';
import { searchProductsAction } from '@/actions/product';
import type { ProductOption } from '@/types/product';
import { moveNatureLabels, type Move, type MoveNature, type MoveType } from '@/types/move';
import { formatCurrency } from '@/lib/utils';

function correctionEffect(current: string, corrected: string, outbound: boolean) {
    const parsed = positiveQuantity.safeParse(corrected);
    if (!parsed.success) return null;
    const [stockWhole, stockFraction = ''] = current.split('.');
    const [newWhole, newFraction = ''] = parsed.data.split('.');
    const scale = Math.max(stockFraction.length, newFraction.length);
    const before = BigInt(stockWhole + stockFraction.padEnd(scale, '0'));
    const after = BigInt(newWhole + newFraction.padEnd(scale, '0'));
    const difference = outbound ? before - after : after - before;
    if (!difference) return 'Sem alteração no saldo.';
    const digits = (difference < 0 ? -difference : difference).toString().padStart(scale + 1, '0');
    const whole = digits.slice(0, digits.length - scale);
    const fraction = scale ? digits.slice(-scale).replace(/0+$/, '') : '';
    return (difference > 0 ? 'Aumentará o saldo em ' : 'Reduzirá o saldo em ') + whole + (fraction ? ',' + fraction : '') + '.';
}

function newRequestId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    // getRandomValues is also available on the local HTTP test network.
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

type MoveFormProps = { nature?: MoveNature | 'correction'; original?: Move; directions?: MoveType[] };

export function MoveForm(props: MoveFormProps) {
    const [formVersion, setFormVersion] = useState(0);
    return <MoveFields key={formVersion} {...props} onNewMove={() => setFormVersion(current => current + 1)} />;
}

function MoveFields({ nature = 'normal', original, directions = ['in', 'out'], onNewMove }: MoveFormProps & { onNewMove: () => void }) {
    const [state, action, pending] = useActionState(createMoveAction.bind(null, nature), { error: '' });
    const attempt = useRef<{ payload: string; id: string } | null>(null);
    const router = useRouter();
    const [term, setTerm] = useState('');
    const [selection, setSelection] = useState<ProductOption | null>(null);
    const [direction, setDirection] = useState<MoveType>(directions[0]);
    const [quantity, setQuantity] = useState('');
    const [unitPrice, setUnitPrice] = useState('');
    const [justification, setJustification] = useState('');

    const correction = nature === 'correction';
    const costCorrection = correction && original?.type === 'in';
    const acquisition = !original && nature === 'normal' && direction === 'in';
    const effect = correction && original?.effectiveQuantity
        ? correctionEffect(original.effectiveQuantity, quantity, original.type === 'out')
        : null;

    if (state.success) return (
        <div className="space-y-3">
            <p role="status" className="feedback text-success">{state.success}</p>
            <Button type="button" onClick={onNewMove}>Nova movimentação</Button>
        </div>
    );

    return (
        <form action={action} onSubmit={event => {
            event.preventDefault();
            if (pending) return;
            const fields = new FormData(event.currentTarget);
            if (!original) {
                const amount = fields.get('quantity');
                if (typeof amount === 'string') fields.set('quantity', normalizeQuantity(amount));
                const payload = JSON.stringify([...fields]);
                if (attempt.current?.payload !== payload) attempt.current = { payload, id: newRequestId() };
                fields.set('requestId', attempt.current.id);
            }
            startTransition(() => action(fields));
        }} className="surface max-w-2xl space-y-5 p-4 sm:p-5">
            {original ? (
                <div className="space-y-1 rounded-md bg-secondary p-4 text-sm">
                    <input type="hidden" name="originalMoveId" value={original.id} />
                    <p className="font-semibold">Movimentação original</p>
                    <p className="break-all">{original.id}</p>
                    <p>{original.productName} · {original.type === 'in' ? 'Entrada' : 'Saída'} · {original.quantity}</p>
                    <p>{new Date(original.createdAt).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} · {moveNatureLabels[original.nature]} · {original.userName} <span className="whitespace-nowrap text-muted-foreground">#{formatAccountCode(original.userCode)}</span></p>
                    {correction ? <>
                        <input type="hidden" name="expectedCorrectionCount" value={original.correctionCount} />
                        <p>Quantidade original: {original.quantity}</p>
                        <p>Quantidade efetiva atual: {original.effectiveQuantity}</p>
                        <Label htmlFor="correctedQuantity">Quantidade total correta {costCorrection && '(opcional)'}</Label>
                        <QuantityInput id="correctedQuantity" name="quantity"
                            required={!costCorrection} value={quantity} onValueChange={setQuantity} />
                        <p aria-live="polite">{effect ?? (costCorrection ? 'Deixe a quantidade em branco para manter o saldo.' : 'Informe a quantidade para ver o efeito no saldo.')}</p>
                    </> : <p>O estorno {original.type === 'in' ? 'reduzirá' : 'aumentará'} o saldo em {original.quantity}.</p>}
                </div>
            ) : (
                <>
                    <input type="hidden" name="productId" value={selection?.id ?? ''} />
                    <div className="space-y-2">
                        <Label htmlFor="search">Produto</Label>
                        {selection ? <div className="flex items-center gap-3">
                            <Input id="search" value={selection.name} readOnly />
                            <Button type="button" variant="outline" onClick={() => {
                                setSelection(null);
                                setTerm('');
                            }}>Trocar produto</Button>
                        </div> : <ProductAutocomplete id="search" value={term} onChange={setTerm} onSelect={setSelection}
                            search={searchProductsAction} placeholder="Digite pelo menos dois caracteres" showUnit />}
                        <FieldError errors={state.fieldErrors?.productId} />
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <label className="grid gap-2 text-sm font-medium">Tipo
                            <select name="type" value={direction} onChange={event => setDirection(event.target.value === 'in' ? 'in' : 'out')}
                                className="h-9 rounded-md border border-input bg-background px-3">
                                {directions.includes('in') && <option value="in">Entrada (+)</option>}
                                {directions.includes('out') && <option value="out">Saída (−)</option>}
                            </select>
                        </label>
                        <div className="space-y-2">
                            <Label htmlFor="quantity">Quantidade{selection && ` (${selection.unitType})`}</Label>
                            <QuantityInput id="quantity" name="quantity" value={quantity}
                                onValueChange={setQuantity} required />
                            <FieldError errors={state.fieldErrors?.quantity} />
                        </div>
                    </div>
                </>
            )}
            {(acquisition || costCorrection) && <div className="space-y-2">
                {costCorrection && original?.effectiveUnitPrice != null && <p className="text-sm">
                    Custo de aquisição efetivo {formatCurrency(original.effectiveUnitPrice)}
                </p>}
                <AcquisitionCostField required={acquisition} errors={state.fieldErrors?.unitPrice} value={unitPrice} onChange={setUnitPrice} />
            </div>}
            {nature !== 'normal' && (
                <div className="space-y-2">
                    <Label htmlFor="justification">Justificativa</Label>
                    <Textarea id="justification" name="justification" minLength={10} maxLength={2000} required
                        aria-describedby="justification-help" value={justification} onChange={event => setJustification(event.target.value)} />
                    <p id="justification-help" className="text-sm text-muted-foreground">
                        {nature === 'adjustment' ? 'Descreva o motivo concreto da divergência no estoque.' : correction ? 'Descreva o erro na movimentação original.' : 'Descreva por que a movimentação precisa ser estornada.'} Use de 10 a 1.000 caracteres.
                    </p>
                    <FieldError errors={state.fieldErrors?.justification} />
                </div>
            )}
            {original && <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="confirm" required /> Confirmo {correction ? 'a correção desta movimentação' : 'o estorno desta movimentação'}
            </label>}
            {state.error && <p role="alert" className="feedback text-destructive">{state.error}</p>}
            {state.stale && <Button type="button" variant="outline" onClick={() => router.refresh()}>Atualizar movimentação</Button>}
            <Button type="submit" disabled={pending || state.stale || (!original && !selection) || (correction && !effect && (!costCorrection || !unitPrice.trim()))}>
                {pending ? 'Registrando…' : nature === 'reversal' ? 'Confirmar estorno' : correction ? 'Confirmar correção' : nature === 'adjustment' ? 'Registrar ajuste' : 'Registrar movimentação'}
            </Button>
        </form>
    );
}
