import { fetchWithAuth } from '@/lib/fetchWithAuth';
import type { ApiZone } from '@/lib/schemas';

const BASE = `${process.env.NEXT_PUBLIC_API_URL}/api/v1`;

export async function getAllZones(): Promise<ApiZone[]> {
    const res = await fetchWithAuth(`${BASE}/zones`);
    return (await res.json()).data;
}

export async function createZone(zoneName: string): Promise<ApiZone> {
    const res = await fetchWithAuth(`${BASE}/zones`, {
        method: 'POST',
        body: JSON.stringify({ zoneName }),
    });
    return (await res.json()).data;
}

export async function updateZone(id: string, data: { zoneName?: string; isActive?: boolean }): Promise<ApiZone> {
    const res = await fetchWithAuth(`${BASE}/zones/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
    });
    return (await res.json()).data;
}

export async function deleteZone(id: string): Promise<void> {
    await fetchWithAuth(`${BASE}/zones/${id}`, { method: 'DELETE' });
}

// --- Barrios (cada barrio pertenece a una sola zona) ---

export interface Barrio {
    id: string;
    name: string;
    zoneId: string;
    isActive: boolean;
    zone: { id: string; zoneName: string; isActive: boolean } | null;
}

export async function getBarrios(params: { zoneId?: string; isActive?: boolean } = {}): Promise<Barrio[]> {
    const query = new URLSearchParams();
    if (params.zoneId) query.set('zoneId', params.zoneId);
    if (params.isActive !== undefined) query.set('isActive', String(params.isActive));
    const res = await fetchWithAuth(`${BASE}/zones/barrios?${query}`);
    return (await res.json()).data;
}

export async function createBarrio(zoneId: string, name: string): Promise<Barrio> {
    const res = await fetchWithAuth(`${BASE}/zones/${zoneId}/barrios`, {
        method: 'POST',
        body: JSON.stringify({ name }),
    });
    return (await res.json()).data;
}

export async function updateBarrio(
    id: string,
    data: { name?: string; zoneId?: string; isActive?: boolean }
): Promise<Barrio> {
    const res = await fetchWithAuth(`${BASE}/zones/barrios/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data),
    });
    return (await res.json()).data;
}

export async function deleteBarrio(id: string): Promise<void> {
    await fetchWithAuth(`${BASE}/zones/barrios/${id}`, { method: 'DELETE' });
}

// --- Grilla semanal: zonas por persona y día, como vendedor o repartidor ---

export type AssignmentType = 'SELLER' | 'DRIVER';
export type GridDay = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY';

export const ASSIGNMENT_LABELS: Record<AssignmentType, string> = {
    SELLER: 'Vendedor (preventa)',
    DRIVER: 'Repartidor (entrega)',
};

export const GRID_DAYS: { key: GridDay; label: string }[] = [
    { key: 'MONDAY', label: 'Lunes' },
    { key: 'TUESDAY', label: 'Martes' },
    { key: 'WEDNESDAY', label: 'Miércoles' },
    { key: 'THURSDAY', label: 'Jueves' },
    { key: 'FRIDAY', label: 'Viernes' },
    { key: 'SATURDAY', label: 'Sábado' },
];

export interface GridEntry {
    id: string;
    userId: string;
    zoneId: string;
    dayOfWeek: string;
    assignmentType: AssignmentType;
    zone: { id: string; zoneName: string; isActive: boolean } | null;
}

export interface ZoneGrid {
    people: { id: string; name: string; lastname: string; role: string }[];
    entries: GridEntry[];
}

export async function getZoneGrid(): Promise<ZoneGrid> {
    const res = await fetchWithAuth(`${BASE}/zones/grid`);
    return (await res.json()).data;
}

export async function setGridCell(data: {
    userId: string;
    dayOfWeek: GridDay;
    assignmentType: AssignmentType;
    zoneIds: string[];
}): Promise<GridEntry[]> {
    const res = await fetchWithAuth(`${BASE}/zones/grid`, {
        method: 'PUT',
        body: JSON.stringify(data),
    });
    return (await res.json()).data;
}
