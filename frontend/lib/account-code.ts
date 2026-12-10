export function formatAccountCode(code: number) {
    return String(code).padStart(6, '0');
}
