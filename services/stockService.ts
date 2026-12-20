import { fetchWithAuth } from '@/lib/fetchWithAuth';

const BASE = `${process.env.NEXT_PUBLIC_API_URL}/api/v1/stock`;

export type StockMovementType =
    | 'INITIAL'
    | 'MANUAL_ADJUSTMENT'
    | 'SHRINKAGE'
    | 'SUPPLIER_INTAKE'
    | 'SALE'
    | 'SALE_CANCEL'
    | 'RETURN';

export const STOCK_MOVEMENT_LABELS: Record<StockMovementType, string> = {
    INITIAL: 'Stock inicial',
    MANUAL_ADJUSTMENT: 'Ajuste / recuento',
    SHRINKAGE: 'Merma / rotura',
    SUPPLIER_INTAKE: 'Ingreso proveedor',
    SALE: 'Venta',
    SALE_CANCEL: 'Venta cancelada',
    RETURN: 'Devolución',
};

export interface StockMovement {
    id: string;
    productId: string;
    type: StockMovementType;
    quantity: number;
    stockBefore: number;
    stockAfter: number;
    note: string | null;
    referenceType: string | null;
    referenceId: string | null;
    createdAt: string;
    product: { id: string; productName: string } | null;
    user: { id: string; name: string; lastname: string } | null;
}

export interface StockMovementsPage {
    items: StockMovement[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
}

export interface StockResult {
    productId: string;
    stockBefore: number;
    stockAfter: number;
}

export async function getStockMovements(params: {
    page?: number;
    limit?: number;
    productId?: string;
    type?: StockMovementType | '';
    dateFrom?: string;
    dateTo?: string;
}): Promise<StockMovementsPage> {
    const query = new URLSearchParams({
        page: String(params.page ?? 1),
        limit: String(params.limit ?? 20),
    });
    if (params.productId) query.set('productId', params.productId);
    if (params.type) query.set('type', params.type);
    if (params.dateFrom) query.set('dateFrom', params.dateFrom);
    if (params.dateTo) query.set('dateTo', params.dateTo);
    const res = await fetchWithAuth(`${BASE}/movements?${query}`);
    return (await res.json()).data;
}

export async function registerShrinkage(data: {
    productId: string;
    quantity: number;
    note: string;
}): Promise<StockResult> {
    const res = await fetchWithAuth(`${BASE}/shrinkage`, {
        method: 'POST',
        body: JSON.stringify(data),
    });
    return (await res.json()).data;
}

export async function registerAdjustment(data: {
    productId: string;
    newStock: number;
    note: string;
}): Promise<StockResult> {
    const res = await fetchWithAuth(`${BASE}/adjustments`, {
        method: 'POST',
        body: JSON.stringify(data),
    });
    return (await res.json()).data;
}
