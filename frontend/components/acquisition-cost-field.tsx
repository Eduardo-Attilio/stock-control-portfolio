import { FieldError } from '@/components/field-error';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Props = { required: boolean; errors?: string[]; value?: string; onChange?: (value: string) => void };

export function AcquisitionCostField({ required, errors, value, onChange }: Props) {
    return (
        <div className="space-y-2">
            <Label htmlFor="unitPrice">Custo unitário de aquisição (R$){!required && ' · opcional'}</Label>
            <Input id="unitPrice" name="unitPrice" type="text" inputMode="decimal"
                aria-required={required} aria-invalid={Boolean(errors?.length)}
                aria-describedby={errors?.length ? 'unitPrice-error' : undefined}
                value={value} onChange={onChange && (event => onChange(event.target.value))} />
            <FieldError id="unitPrice-error" errors={errors} />
        </div>
    );
}
