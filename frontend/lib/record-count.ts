export type RecordEntity = { singular: string; plural: string };

export const recordEntities = {
    products: { singular: "produto", plural: "produtos" },
    categories: { singular: "categoria", plural: "categorias" },
    users: { singular: "usuário", plural: "usuários" },
    sectors: { singular: "setor", plural: "setores" },
    moves: { singular: "movimentação", plural: "movimentações" },
} satisfies Record<string, RecordEntity>;

const recordFormat = new Intl.NumberFormat("pt-BR");

export function formatRecordCount(count: number) {
    return recordFormat.format(count);
}
