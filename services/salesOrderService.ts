import { fetchWithAuth } from '@/lib/fetchWithAuth';
import type { PriceList } from '@/services/customerService';

const BASE = `${process.env.NEXT_PUBLIC_API_URL}/api/v1/sales-orders`;

export type SalesOrderStatus = 'PENDING' | 'PRINTED' | 'CANCELLED';

export const SALES_ORDER_STATUS_LABELS: Record<SalesOrderStatus, string> = {
    PENDING: 'Pendiente',
    PRINTED: 'Impreso',
    CANCELLED: 'Cancelado',
};

type PersonRef = { id: string; name: string; lastname: string } | null;

export interface SalesOrderItem {
    id: string;
    productId: string;
    productName: string;
    quantity: number;
    unitPrice: string | number;
    discountPercent: string | number;
    lineTotal: string | number;
    /** Código del producto al cargar el renglón. */
    productCode: string | null;
    // Pesable: precio por kg; el importe (lineTotal) es 0 hasta que se carga el peso real.
    isWeighable: boolean;
    weightKg: string | number | null;
}

export interface SalesOrder {
    id: string;
    orderNumber: number;
    customerId: string;
    sellerId: string;
    priceList: PriceList;
    deliveryDate: string;
    status: SalesOrderStatus;
    subtotal: string | number;
    discountTotal: string | number;
    total: string | number;
    /** true = algún pesable sin pesar: al total todavía le falta sumarlo. */
    weightPending: boolean;
    notes: string | null;
    cancelReason: string | null;
    cancelledAt: string | null;
    createdAt: string;
    updatedAt: string;
    customer: {
        id: string;
        customerNumber: number;
        businessName: string;
        address: string | null;
        phone: string | null;
        priceList: PriceList;
        barrio: { id: string; name: string; zone: { id: string; zoneName: string } | null } | null;
    } | null;
    seller: PersonRef;
    createdBy?: PersonRef;
    updatedBy?: PersonRef;
    cancelledBy?: PersonRef;
    items?: SalesOrderItem[];
}

export interface SalesOrdersPage {
    items: SalesOrder[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
}

export interface SellerSummary {
    sellerId: string;
    seller: { id: string; name: string; lastname: string };
    count: number;
    total: number;
}

export interface SalesOrderFilters {
    deliveryDate?: string;
    sellerId?: string;
    customerId?: string;
    status?: SalesOrderStatus | '';
    search?: string;
}

export interface SalesOrderLineInput {
    productId: string;
    quantity: number;
    discountPercent: number;
}

export interface SalesOrderInput {
    customerId: string;
    sellerId?: string;
    deliveryDate?: string;
    notes?: string | null;
    items: SalesOrderLineInput[];
}

function toQuery(filters: SalesOrderFilters) {
    const query = new URLSearchParams();
    if (filters.deliveryDate) query.set('deliveryDate', filters.deliveryDate);
    if (filters.sellerId) query.set('sellerId', filters.sellerId);
    if (filters.customerId) query.set('customerId', filters.customerId);
    if (filters.status) query.set('status', filters.status);
    if (filters.search) query.set('search', filters.search);
    return query;
}

export async function getSalesOrdersMeta(): Promise<{ today: string; defaultDeliveryDate: string }> {
    const res = await fetchWithAuth(`${BASE}/meta`);
    return (await res.json()).data;
}

export async function getSalesOrders(
    filters: SalesOrderFilters & { page?: number; limit?: number }
): Promise<SalesOrdersPage> {
    const query = toQuery(filters);
    query.set('page', String(filters.page ?? 1));
    query.set('limit', String(filters.limit ?? 20));
    const res = await fetchWithAuth(`${BASE}?${query}`);
    return (await res.json()).data;
}

export async function getSalesOrdersSummary(filters: SalesOrderFilters): Promise<SellerSummary[]> {
    const res = await fetchWithAuth(`${BASE}/summary?${toQuery(filters)}`);
    return (await res.json()).data;
}

export async function getSalesOrder(id: string): Promise<SalesOrder> {
    const res = await fetchWithAuth(`${BASE}/${id}`);
    return (await res.json()).data;
}

export async function createSalesOrder(data: SalesOrderInput): Promise<SalesOrder> {
    const res = await fetchWithAuth(BASE, { method: 'POST', body: JSON.stringify(data) });
    return (await res.json()).data;
}

export async function updateSalesOrder(
    id: string,
    data: Partial<Omit<SalesOrderInput, 'customerId'>>
): Promise<SalesOrder> {
    const res = await fetchWithAuth(`${BASE}/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    return (await res.json()).data;
}

export async function cancelSalesOrder(id: string, reason?: string): Promise<SalesOrder> {
    const res = await fetchWithAuth(`${BASE}/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify(reason ? { reason } : {}),
    });
    return (await res.json()).data;
}

// --- pesables ---

export interface WeighableLine {
    itemId: string;
    orderId: string;
    orderNumber: number;
    orderStatus: SalesOrderStatus;
    customer: { id: string; customerNumber: number; businessName: string; contactName: string | null; address: string | null };
    seller: PersonRef;
    productId: string;
    productCode: string | null;
    productName: string;
    quantity: number;
    unitPrice: string | number;
    discountPercent: string | number;
    weightKg: string | number | null;
    lineTotal: string | number;
    weighedAt: string | null;
    weighedBy: PersonRef;
}

/** Renglones pesables de un día de reparto (planilla / carga de pesos). ADMIN. */
export async function getWeighables(deliveryDate: string): Promise<WeighableLine[]> {
    const res = await fetchWithAuth(`${BASE}/weighables?deliveryDate=${deliveryDate}`);
    return (await res.json()).data;
}

/** Carga (o borra, con null) pesos reales. ADMIN. */
export async function setWeights(items: { itemId: string; weightKg: number | null }[]): Promise<{ updatedOrders: number[] }> {
    const res = await fetchWithAuth(`${BASE}/weights`, { method: 'PUT', body: JSON.stringify({ items }) });
    return (await res.json()).data;
}

export const fmtKg = (kg: number | string) =>
    `${Number(kg).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 3 })} kg`;

// --- dinero (mismo cálculo que el backend: centavos enteros) ---

export const fmtMoney = (n: number | string) =>
    `$${Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Bruto de un renglón en centavos. Pesable (`grams`): precio por kg × gramos / 1000. */
export function grossCents(unitPrice: number, quantity: number, grams: number | null = null) {
    return grams === null ? Math.round(unitPrice * 100) * quantity : Math.round((Math.round(unitPrice * 100) * grams) / 1000);
}

/** Neto de un renglón en centavos: bruto − descuento %, redondeado. */
export function lineCents(unitPrice: number, quantity: number, discountPercent: number, grams: number | null = null) {
    const gross = grossCents(unitPrice, quantity, grams);
    return gross - Math.round((gross * Math.round(discountPercent * 100)) / 10_000);
}

const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

/** 'YYYY-MM-DD' → 'Martes 22/12' (día de la semana + día/mes). */
export function fmtDeliveryDate(date: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
    const weekday = WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
    return `${weekday} ${date.slice(8, 10)}/${date.slice(5, 7)}`;
}
