export type Category = {
    id: string;
    name: string;
    productCount?: number;
    deletedAt: string | null;
    hasMovementHistory: boolean;
    hasLinkedProducts?: boolean;
    hasActiveProducts?: boolean;
    createdAt?: string;
    updatedAt?: string;
};
