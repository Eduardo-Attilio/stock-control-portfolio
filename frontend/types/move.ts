export type MoveType = 'in' | 'out';
export type MoveNature = 'normal' | 'adjustment' | 'reversal';

export const moveNatureLabels: Record<MoveNature, string> = {
    normal: 'Normal',
    adjustment: 'Ajustes físicos e correções',
    reversal: 'Estorno',
};

export type Move = {
    id: string;
    productId: string;
    productName: string;
    userId: string;
    userName: string;
    userCode: number;
    type: MoveType;
    nature: MoveNature;
    quantity: string;
    unitPrice?: `${number}` | null;
    effectiveUnitPrice?: `${number}` | null;
    correctedUnitPrice?: `${number}` | null;
    correctedQuantity?: string | null;
    justification: string | null;
    adjustmentKind: 'physical' | 'correction' | null;
    isReversed: boolean;
    correctionCount: number;
    effectiveQuantity: string | null;
    canReverse: boolean;
    canCorrect: boolean;
    originalMoveId: string | null;
    createdAt: string;
};
