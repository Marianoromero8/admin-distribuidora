'use client';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Swal from 'sweetalert2';
import { getUser, isAdmin as isAdminFn } from '@/lib/auth';
import type { ApiProduct, ApiUser } from '@/lib/schemas';
import { getAllProductsAdminAll } from '@/services/productService';
import { getAllUsers } from '@/services/userService';
import {
    cancelSalesOrder,
    fmtDeliveryDate,
    fmtKg,
    fmtMoney,
    getSalesOrder,
    getSalesOrders,
    getSalesOrdersMeta,
    getSalesOrdersSummary,
    SALES_ORDER_STATUS_LABELS,
    type SalesOrder,
    type SalesOrderStatus,
    type SellerSummary,
} from '@/services/salesOrderService';
import OrderForm from './OrderForm';
import WeighPanel from './WeighPanel';

const PAGE_SIZE = 20;
const FILTER =
    'border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#4166e0] bg-white';

const STATUS_BADGE: Record<SalesOrderStatus, string> = {
    PENDING: 'bg-yellow-100 text-yellow-800',
    PRINTED: 'bg-blue-100 text-blue-700',
    CANCELLED: 'bg-gray-200 text-gray-600',
};

const personName = (p?: { name: string; lastname: string } | null) => (p ? `${p.name} ${p.lastname}` : '—');

