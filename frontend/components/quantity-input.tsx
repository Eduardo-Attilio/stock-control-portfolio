import type { ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { normalizeQuantity } from '@/schemas/product';

type Props = Omit<ComponentProps<typeof Input>, 'type' | 'inputMode' | 'onChange' | 'onBlur'> & {
    onValueChange?: (value: string) => void;
};

export function QuantityInput({ onValueChange, ...props }: Props) {
    return <Input {...props} type="text" inputMode="decimal"
        onChange={onValueChange && (event => onValueChange(event.currentTarget.value))}
        onBlur={event => {
            const input = event.currentTarget;
            const normalized = normalizeQuantity(input.value);
            if (normalized === input.value) return;
            if (onValueChange) onValueChange(normalized);
            else input.value = normalized;
        }} />;
}
