import { sql, type SQLWrapper } from 'drizzle-orm';

// Unicode White_Space. Share the character set between JavaScript and PostgreSQL.
const whitespace = String.raw`[\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+`;
const whitespacePattern = new RegExp(whitespace, 'gu');
const sqlWhitespace = sql.raw("U&'" + whitespace.replaceAll('\\u', '\\') + "'");

export const catalogNameIndexes = {
    products: 'products_catalog_name_unique',
    categories: 'categories_catalog_name_unique',
    sectors: 'sectors_catalog_name_unique',
} as const;

export const catalogNameConflictMessages = {
    products: 'Product name already registered',
    categories: 'Category name already registered',
    sectors: 'Sector name already registered',
} as const;

export function normalizeCatalogName(name: string) {
    return name.replace(whitespacePattern, ' ').replace(/^ | $/g, '');
}

export function catalogNameKey(name: SQLWrapper) {
    return sql`(lower(btrim(regexp_replace(${name} COLLATE "C", ${sqlWhitespace}, ' ', 'g'))
        COLLATE public.stock_pt_br) COLLATE "C")`;
}
