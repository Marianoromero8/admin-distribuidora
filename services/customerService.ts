import { fetchWithAuth } from '@/lib/fetchWithAuth';

const BASE = `${process.env.NEXT_PUBLIC_API_URL}/api/v1/customers`;

export type PriceList = 'GASTRONOMICOS' | 'MERCADOS';

export const PRICE_LIST_LABELS: Record<PriceList, string> = {
    GASTRONOMICOS: 'Gastronómicos',
    MERCADOS: 'Mercados / Almacenes',
};

type PersonRef = { id: string; name: string; lastname: string } | null;

export interface Customer {
    id: string;
    customerNumber: number;
    businessName: string;
    contactName: string | null;
    cuit: string | null;
    dni: string | null;
    phone: string | null;
    email: string | null;
    address: string | null;
    priceList: PriceList;
    creditLimit: string | number | null;
    sellerId: string | null;
    barrioId: string | null;
    barrio: { id: string; name: string; zoneId: string; zone: { id: string; zoneName: string } | null } | null;
    notes: string | null;
    isActive: boolean;
    seller: PersonRef;
    duplicateAuthorizedBy: PersonRef;
    duplicateAuthorizedAt: string | null;
    previousCustomerNumber: number | null;
    renumberedAt: string | null;
    createdAt: string;
}

export interface CustomersPage {
    items: Customer[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
}

export interface CustomerInput {
    businessName: string;
    contactName?: string | null;
    cuit?: string | null;
    dni?: string | null;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    priceList: PriceList;
    creditLimit?: number | null;
    sellerId?: string | null;
    barrioId?: string;
    notes?: string | null;
    customerNumber?: number;
    isActive?: boolean;
    force?: boolean;
}

export type DuplicateField = 'cuit' | 'dni' | 'phone' | 'email' | 'address';

export const DUPLICATE_FIELD_LABELS: Record<DuplicateField, string> = {
    cuit: 'CUIT/CUIL',
    dni: 'DNI',
    phone: 'Teléfono',
    email: 'Email',
    address: 'Dirección',
};

export interface DuplicateDetails {
    code: 'DUPLICATE_CUSTOMER';
    strict: boolean;
    canForce: boolean;
    matches: {
        id: string;
        customerNumber: number;
        businessName: string;
        isActive: boolean;
        fields: DuplicateField[];
    }[];
}

/** Devuelve los detalles si el error es un cliente duplicado (409 del backend). */
export function getDuplicateDetails(err: unknown): DuplicateDetails | null {
    const details = (err as { details?: { code?: string } })?.details;
    return details?.code === 'DUPLICATE_CUSTOMER' ? (details as DuplicateDetails) : null;
}

export async function getCustomers(params: {
    page?: number;
    limit?: number;
    search?: string;
    priceList?: PriceList | '';
    sellerId?: string;
    zoneId?: string;
    isActive?: boolean;
}): Promise<CustomersPage> {
    const query = new URLSearchParams({
        page: String(params.page ?? 1),
        limit: String(params.limit ?? 20),
    });
    if (params.search) query.set('search', params.search);
    if (params.priceList) query.set('priceList', params.priceList);
    if (params.sellerId) query.set('sellerId', params.sellerId);
    if (params.zoneId) query.set('zoneId', params.zoneId);
    if (params.isActive !== undefined) query.set('isActive', String(params.isActive));
    const res = await fetchWithAuth(`${BASE}?${query}`);
    return (await res.json()).data;
}

export async function createCustomer(data: CustomerInput): Promise<Customer> {
    const res = await fetchWithAuth(BASE, { method: 'POST', body: JSON.stringify(data) });
    return (await res.json()).data;
}

export async function updateCustomer(id: string, data: Partial<CustomerInput>): Promise<Customer> {
    const res = await fetchWithAuth(`${BASE}/${id}`, { method: 'PUT', body: JSON.stringify(data) });
    return (await res.json()).data;
}

// --- Rangos de numeración por vendedor ---

export interface NumberRange {
    id: string;
    sellerId: string;
    rangeStart: number;
    rangeEnd: number;
    seller: PersonRef;
    used: number;
    available: number;
    size: number;
}

export async function getNumberRanges(): Promise<NumberRange[]> {
    const res = await fetchWithAuth(`${BASE}/number-ranges`);
    return (await res.json()).data;
}

export async function createNumberRange(data: {
    sellerId: string;
    rangeStart: number;
    rangeEnd: number;
}): Promise<void> {
    await fetchWithAuth(`${BASE}/number-ranges`, { method: 'POST', body: JSON.stringify(data) });
}

export async function updateNumberRange(
    id: string,
    data: { sellerId: string; rangeStart: number; rangeEnd: number }
): Promise<void> {
    await fetchWithAuth(`${BASE}/number-ranges/${id}`, { method: 'PUT', body: JSON.stringify(data) });
}

export async function deleteNumberRange(id: string): Promise<void> {
    await fetchWithAuth(`${BASE}/number-ranges/${id}`, { method: 'DELETE' });
}
