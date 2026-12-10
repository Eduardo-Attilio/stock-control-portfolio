import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { ZodError } from "zod"
import type { Product } from "@/types/product"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const toCents = (amount: number) => Math.round(amount * 100);
export const fromCents = (cents: number) => cents / 100;

const currencyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2,
});

// PostgreSQL returns numeric aggregates as exact decimal strings in cents.
const inReais = (cents: number | `${number}`) =>
  typeof cents === "string" ? `${cents}e-2` as `${number}` : fromCents(cents);

export const formatCurrency = (cents: number | `${number}`) => currencyFormatter.format(inReais(cents));

export function productCostLabel(product: Pick<Product, 'unitPrice' | 'quantity' | 'hasCostHistory'>) {
  if (product.unitPrice != null) return formatCurrency(product.unitPrice);
  if (Number(product.quantity) > 0) return 'Indisponível no legado';
  return product.hasCostHistory ? 'Sem saldo · com histórico' : '—';
}

export function getFieldErrors(error: ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  error.issues.forEach(issue => {
    const key = issue.path[0] as string;
    if (!fieldErrors[key]) fieldErrors[key] = [];
    fieldErrors[key].push(issue.message);
  });
  return fieldErrors;
}

