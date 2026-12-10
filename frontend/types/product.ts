export type ProductOption = {
    id: string;
    name: string;
    unitType: 'kg' | 'g' | 'l' | 'ml' | 'un';
};

export type Product = ProductOption & {
    categoryId: string;
    deletedAt: string | null;
    hasMovementHistory: boolean;
    categoryName?: string;
    unitPrice?: `${number}` | null;
    referenceUnitPrice?: `${number}` | null;
    hasCostHistory?: boolean;
    quantity: string;
    minimumQuantity: string;
    maximumQuantity: string;
    createdAt?: string;
    updatedAt?: string;
};
