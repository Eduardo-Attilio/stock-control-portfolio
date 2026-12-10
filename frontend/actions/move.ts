'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { apiUnavailableMessage, getApiClientErrorMessage, getServerApi } from '@/lib/server-api';
import { getFieldErrors } from '@/lib/utils';
import { can, directionOperation } from '@/lib/access';
import { justificationSchema, moveSchema, positiveQuantity } from '@/schemas/move';
import { getCurrentUser, handleUnavailableSession, redirectOnAccessError, requireCapability } from '@/services/auth';
import { acquisitionCost, acquisitionCostApiError } from '@/schemas/product';
import type { MoveNature } from '@/types/move';

type State = { error: string; stale?: boolean; fieldErrors?: Record<string, string[]>; success?: string };

const messages: Record<string, string> = {
    'Corrected quantity differs from the original quantity': 'As correções vinculadas impedem o estorno integral.',
    'Movement correction is unchanged': 'Os valores informados já são os valores efetivos.',
    'Movement corrections have changed': 'Outra correção foi registrada. Atualize a movimentação antes de tentar novamente.',
    'Use the original movement for linked changes': 'Abra a movimentação original para registrar uma alteração vinculada.',
    'Correction would make historical stock negative': 'A correção deixaria o estoque negativo em algum momento do histórico.',
    'Legacy movement history cannot be reconciled': 'O histórico anterior deste produto não permite recalcular o estoque com segurança.',
    'No valid stock cost basis': 'O produto não tem uma base de custo válida para esta operação.',
    'Only entries accept cost corrections': 'Somente entradas aceitam correção de custo.',
    'Movement already reversed': 'Esta movimentação já foi estornada.',
    'Movement request already used': 'Este envio já foi usado. Confira a movimentação antes de tentar novamente.',
    'Active product not found': 'O produto está inativo ou não foi encontrado.',
    'Original movement not found': 'A movimentação original não foi encontrada.',
    'A reversal cannot be reversed': 'Um estorno não pode ser estornado.',
    'Invalid request fields': 'Confira os dados e o tamanho da justificativa, quando exigida.',
};

export async function createMoveAction(nature: MoveNature | 'correction', _state: State, form: FormData): Promise<State> {
    if (nature !== 'normal' && nature !== 'adjustment' && nature !== 'reversal' && nature !== 'correction') return { error: 'Operação inválida.' };
    const operations = { adjustment: 'adjust', correction: 'correct', reversal: 'reverse' } as const;
    const user = await (nature === 'normal' ? getCurrentUser() : requireCapability('moves', operations[nature]))
        .catch(handleUnavailableSession);
    if (!user) return { error: apiUnavailableMessage };
    let payload;
    let path = '/api/moves';

    if (nature === 'correction') {
        const originalMoveId = z.uuid().safeParse(form.get('originalMoveId'));
        const quantity = form.get('quantity');
        const cost = form.get('unitPrice');
        const correctedQuantity = positiveQuantity.optional().safeParse(quantity || undefined);
        const correctedUnitPrice = acquisitionCost.optional().safeParse(typeof cost === 'string' ? cost.trim() || undefined : cost ?? undefined);
        const count = form.get('expectedCorrectionCount');
        if (!originalMoveId.success || typeof count !== 'string' || !/^\d+$/.test(count) ||
            !Number.isSafeInteger(Number(count))) return { error: 'Consulte novamente a movimentação original.' };
        if (!correctedQuantity.success) return { error: 'Informe uma quantidade total maior que zero.' };
        if (!correctedUnitPrice.success) return { error: 'Informe um custo de aquisição válido.',
            fieldErrors: { unitPrice: correctedUnitPrice.error.issues.map(issue => issue.message) } };
        if (correctedQuantity.data === undefined && correctedUnitPrice.data === undefined) return { error: 'Informe a quantidade ou o custo correto.' };
        if (form.get('confirm') !== 'on') return { error: 'Confirme a correção antes de continuar.' };
        payload = { originalMoveId: originalMoveId.data, correctedQuantity: correctedQuantity.data,
            correctedUnitPrice: correctedUnitPrice.data, expectedCorrectionCount: Number(count) };
        path += '/corrections';
    } else if (nature === 'reversal') {
        const originalMoveId = form.get('originalMoveId');
        if (form.get('confirm') !== 'on') return { error: 'Confirme o estorno antes de continuar.' };
        if (!z.uuid().safeParse(originalMoveId).success) return { error: 'Selecione uma movimentação original válida.' };
        payload = { originalMoveId };
        path += '/reversals';
    } else {
        const parsed = moveSchema.safeParse({
            productId: form.get('productId'), type: form.get('type'), quantity: form.get('quantity'),
        });
        if (!parsed.success) return { error: 'Confira os dados da movimentação.', fieldErrors: getFieldErrors(parsed.error) };
        const requestId = z.uuidv4().safeParse(form.get('requestId'));
        if (!requestId.success) return { error: 'Recarregue o formulário antes de registrar a movimentação.' };
        payload = { ...parsed.data, requestId: requestId.data };
        if (nature === 'adjustment') path += '/adjustments';
        else {
            if (!can(user, 'moves', directionOperation(parsed.data.type))) return { error: 'Você não tem permissão para registrar esta movimentação.' };
            if (parsed.data.type === 'in') {
                const unitPrice = acquisitionCost.safeParse(form.get('unitPrice'));
                if (!unitPrice.success) return { error: 'Confira o custo de aquisição.', fieldErrors: { unitPrice: unitPrice.error.issues.map(issue => issue.message) } };
                payload = { ...payload, unitPrice: unitPrice.data };
            }
        }
    }

    if (nature !== 'normal') {
        const reason = justificationSchema.safeParse(form.get('justification'));
        if (!reason.success) {
            return { error: 'Confira a justificativa.', fieldErrors: { justification: ['Informe de 10 a 1.000 caracteres, descrevendo o motivo da operação.'] } };
        }
        payload = { ...payload, justification: reason.data };
    }

    try {
        const api = await getServerApi();
        await api.post(path, payload);
    } catch (error) {
        redirectOnAccessError(error);
        const message = getApiClientErrorMessage(error);
        const costError = acquisitionCostApiError(message);
        if (costError && (nature === 'correction' || (nature === 'normal' && form.get('type') === 'in'))) {
            return { error: 'Confira o custo de aquisição.', fieldErrors: { unitPrice: [costError] } };
        }
        if (message && /^Estoque insuficiente\. Quantidade disponível para saída: \d+(?:,\d+)? (?:unidades?|kg|g|l|ml)\.$/.test(message)) {
            return { error: message };
        }
        return { stale: message === 'Movement corrections have changed' || message === 'Movement already reversed',
            error: message && Object.hasOwn(messages, message) ? messages[message] : 'Não foi possível registrar a movimentação.' };
    }
    revalidatePath('/moves');
    revalidatePath('/products');
    revalidatePath('/dashboard');
    if (can(user, 'moves')) redirect('/moves');
    return { error: '', success: 'Movimentação registrada.' };
}
