import type { Account } from './account-policy';

export function visiblePrice<T extends {
    unitPrice: string | null; effectiveUnitPrice?: string | null;
    correctedUnitPrice?: string | null; referenceUnitPrice?: string | null; hasCostHistory?: boolean;
}>(actor: Account, row: T) {
    if (actor.role === 'master') return row;
    const { unitPrice, effectiveUnitPrice, correctedUnitPrice, referenceUnitPrice, hasCostHistory, ...operationalFields } = row;
    return operationalFields;
}