function fmtDateTime(iso: string) {
    return new Date(iso).toLocaleString('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    });
}

type FormState = { mode: 'create' } | { mode: 'edit'; order: SalesOrder } | null;

export default function PedidosPage() {
    const router = useRouter();
    const searchParams = useSearchParams();

    const [userIsAdmin, setUserIsAdmin] = useState(false);
    const [currentUserId, setCurrentUserId] = useState('');
    const [meta, setMeta] = useState<{ today: string; defaultDeliveryDate: string } | null>(null);
    const [products, setProducts] = useState<ApiProduct[]>([]);
    const [sellers, setSellers] = useState<ApiUser[]>([]);

    const [deliveryDate, setDeliveryDate] = useState('');
    const [status, setStatus] = useState<SalesOrderStatus | ''>('');
    const [searchInput, setSearchInput] = useState('');
    const [search, setSearch] = useState('');
    const [sellerTab, setSellerTab] = useState('');
    const [page, setPage] = useState(1);

    const [orders, setOrders] = useState<SalesOrder[]>([]);
    const [total, setTotal] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [summary, setSummary] = useState<SellerSummary[]>([]);
    const [loading, setLoading] = useState(true);
    const [expanded, setExpanded] = useState<string | null>(null);
    const [details, setDetails] = useState<Record<string, SalesOrder>>({});
    const [form, setForm] = useState<FormState>(null);
    // Pesables (ADMIN): panel para imprimir la hoja y cargar los pesos del día/vendedor elegidos.
    const [weighOpen, setWeighOpen] = useState(false);
    const [sheetSlot, setSheetSlot] = useState<HTMLDivElement | null>(null);

    // Datos base: fecha por defecto (del servidor, hora argentina), productos y vendedores.
    useEffect(() => {
        const admin = isAdminFn();
        setUserIsAdmin(admin);
        setCurrentUserId(getUser()?.id ?? '');
        getSalesOrdersMeta()
            .then((m) => {
                setMeta(m);
                setDeliveryDate(m.defaultDeliveryDate);
            })
            .catch((e) => Swal.fire('Error', e instanceof Error ? e.message : 'No se pudo cargar', 'error'));
        if (admin) {
            getAllUsers()
                .then((users) => setSellers(users.filter((u) => u.isActive && (u.role === 'SELLER' || u.role === 'ADMIN'))))
                .catch(() => setSellers([]));
        }
    }, []);

    const reloadProducts = useCallback(() => {
        getAllProductsAdminAll()
            .then(setProducts)
            .catch((e) => Swal.fire('Error', e instanceof Error ? e.message : 'No se pudieron cargar los productos', 'error'));
    }, []);
    useEffect(() => {
        reloadProducts();
    }, [reloadProducts]);

    // "Nuevo pedido" desde Inicio: /pedidos?nuevo=1 abre el formulario directo.
    useEffect(() => {
        if (searchParams.get('nuevo') === '1') {
            setForm({ mode: 'create' });
            router.replace('/pedidos');
        }
    }, [searchParams, router]);

    useEffect(() => {
        const t = setTimeout(() => {
            setSearch(searchInput.trim());
            setPage(1);
        }, 400);
        return () => clearTimeout(t);
    }, [searchInput]);

    const load = useCallback(async () => {
        if (!meta) return;
        setLoading(true);
        const filters = { deliveryDate: deliveryDate || undefined, status, search: search || undefined };
        try {
            const [list, sum] = await Promise.all([
                getSalesOrders({ ...filters, sellerId: sellerTab || undefined, page, limit: PAGE_SIZE }),
                getSalesOrdersSummary(filters),
            ]);
            setOrders(list.items);
            setTotal(list.total);
            setTotalPages(Math.max(1, list.totalPages));
            setSummary(sum.sort((a, b) => personName(a.seller).localeCompare(personName(b.seller))));
        } catch (e) {
            Swal.fire('Error', e instanceof Error ? e.message : 'No se pudieron cargar los pedidos', 'error');
        } finally {
            setLoading(false);
        }
    }, [meta, deliveryDate, status, search, sellerTab, page]);

    useEffect(() => {
        load();
    }, [load]);

    const refreshAfterChange = (order?: SalesOrder) => {
        setDetails((prev) => {
            const next = { ...prev };
            if (order) delete next[order.id];
            return next;
        });
        reloadProducts(); // el stock cambió
        load();
    };

    const toggleExpand = async (order: SalesOrder) => {
        if (expanded === order.id) return setExpanded(null);
        setExpanded(order.id);
        if (!details[order.id]) {
            try {
                const full = await getSalesOrder(order.id);
                setDetails((prev) => ({ ...prev, [order.id]: full }));
            } catch (e) {
                Swal.fire('Error', e instanceof Error ? e.message : 'No se pudo cargar el pedido', 'error');
            }
        }
    };

    const openEdit = async (order: SalesOrder) => {
        try {
            const full = await getSalesOrder(order.id);
            setForm({ mode: 'edit', order: full });
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch (e) {
            Swal.fire('Error', e instanceof Error ? e.message : 'No se pudo cargar el pedido', 'error');
        }
    };

    const handleCancel = async (order: SalesOrder) => {
        const res = await Swal.fire({
            title: `¿Cancelar el pedido #${order.orderNumber}?`,
            text: `${order.customer?.businessName ?? ''} · ${fmtMoney(order.total)}. Los productos vuelven al stock.`,
            input: 'text',
            inputPlaceholder: 'Motivo (opcional)',
            showCancelButton: true,
            confirmButtonText: 'Cancelar pedido',
            cancelButtonText: 'Volver',
            confirmButtonColor: '#dc2626',
        });
        if (!res.isConfirmed) return;
        try {
            const updated = await cancelSalesOrder(order.id, (res.value as string)?.trim() || undefined);
            Swal.fire({ icon: 'success', title: `Pedido #${updated.orderNumber} cancelado`, confirmButtonColor: '#4166e0' });
            refreshAfterChange(order);
        } catch (e) {
            Swal.fire('Error', e instanceof Error ? e.message : 'No se pudo cancelar', 'error');
        }
    };

    const allCount = summary.reduce((s, x) => s + x.count, 0);
    const allTotal = summary.reduce((s, x) => s + x.total, 0);

    const tabSeller = summary.find((s) => s.sellerId === sellerTab)?.seller;

    return (
        <>
        <div className="print:hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                <div>
                    <h1 className="text-2xl font-bold text-gray-800">Pedidos</h1>
                    <p className="text-sm text-gray-500">
                        {userIsAdmin
                            ? 'Pedidos de venta de todos los vendedores, por día de reparto.'
                            : 'Tus pedidos. Los podés editar o cancelar mientras no se hayan impreso.'}
                    </p>
                </div>
                <div className="flex gap-2 flex-wrap">
                    {userIsAdmin && (
                        <button
                            onClick={() => setWeighOpen((v) => !v)}
                            className={`px-4 py-2 rounded text-sm font-medium border ${
                                weighOpen ? 'bg-amber-100 border-amber-300 text-amber-900' : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
                            }`}
                            data-testid="open-weigh"
                        >
                            Pesables
                        </button>
                    )}
                    <button
                        onClick={() => setForm({ mode: 'create' })}
                        disabled={!meta}
                        className="bg-[#4166e0] text-white px-4 py-2 rounded text-sm font-medium hover:bg-[#3155c9] disabled:opacity-50"
                    >
                        + Nuevo pedido
                    </button>
                </div>
            </div>

            {form && meta && (
                <OrderForm
                    key={form.mode === 'edit' ? form.order.id : 'new'}
                    order={form.mode === 'edit' ? form.order : null}
                    products={products}
                    sellers={sellers}
                    isAdmin={userIsAdmin}
                    currentUserId={currentUserId}
                    today={meta.today}
                    defaultDeliveryDate={meta.defaultDeliveryDate}
                    onClose={() => setForm(null)}
                    onDone={(saved) => {
                        setForm(null);
                        refreshAfterChange(saved);
                    }}
                />
            )}

            {/* Filtros */}
            <div className="flex gap-3 mb-4 flex-wrap items-end">
                <label className="text-xs text-gray-500 flex flex-col">
                    Día de reparto
                    <input
                        type="date"
                        value={deliveryDate}
                        onChange={(e) => {
                            setDeliveryDate(e.target.value);
                            setPage(1);
                        }}
                        className={FILTER}
                        data-testid="filter-date"
                    />
                </label>
                {deliveryDate && (
                    <span className="text-sm font-semibold text-gray-700 pb-2" data-testid="filter-weekday">
                        {fmtDeliveryDate(deliveryDate)}
                    </span>
                )}
                {meta && deliveryDate !== meta.defaultDeliveryDate && (
                    <button
                        onClick={() => {
                            setDeliveryDate(meta.defaultDeliveryDate);
                            setPage(1);
                        }}
                        className="text-sm text-[#4166e0] hover:underline pb-2"
                    >
                        Próximo reparto
                    </button>
                )}
                {deliveryDate && (
                    <button
                        onClick={() => {
                            setDeliveryDate('');
                            setPage(1);
                        }}
                        className="text-sm text-gray-500 hover:text-gray-700 underline pb-2"
                    >
                        Todos los días
                    </button>
                )}
                <select
                    value={status}
                    onChange={(e) => {
                        setStatus(e.target.value as SalesOrderStatus | '');
                        setPage(1);
                    }}
                    className={FILTER}
                >
                    <option value="">Todos los estados</option>
                    {(Object.keys(SALES_ORDER_STATUS_LABELS) as SalesOrderStatus[]).map((s) => (
                        <option key={s} value={s}>
                            {SALES_ORDER_STATUS_LABELS[s]}
                        </option>
                    ))}
                </select>
                <input
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="N° de pedido, N° o nombre de cliente"
                    className={`${FILTER} w-72 max-w-full`}
                    data-testid="filter-search"
                />
            </div>

            {/* Pestañas por vendedor (ADMIN) / resumen propio (vendedor) */}
            {userIsAdmin ? (
                <div className="flex gap-2 mb-4 flex-wrap" data-testid="seller-tabs">
                    {[{ sellerId: '', label: 'Todos', count: allCount, total: allTotal }, ...summary.map((s) => ({
                        sellerId: s.sellerId,
                        label: personName(s.seller),
                        count: s.count,
                        total: s.total,
                    }))].map((t) => (
                        <button
                            key={t.sellerId || 'all'}
                            onClick={() => {
                                setSellerTab(t.sellerId);
                                setPage(1);
                            }}
                            className={`px-3 py-2 rounded border text-sm text-left ${
                                sellerTab === t.sellerId
                                    ? 'bg-[#4166e0] text-white border-[#4166e0]'
                                    : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                            }`}
                        >
                            <span className="font-medium">{t.label}</span> ({t.count})
                            <span className={`block text-xs ${sellerTab === t.sellerId ? 'text-blue-100' : 'text-gray-400'}`}>
                                {fmtMoney(t.total)}
                            </span>
                        </button>
                    ))}
                    {sellerTab && !summary.some((s) => s.sellerId === sellerTab) && (
                        <span className="text-sm text-gray-400 self-center">Este vendedor no tiene pedidos con estos filtros.</span>
                    )}
                </div>
            ) : (
                <p className="text-sm text-gray-600 mb-4">
                    {allCount} pedido{allCount === 1 ? '' : 's'} · <span className="font-semibold">{fmtMoney(allTotal)}</span>
                </p>
            )}

            {userIsAdmin && weighOpen && (
                <WeighPanel
                    deliveryDate={deliveryDate}
                    sellerId={sellerTab}
                    sellerName={sellerTab && tabSeller ? personName(tabSeller) : undefined}
                    onSaved={load}
                    onClose={() => setWeighOpen(false)}
                    sheetSlot={sheetSlot}
                />
            )}

            {loading && orders.length === 0 ? (
                <p className="text-gray-500">Cargando...</p>
            ) : (
                <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm" data-testid="orders-table">
                            <thead className="bg-gray-50 border-b border-gray-200">
                                <tr>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">N°</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">Cliente</th>
                                    {userIsAdmin && <th className="text-left px-4 py-3 text-gray-600 font-medium">Vendedor</th>}
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium whitespace-nowrap">Reparto</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">Zona</th>
                                    <th className="text-right px-4 py-3 text-gray-600 font-medium">Total</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">Estado</th>
                                    <th className="text-right px-4 py-3 text-gray-600 font-medium">Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                {orders.map((o) => {
                                    const detail = details[o.id];
                                    const isOpen = expanded === o.id;
                                    return (
                                        <Fragment key={o.id}>
                                            <tr
                                                onClick={() => toggleExpand(o)}
                                                className={`border-b border-gray-100 cursor-pointer hover:bg-gray-50 ${isOpen ? 'bg-blue-50/40' : ''}`}
                                            >
                                                <td className="px-4 py-3 font-semibold whitespace-nowrap">
                                                    <span className="text-gray-400 mr-1">{isOpen ? '▾' : '▸'}</span>#{o.orderNumber}
                                                </td>
                                                <td className="px-4 py-3">
                                                    <span className="text-gray-500">N° {o.customer?.customerNumber}</span> ·{' '}
                                                    <span className="font-medium">{o.customer?.businessName}</span>
                                                </td>
                                                {userIsAdmin && <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{personName(o.seller)}</td>}
                                                <td className="px-4 py-3 whitespace-nowrap">{fmtDeliveryDate(o.deliveryDate)}</td>
                                                <td className="px-4 py-3 text-gray-500">
                                                    {o.customer?.barrio ? `${o.customer.barrio.zone?.zoneName ?? '—'} · ${o.customer.barrio.name}` : '—'}
                                                </td>
                                                <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">
                                                    {fmtMoney(o.total)}
                                                    {o.weightPending && o.status !== 'CANCELLED' && (
                                                        <span className="block text-[11px] font-normal text-amber-700" title="Hay pesables sin pesar">
                                                            + pesables (falta pesar)
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3">
                                                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_BADGE[o.status]}`}>
                                                        {SALES_ORDER_STATUS_LABELS[o.status]}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                                                    {o.status === 'PENDING' && (
                                                        <>
                                                            <button onClick={() => openEdit(o)} className="text-[#4166e0] hover:underline text-xs mr-3">
                                                                Editar
                                                            </button>
                                                            <button onClick={() => handleCancel(o)} className="text-red-500 hover:underline text-xs">
                                                                Cancelar
                                                            </button>
                                                        </>
                                                    )}
                                                </td>
                                            </tr>
                                            {isOpen && (
                                                <tr className="border-b border-gray-200 bg-gray-50/60">
                                                    <td colSpan={userIsAdmin ? 8 : 7} className="px-4 py-4">
                                                        {!detail ? (
                                                            <p className="text-gray-400 text-sm">Cargando...</p>
                                                        ) : (
                                                            <OrderDetail order={detail} />
                                                        )}
                                                    </td>
                                                </tr>
                                            )}
                                        </Fragment>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                    {orders.length === 0 && !loading && (
                        <p className="text-center py-8 text-gray-400">
                            No hay pedidos{deliveryDate ? ` para el ${fmtDeliveryDate(deliveryDate)}` : ''}.
                        </p>
                    )}
                    <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 text-sm text-gray-500">
                        <span>
                            {total} pedido{total === 1 ? '' : 's'}
                        </span>
                        {totalPages > 1 && (
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => setPage((p) => p - 1)}
                                    disabled={page === 1}
                                    className="px-2 py-1 rounded border border-gray-300 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                    ‹
                                </button>
                                <span>
                                    Página {page} de {totalPages}
                                </span>
                                <button
                                    onClick={() => setPage((p) => p + 1)}
                                    disabled={page === totalPages}
                                    className="px-2 py-1 rounded border border-gray-300 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                    ›
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
        {/* Hoja de pesables: lo único que sale al imprimir desde esta pantalla. */}
        <div ref={setSheetSlot} />
        </>
    );
}

function OrderDetail({ order }: { order: SalesOrder }) {
    return (
        <div className="space-y-3" data-testid="order-detail">
            <table className="w-full text-sm bg-white border border-gray-200 rounded">
                <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                        <th className="text-left px-3 py-2 text-gray-600 font-medium">Código</th>
                        <th className="text-left px-3 py-2 text-gray-600 font-medium">Producto</th>
                        <th className="text-right px-3 py-2 text-gray-600 font-medium">Cant.</th>
                        <th className="text-right px-3 py-2 text-gray-600 font-medium">Peso</th>
                        <th className="text-right px-3 py-2 text-gray-600 font-medium whitespace-nowrap">Precio</th>
                        <th className="text-right px-3 py-2 text-gray-600 font-medium whitespace-nowrap">Desc.</th>
                        <th className="text-right px-3 py-2 text-gray-600 font-medium">Subtotal</th>
                    </tr>
                </thead>
                <tbody>
                    {(order.items ?? []).map((i) => (
                        <tr key={i.id} className="border-b border-gray-100 last:border-0">
                            <td className="px-3 py-2 font-mono text-gray-500">{i.productCode ?? '—'}</td>
                            <td className="px-3 py-2">{i.productName}</td>
                            <td className="px-3 py-2 text-right">{i.quantity}</td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                                {!i.isWeighable ? (
                                    '—'
                                ) : i.weightKg !== null ? (
                                    fmtKg(i.weightKg)
                                ) : (
                                    <span className="text-amber-700">a pesar</span>
                                )}
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                                {fmtMoney(i.unitPrice)}
                                {i.isWeighable && <span className="text-gray-400">/kg</span>}
                            </td>
                            <td className="px-3 py-2 text-right">{Number(i.discountPercent) > 0 ? `${Number(i.discountPercent)} %` : '—'}</td>
                            <td className="px-3 py-2 text-right font-medium whitespace-nowrap">
                                {i.isWeighable && i.weightKg === null ? <span className="text-amber-700 font-normal">a pesar</span> : fmtMoney(i.lineTotal)}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <div className="flex flex-col md:flex-row md:justify-between gap-3 text-sm">
                <div className="text-gray-500 space-y-0.5">
                    {order.customer?.address && <p>Dirección: {order.customer.address}</p>}
                    {order.notes && <p>Notas: {order.notes}</p>}
                    <p>
                        Cargado por {personName(order.createdBy)} el {fmtDateTime(order.createdAt)}
                        {order.updatedBy ? ` · última edición: ${personName(order.updatedBy)}, ${fmtDateTime(order.updatedAt)}` : ''}
                    </p>
                    {order.status === 'CANCELLED' && (
                        <p className="text-red-500">
                            Cancelado por {personName(order.cancelledBy)}
                            {order.cancelledAt ? ` el ${fmtDateTime(order.cancelledAt)}` : ''}
                            {order.cancelReason ? ` — ${order.cancelReason}` : ''}
                        </p>
                    )}
                </div>
                <div className="min-w-[200px]">
                    <div className="flex justify-between text-gray-500">
                        <span>Subtotal</span>
                        <span>{fmtMoney(order.subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-gray-500">
                        <span>Descuentos</span>
                        <span>−{fmtMoney(order.discountTotal)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-gray-800">
                        <span>{order.weightPending && order.status !== 'CANCELLED' ? 'Total (falta sumar pesables)' : 'Total'}</span>
                        <span>{fmtMoney(order.total)}</span>
                    </div>
                </div>
            </div>
        </div>
    );
}
