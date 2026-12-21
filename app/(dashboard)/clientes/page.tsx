'use client';
import { useCallback, useEffect, useState } from 'react';
import Swal from 'sweetalert2';
import { Pencil, Power, PowerOff } from 'lucide-react';
import { isAdmin } from '@/lib/auth';
import type { ApiUser, ApiZone } from '@/lib/schemas';
import { getAllUsers } from '@/services/userService';
import { getAllZones, getBarrios, type Barrio } from '@/services/zoneService';
import {
    createCustomer,
    DUPLICATE_FIELD_LABELS,
    getCustomers,
    getDuplicateDetails,
    PRICE_LIST_LABELS,
    updateCustomer,
    type Customer,
    type CustomerInput,
    type DuplicateDetails,
    type PriceList,
} from '@/services/customerService';
import NumberRangesSection from './NumberRangesSection';

const PAGE_SIZE = 20;
const INPUT =
    'w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#4166e0] bg-white';

const emptyForm = {
    businessName: '',
    contactName: '',
    cuit: '',
    dni: '',
    phone: '',
    email: '',
    address: '',
    barrioId: '',
    priceList: '' as PriceList | '',
    sellerId: '',
    creditLimit: '',
    customerNumber: '',
    notes: '',
};

const fmtMoney = (v: string | number | null) =>
    v === null || v === undefined
        ? '—'
        : Number(v).toLocaleString('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2 });

// Los datos del cliente los carga gente: siempre escapados antes de ir a HTML.
const esc = (s: string) =>
    s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function duplicateListHtml(d: DuplicateDetails) {
    const items = d.matches
        .map(
            (m) =>
                `<li style="margin-bottom:6px"><b>N° ${m.customerNumber}</b> — ${esc(m.businessName)}${m.isActive ? '' : ' <i>(inactivo)</i>'}<br><span style="color:#b45309">Coincide: ${m.fields.map((f) => DUPLICATE_FIELD_LABELS[f]).join(', ')}</span></li>`
        )
        .join('');
    return `<ul style="text-align:left;font-size:14px;list-style:none;padding:0;margin:12px 0 0">${items}</ul>`;
}

export default function ClientesPage() {
    const [userIsAdmin, setUserIsAdmin] = useState(false);
    const [sellers, setSellers] = useState<ApiUser[]>([]);
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [total, setTotal] = useState(0);

    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [filterPriceList, setFilterPriceList] = useState<PriceList | ''>('');
    const [filterSeller, setFilterSeller] = useState('');
    const [filterZone, setFilterZone] = useState('');
    const [zones, setZones] = useState<ApiZone[]>([]);
    const [barrios, setBarrios] = useState<Barrio[]>([]);
    const [filterActive, setFilterActive] = useState('true');

    const [showForm, setShowForm] = useState(false);
    const [editing, setEditing] = useState<Customer | null>(null);
    const [form, setForm] = useState({ ...emptyForm });
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [rangesRefresh, setRangesRefresh] = useState(0);

    useEffect(() => {
        Promise.all([getAllZones(), getBarrios()])
            .then(([z, b]) => {
                setZones(z);
                setBarrios(b);
            })
            .catch(console.error);
        const admin = isAdmin();
        setUserIsAdmin(admin);
        // El listado de usuarios es ADMIN-only en el backend.
        if (admin) {
            getAllUsers()
                // Pueden ser vendedor habitual: VENDEDOR o ADMIN activos (un repartidor no).
                .then((users) => setSellers(users.filter((u) => u.isActive && (u.role === 'SELLER' || u.role === 'ADMIN'))))
                .catch(console.error);
        }
    }, []);

    useEffect(() => {
        const t = setTimeout(() => {
            setDebouncedSearch(search.trim());
            setPage(1);
        }, 400);
        return () => clearTimeout(t);
    }, [search]);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const result = await getCustomers({
                page,
                limit: PAGE_SIZE,
                search: debouncedSearch || undefined,
                priceList: filterPriceList,
                sellerId: filterSeller || undefined,
                zoneId: filterZone || undefined,
                isActive: filterActive === '' ? undefined : filterActive === 'true',
            });
            setCustomers(result.items);
            setTotalPages(Math.max(1, result.totalPages));
            setTotal(result.total);
        } catch (e) {
            Swal.fire('Error', e instanceof Error ? e.message : 'No se pudieron cargar los clientes', 'error');
        } finally {
            setLoading(false);
        }
    }, [page, debouncedSearch, filterPriceList, filterSeller, filterZone, filterActive]);

    useEffect(() => {
        load();
    }, [load]);

    const field = (key: keyof typeof emptyForm, value: string) => setForm((f) => ({ ...f, [key]: value }));

    const openCreate = () => {
        setEditing(null);
        setForm({ ...emptyForm });
        setError('');
        setShowForm(true);
    };

    const openEdit = (c: Customer) => {
        setEditing(c);
        setForm({
            businessName: c.businessName,
            contactName: c.contactName ?? '',
            cuit: c.cuit ?? '',
            dni: c.dni ?? '',
            phone: c.phone ?? '',
            email: c.email ?? '',
            address: c.address ?? '',
            barrioId: c.barrioId ?? '',
            priceList: c.priceList,
            sellerId: c.sellerId ?? '',
            creditLimit: c.creditLimit === null ? '' : String(Number(c.creditLimit)),
            customerNumber: String(c.customerNumber),
            notes: c.notes ?? '',
        });
        setError('');
        setShowForm(true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const buildPayload = (): CustomerInput | null => {
        if (form.businessName.trim().length < 2) return setError('Ingresá el nombre del comercio.'), null;
        if (!form.priceList) return setError('Elegí la lista de precios.'), null;
        if (!form.cuit.trim() && !form.dni.trim()) return setError('Es obligatorio el CUIT/CUIL o el DNI.'), null;
        if (!form.barrioId) return setError('Elegí el barrio del cliente.'), null;
        const payload: CustomerInput = {
            businessName: form.businessName.trim(),
            contactName: form.contactName,
            cuit: form.cuit,
            dni: form.dni,
            phone: form.phone,
            email: form.email,
            address: form.address,
            barrioId: form.barrioId,
            priceList: form.priceList,
            notes: form.notes,
        };
        if (userIsAdmin) {
            payload.sellerId = form.sellerId || null;
            if (form.creditLimit.trim() === '') payload.creditLimit = null;
            else {
                const limit = Number(form.creditLimit);
                if (!Number.isFinite(limit) || limit < 0) return setError('Límite de crédito inválido.'), null;
                payload.creditLimit = limit;
            }
            if (!editing && form.customerNumber.trim() !== '') {
                const n = parseInt(form.customerNumber, 10);
                if (!Number.isInteger(n) || n < 1) return setError('N° de cliente inválido.'), null;
                payload.customerNumber = n;
            }
        }
        return payload;
    };

    const save = async (payload: CustomerInput) => {
        const saved = editing ? await updateCustomer(editing.id, payload) : await createCustomer(payload);
        setShowForm(false);
        setRangesRefresh((n) => n + 1);
        const renumbered = editing && saved.customerNumber !== editing.customerNumber;
        Swal.fire({
            icon: 'success',
            title: !editing
                ? `Cliente N° ${saved.customerNumber} creado`
                : renumbered
                  ? `Cliente actualizado: N° ${editing.customerNumber} → N° ${saved.customerNumber}`
                  : 'Cliente actualizado',
            text: saved.businessName,
            confirmButtonColor: '#4166e0',
        });
        load();
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        const payload = buildPayload();
        if (!payload) return;
        if (editing && payload.sellerId !== undefined && payload.sellerId !== (editing.sellerId ?? null)) {
            const confirm = await Swal.fire({
                icon: 'question',
                title: 'Cambiar de vendedor',
                text: `Si el N° ${editing.customerNumber} no corresponde al rango del nuevo vendedor, el cliente pasa a tomar el primer número libre de ese rango. El número anterior queda registrado.`,
                showCancelButton: true,
                confirmButtonColor: '#4166e0',
                cancelButtonColor: '#6b7280',
                confirmButtonText: 'Guardar',
                cancelButtonText: 'Volver',
            });
            if (!confirm.isConfirmed) return;
        }
        setSaving(true);
        try {
            await save(payload);
        } catch (err) {
            const dup = getDuplicateDetails(err);
            if (!dup) {
                setError(err instanceof Error ? err.message : 'No se pudo guardar');
            } else if (dup.strict) {
                Swal.fire({
                    icon: 'error',
                    title: 'Ya existe un cliente con ese CUIT/CUIL o DNI',
                    html: duplicateListHtml(dup),
                    confirmButtonColor: '#4166e0',
                });
            } else if (!dup.canForce) {
                Swal.fire({
                    icon: 'warning',
                    title: 'Hay clientes con datos coincidentes',
                    html: `${duplicateListHtml(dup)}<p style="margin-top:12px;font-size:13px">Solo un ADMIN puede confirmar el alta de todas formas.</p>`,
                    confirmButtonColor: '#4166e0',
                });
            } else {
                const confirm = await Swal.fire({
                    icon: 'warning',
                    title: 'Hay clientes con datos coincidentes',
                    html: `${duplicateListHtml(dup)}<p style="margin-top:12px;font-size:13px">Revisá que no sea el mismo cliente antes de continuar.</p>`,
                    showCancelButton: true,
                    confirmButtonColor: '#ef4444',
                    cancelButtonColor: '#6b7280',
                    confirmButtonText: 'Confirmar de todas formas',
                    cancelButtonText: 'Volver',
                });
                if (confirm.isConfirmed) {
                    try {
                        await save({ ...payload, force: true });
                    } catch (err2) {
                        setError(err2 instanceof Error ? err2.message : 'No se pudo guardar');
                    }
                }
            }
        } finally {
            setSaving(false);
        }
    };

    const toggleActive = async (c: Customer) => {
        const result = await Swal.fire({
            title: c.isActive ? '¿Desactivar cliente?' : '¿Reactivar cliente?',
            text: `N° ${c.customerNumber} — ${c.businessName}`,
            icon: 'question',
            showCancelButton: true,
            confirmButtonColor: '#4166e0',
            cancelButtonColor: '#6b7280',
            confirmButtonText: c.isActive ? 'Sí, desactivar' : 'Sí, reactivar',
            cancelButtonText: 'Cancelar',
        });
        if (!result.isConfirmed) return;
        try {
            await updateCustomer(c.id, { isActive: !c.isActive });
            load();
        } catch (err) {
            Swal.fire('Error', err instanceof Error ? err.message : 'No se pudo actualizar', 'error');
        }
    };

    const hasFilters = search || filterPriceList || filterSeller || filterZone || filterActive !== 'true';
    const clearFilters = () => {
        setSearch('');
        setFilterPriceList('');
        setFilterSeller('');
        setFilterZone('');
        setFilterActive('true');
        setPage(1);
    };

    return (
        <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                <div>
                    <h1 className="text-2xl font-bold text-gray-800">Clientes</h1>
                    <p className="text-sm text-gray-500">Maestro de clientes de la distribuidora.</p>
                </div>
                <button
                    onClick={openCreate}
                    className="bg-[#4166e0] text-white px-4 py-2 rounded text-sm font-medium hover:bg-[#3155c9]"
                >
                    + Nuevo cliente
                </button>
            </div>

            {userIsAdmin && <NumberRangesSection sellers={sellers} onChange={load} refreshKey={rangesRefresh} />}

            {showForm && (
                <div className="bg-white rounded-lg border border-gray-200 p-6 mb-6">
                    <h2 className="font-semibold text-gray-700 mb-4">
                        {editing ? `Editar cliente N° ${editing.customerNumber}` : 'Nuevo cliente'}
                    </h2>
                    <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">Comercio / razón social *</label>
                            <input value={form.businessName} onChange={(e) => field('businessName', e.target.value)} className={INPUT} />
                        </div>
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">Persona de contacto</label>
                            <input value={form.contactName} onChange={(e) => field('contactName', e.target.value)} className={INPUT} />
                        </div>
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">CUIT / CUIL</label>
                            <input value={form.cuit} onChange={(e) => field('cuit', e.target.value)} placeholder="20-12345678-9" className={INPUT} />
                        </div>
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">DNI (si no tiene CUIT/CUIL)</label>
                            <input value={form.dni} onChange={(e) => field('dni', e.target.value)} placeholder="12345678" className={INPUT} />
                        </div>
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">Teléfono</label>
                            <input value={form.phone} onChange={(e) => field('phone', e.target.value)} placeholder="291 452-1234" className={INPUT} />
                        </div>
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">Email</label>
                            <input type="email" value={form.email} onChange={(e) => field('email', e.target.value)} className={INPUT} />
                        </div>
                        <div className="md:col-span-2">
                            <label className="block text-sm text-gray-600 mb-1">Dirección del comercio</label>
                            <input value={form.address} onChange={(e) => field('address', e.target.value)} className={INPUT} />
                        </div>
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">Barrio *</label>
                            <select value={form.barrioId} onChange={(e) => field('barrioId', e.target.value)} className={INPUT}>
                                <option value="">Seleccionar...</option>
                                {zones.map((z) => {
                                    // Barrios activos, más el actual del cliente aunque esté desactivado.
                                    const list = barrios.filter((b) => b.zoneId === z.id && (b.isActive || b.id === editing?.barrioId));
                                    if (list.length === 0) return null;
                                    return (
                                        <optgroup key={z.id} label={z.zoneName}>
                                            {list.map((b) => (
                                                <option key={b.id} value={b.id}>{b.name}</option>
                                            ))}
                                        </optgroup>
                                    );
                                })}
                            </select>
                            {barrios.length === 0 && (
                                <p className="text-xs text-orange-600 mt-1">Todavía no hay barrios cargados: un ADMIN los crea en Zonas.</p>
                            )}
                        </div>
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">Lista de precios *</label>
                            <select value={form.priceList} onChange={(e) => field('priceList', e.target.value)} className={INPUT}>
                                <option value="">Seleccionar...</option>
                                {(Object.keys(PRICE_LIST_LABELS) as PriceList[]).map((p) => (
                                    <option key={p} value={p}>{PRICE_LIST_LABELS[p]}</option>
                                ))}
                            </select>
                        </div>
                        {userIsAdmin && (
                            <div>
                                <label className="block text-sm text-gray-600 mb-1">Vendedor habitual</label>
                                <select value={form.sellerId} onChange={(e) => field('sellerId', e.target.value)} className={INPUT}>
                                    <option value="">Sin vendedor (oficina)</option>
                                    {sellers.map((s) => (
                                        <option key={s.id} value={s.id}>{s.name} {s.lastname}</option>
                                    ))}
                                </select>
                            </div>
                        )}
                        {userIsAdmin && (
                            <div>
                                <label className="block text-sm text-gray-600 mb-1">Límite de crédito ($)</label>
                                <input type="number" min={0} step="0.01" value={form.creditLimit} onChange={(e) => field('creditLimit', e.target.value)} placeholder="Sin límite" className={INPUT} />
                            </div>
                        )}
                        {userIsAdmin && !editing && (
                            <div>
                                <label className="block text-sm text-gray-600 mb-1">N° de cliente</label>
                                <input type="number" min={1} value={form.customerNumber} onChange={(e) => field('customerNumber', e.target.value)} placeholder="Automático (según el vendedor)" className={INPUT} />
                                <p className="text-xs text-gray-400 mt-1">Dejalo vacío para asignarlo solo. Cargalo a mano solo para pasar clientes que ya tienen número.</p>
                            </div>
                        )}
                        <div className="md:col-span-2">
                            <label className="block text-sm text-gray-600 mb-1">Notas</label>
                            <textarea value={form.notes} onChange={(e) => field('notes', e.target.value)} rows={2} className={INPUT} />
                        </div>
                        {editing?.duplicateAuthorizedBy && (
                            <p className="md:col-span-2 text-xs text-orange-600">
                                Alta con datos repetidos autorizada por {editing.duplicateAuthorizedBy.name} {editing.duplicateAuthorizedBy.lastname}
                                {editing.duplicateAuthorizedAt ? ` el ${new Date(editing.duplicateAuthorizedAt).toLocaleDateString('es-AR')}` : ''}.
                            </p>
                        )}
                        {editing?.previousCustomerNumber != null && (
                            <p className="md:col-span-2 text-xs text-gray-500">
                                Antes era el N° {editing.previousCustomerNumber}
                                {editing.renumberedAt ? ` (cambio de vendedor el ${new Date(editing.renumberedAt).toLocaleDateString('es-AR')})` : ''}.
                            </p>
                        )}
                        {error && <p className="md:col-span-2 text-red-500 text-sm">{error}</p>}
                        <div className="md:col-span-2 flex gap-3">
                            <button type="submit" disabled={saving} className="bg-[#4166e0] text-white px-4 py-2 rounded text-sm font-medium hover:bg-[#3155c9] disabled:opacity-50">
                                {saving ? 'Guardando...' : 'Guardar'}
                            </button>
                            <button type="button" onClick={() => setShowForm(false)} className="border border-gray-300 px-4 py-2 rounded text-sm text-gray-600 hover:bg-gray-50">
                                Cancelar
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* Filtros */}
            <div className="flex gap-3 mb-4 flex-wrap">
                <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar por N°, nombre, dirección, CUIT, DNI o teléfono..."
                    className="border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#4166e0] bg-white w-full sm:w-80"
                />
                <select value={filterPriceList} onChange={(e) => { setFilterPriceList(e.target.value as PriceList | ''); setPage(1); }} className="border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#4166e0] bg-white">
                    <option value="">Todas las listas</option>
                    {(Object.keys(PRICE_LIST_LABELS) as PriceList[]).map((p) => (
                        <option key={p} value={p}>{PRICE_LIST_LABELS[p]}</option>
                    ))}
                </select>
                {userIsAdmin && (
                    <select value={filterSeller} onChange={(e) => { setFilterSeller(e.target.value); setPage(1); }} className="border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#4166e0] bg-white">
                        <option value="">Todos los vendedores</option>
                        {sellers.map((s) => (
                            <option key={s.id} value={s.id}>{s.name} {s.lastname}</option>
                        ))}
                    </select>
                )}
                <select value={filterZone} onChange={(e) => { setFilterZone(e.target.value); setPage(1); }} className="border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#4166e0] bg-white">
                    <option value="">Todas las zonas</option>
                    {zones.map((z) => (
                        <option key={z.id} value={z.id}>{z.zoneName}</option>
                    ))}
                </select>
                <select value={filterActive} onChange={(e) => { setFilterActive(e.target.value); setPage(1); }} className="border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#4166e0] bg-white">
                    <option value="true">Activos</option>
                    <option value="false">Inactivos</option>
                    <option value="">Todos</option>
                </select>
                {hasFilters && (
                    <button onClick={clearFilters} className="text-sm text-gray-500 hover:text-gray-700 underline">
                        Limpiar filtros
                    </button>
                )}
            </div>

            {loading ? (
                <p className="text-gray-500">Cargando...</p>
            ) : (
                <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead className="bg-gray-50 border-b border-gray-200">
                                <tr>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">N°</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">Comercio</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium whitespace-nowrap">CUIT / DNI</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">Teléfono</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium whitespace-nowrap">Barrio / Zona</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">Lista</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">Vendedor</th>
                                    <th className="text-right px-4 py-3 text-gray-600 font-medium whitespace-nowrap">Límite crédito</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">Estado</th>
                                    {userIsAdmin && <th className="px-4 py-3" />}
                                </tr>
                            </thead>
                            <tbody>
                                {customers.map((c) => (
                                    <tr key={c.id} className="border-b border-gray-100 hover:bg-gray-50">
                                        <td className="px-4 py-3 font-semibold text-gray-700">{c.customerNumber}</td>
                                        <td className="px-4 py-3">
                                            <div className="font-medium">{c.businessName}</div>
                                            {c.contactName && <div className="text-xs text-gray-400">{c.contactName}</div>}
                                        </td>
                                        <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{c.cuit ?? (c.dni ? `DNI ${c.dni}` : '—')}</td>
                                        <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{c.phone ?? '—'}</td>
                                        <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                                            {c.barrio ? (
                                                <>
                                                    <div>{c.barrio.name}</div>
                                                    <div className="text-xs text-gray-400">{c.barrio.zone?.zoneName}</div>
                                                </>
                                            ) : (
                                                <span className="text-orange-600 text-xs">Sin barrio</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{PRICE_LIST_LABELS[c.priceList]}</td>
                                        <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{c.seller ? `${c.seller.name} ${c.seller.lastname}` : 'Oficina'}</td>
                                        <td className="px-4 py-3 text-gray-500 text-right whitespace-nowrap">{c.creditLimit === null ? 'Sin límite' : fmtMoney(c.creditLimit)}</td>
                                        <td className="px-4 py-3">
                                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${c.isActive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                                                {c.isActive ? 'Activo' : 'Inactivo'}
                                            </span>
                                        </td>
                                        {userIsAdmin && (
                                            <td className="px-4 py-3 text-right whitespace-nowrap">
                                                <button onClick={() => openEdit(c)} className="p-1 rounded hover:bg-gray-100" title="Editar">
                                                    <Pencil className="h-4 w-4 text-[#4166e0]" />
                                                </button>
                                                <button onClick={() => toggleActive(c)} className="p-1 rounded hover:bg-gray-100" title={c.isActive ? 'Desactivar' : 'Reactivar'}>
                                                    {c.isActive ? <PowerOff className="h-4 w-4 text-orange-500" /> : <Power className="h-4 w-4 text-green-600" />}
                                                </button>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {customers.length === 0 && <p className="text-center py-8 text-gray-400">No hay clientes.</p>}
                    <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 text-sm text-gray-500">
                        <span>{total} cliente{total === 1 ? '' : 's'}</span>
                        {totalPages > 1 && (
                            <div className="flex items-center gap-2">
                                <button onClick={() => setPage((p) => p - 1)} disabled={page === 1} className="px-2 py-1 rounded border border-gray-300 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed">‹</button>
                                <span>Página {page} de {totalPages}</span>
                                <button onClick={() => setPage((p) => p + 1)} disabled={page === totalPages} className="px-2 py-1 rounded border border-gray-300 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed">›</button>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
