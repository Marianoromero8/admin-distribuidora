'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Swal from 'sweetalert2';
import { useRequireAdmin } from '@/lib/auth';
import { getAllProductsAdmin } from '@/services/productService';
import type { ApiProduct } from '@/lib/schemas';
import {
    getStockMovements,
    registerAdjustment,
    registerShrinkage,
    STOCK_MOVEMENT_LABELS,
    type StockMovement,
    type StockMovementType,
} from '@/services/stockService';

const PAGE_SIZE = 20;
const INPUT =
    'w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#4166e0] bg-white';

const TYPE_BADGE: Record<StockMovementType, string> = {
    INITIAL: 'bg-gray-100 text-gray-700',
    MANUAL_ADJUSTMENT: 'bg-blue-100 text-blue-700',
    SHRINKAGE: 'bg-orange-100 text-orange-700',
    SUPPLIER_INTAKE: 'bg-green-100 text-green-700',
    SALE: 'bg-purple-100 text-purple-700',
    SALE_CANCEL: 'bg-yellow-100 text-yellow-800',
    RETURN: 'bg-teal-100 text-teal-700',
};

type FormMode = 'shrinkage' | 'adjustment' | null;

// El endpoint admin pagina con un máximo de 100 por página: se recorren todas.
async function loadAllProducts(): Promise<ApiProduct[]> {
    const first = await getAllProductsAdmin({ page: 1, limit: 100 });
    const rest = await Promise.all(
        Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, i) =>
            getAllProductsAdmin({ page: i + 2, limit: 100 })
        )
    );
    return [first, ...rest]
        .flatMap((p) => p.items)
        .sort((a, b) => a.productName.localeCompare(b.productName));
}

function formatDateTime(iso: string) {
    return new Date(iso).toLocaleString('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    });
}

export default function StockPage() {
    useRequireAdmin();
    const searchParams = useSearchParams();

    const [products, setProducts] = useState<ApiProduct[]>([]);
    const [movements, setMovements] = useState<StockMovement[]>([]);
    const [loading, setLoading] = useState(true);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [total, setTotal] = useState(0);

    const [filterProduct, setFilterProduct] = useState(searchParams.get('productId') ?? '');
    const [filterType, setFilterType] = useState<StockMovementType | ''>('');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');

    const [mode, setMode] = useState<FormMode>(null);
    const [formProduct, setFormProduct] = useState('');
    const [productSearch, setProductSearch] = useState('');
    const [quantity, setQuantity] = useState('');
    const [note, setNote] = useState('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    const reloadProducts = useCallback(() => {
        loadAllProducts()
            .then(setProducts)
            .catch((e) =>
                Swal.fire('Error', e instanceof Error ? e.message : 'No se pudieron cargar los productos', 'error')
            );
    }, []);

    useEffect(() => {
        reloadProducts();
    }, [reloadProducts]);

    const loadMovements = useCallback(async () => {
        setLoading(true);
        try {
            const result = await getStockMovements({
                page,
                limit: PAGE_SIZE,
                productId: filterProduct || undefined,
                type: filterType,
                dateFrom: dateFrom ? `${dateFrom}T00:00:00` : undefined,
                dateTo: dateTo ? `${dateTo}T23:59:59` : undefined,
            });
            setMovements(result.items);
            setTotalPages(Math.max(1, result.totalPages));
            setTotal(result.total);
        } catch (e) {
            Swal.fire('Error', e instanceof Error ? e.message : 'No se pudieron cargar los movimientos', 'error');
        } finally {
            setLoading(false);
        }
    }, [page, filterProduct, filterType, dateFrom, dateTo]);

    useEffect(() => {
        loadMovements();
    }, [loadMovements]);

    const selected = products.find((p) => p.id === formProduct);
    const filteredProducts = useMemo(() => {
        const q = productSearch.trim().toLowerCase();
        return q ? products.filter((p) => p.productName.toLowerCase().includes(q)) : products;
    }, [products, productSearch]);

    const qty = parseInt(quantity, 10);
    const preview =
        selected && Number.isInteger(qty)
            ? mode === 'shrinkage'
                ? (selected.stock ?? 0) - qty
                : qty
            : null;

    const openForm = (m: FormMode) => {
        setMode(m);
        setFormProduct(filterProduct);
        setProductSearch('');
        setQuantity('');
        setNote('');
        setError('');
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        if (!selected) return setError('Elegí un producto.');
        if (!Number.isInteger(qty) || qty < (mode === 'shrinkage' ? 1 : 0)) {
            return setError(
                mode === 'shrinkage'
                    ? 'La cantidad debe ser un número entero mayor a 0.'
                    : 'El stock contado debe ser un número entero mayor o igual a 0.'
            );
        }
        if (note.trim().length < 3) return setError('Escribí un motivo (mínimo 3 caracteres).');

        setSaving(true);
        try {
            const result =
                mode === 'shrinkage'
                    ? await registerShrinkage({ productId: selected.id, quantity: qty, note: note.trim() })
                    : await registerAdjustment({ productId: selected.id, newStock: qty, note: note.trim() });
            setMode(null);
            Swal.fire({
                icon: 'success',
                title: mode === 'shrinkage' ? 'Merma registrada' : 'Recuento registrado',
                text: `${selected.productName}: stock ${result.stockBefore} → ${result.stockAfter}`,
                confirmButtonColor: '#4166e0',
            });
            reloadProducts();
            if (page === 1) loadMovements();
            else setPage(1);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo registrar');
        } finally {
            setSaving(false);
        }
    };

    const clearFilters = () => {
        setFilterProduct('');
        setFilterType('');
        setDateFrom('');
        setDateTo('');
        setPage(1);
    };
    const hasFilters = filterProduct || filterType || dateFrom || dateTo;

    return (
        <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                <div>
                    <h1 className="text-2xl font-bold text-gray-800">Stock</h1>
                    <p className="text-sm text-gray-500">
                        Historial de cada cambio de stock, mermas y recuentos de inventario.
                    </p>
                </div>
                <div className="flex gap-2 flex-wrap">
                    <button
                        onClick={() => openForm('shrinkage')}
                        className="bg-orange-500 text-white px-4 py-2 rounded text-sm font-medium hover:bg-orange-600"
                    >
                        Registrar merma / rotura
                    </button>
                    <button
                        onClick={() => openForm('adjustment')}
                        className="bg-[#4166e0] text-white px-4 py-2 rounded text-sm font-medium hover:bg-[#3155c9]"
                    >
                        Recuento de inventario
                    </button>
                </div>
            </div>

            {mode && (
                <div className="bg-white rounded-lg border border-gray-200 p-6 mb-6">
                    <h2 className="font-semibold text-gray-700 mb-1">
                        {mode === 'shrinkage' ? 'Registrar merma / rotura' : 'Recuento de inventario'}
                    </h2>
                    <p className="text-xs text-gray-500 mb-4">
                        {mode === 'shrinkage'
                            ? 'Descuenta mercadería rota o dañada del stock. No cuenta como venta ni como deuda de cliente.'
                            : 'Cargá la cantidad que contaste físicamente: el stock queda en ese valor y la diferencia se registra.'}
                    </p>
                    <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="md:col-span-2">
                            <label className="block text-sm text-gray-600 mb-1">Producto</label>
                            <input
                                value={productSearch}
                                onChange={(e) => setProductSearch(e.target.value)}
                                placeholder="Buscar producto por nombre..."
                                className={`${INPUT} mb-2`}
                            />
                            <select
                                value={formProduct}
                                onChange={(e) => setFormProduct(e.target.value)}
                                className={INPUT}
                                size={Math.min(6, Math.max(2, filteredProducts.length + 1))}
                            >
                                <option value="">Seleccionar...</option>
                                {filteredProducts.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.productName} — stock {p.stock ?? 0}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">
                                {mode === 'shrinkage' ? 'Cantidad a descontar' : 'Stock contado'}
                            </label>
                            <input
                                type="number"
                                min={mode === 'shrinkage' ? 1 : 0}
                                step={1}
                                value={quantity}
                                onChange={(e) => setQuantity(e.target.value)}
                                className={INPUT}
                            />
                            {selected && preview !== null && (
                                <p className={`text-xs mt-1 ${preview < 0 ? 'text-red-500' : 'text-gray-500'}`}>
                                    Stock actual {selected.stock ?? 0} → quedaría en {preview}
                                    {preview < 0 && ' (no alcanza)'}
                                </p>
                            )}
                        </div>
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">Motivo</label>
                            <input
                                value={note}
                                onChange={(e) => setNote(e.target.value)}
                                maxLength={500}
                                placeholder={mode === 'shrinkage' ? 'Ej: caja rota en depósito' : 'Ej: recuento mensual'}
                                className={INPUT}
                            />
                        </div>
                        {error && <p className="md:col-span-2 text-red-500 text-sm">{error}</p>}
                        <div className="md:col-span-2 flex gap-3">
                            <button
                                type="submit"
                                disabled={saving}
                                className="bg-[#4166e0] text-white px-4 py-2 rounded text-sm font-medium hover:bg-[#3155c9] disabled:opacity-50"
                            >
                                {saving ? 'Guardando...' : 'Confirmar'}
                            </button>
                            <button
                                type="button"
                                onClick={() => setMode(null)}
                                className="border border-gray-300 px-4 py-2 rounded text-sm text-gray-600 hover:bg-gray-50"
                            >
                                Cancelar
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* Filtros */}
            <div className="flex gap-3 mb-4 flex-wrap items-end">
                <select
                    value={filterProduct}
                    onChange={(e) => { setFilterProduct(e.target.value); setPage(1); }}
                    className="border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#4166e0] bg-white max-w-xs"
                >
                    <option value="">Todos los productos</option>
                    {products.map((p) => (
                        <option key={p.id} value={p.id}>{p.productName}</option>
                    ))}
                </select>
                <select
                    value={filterType}
                    onChange={(e) => { setFilterType(e.target.value as StockMovementType | ''); setPage(1); }}
                    className="border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#4166e0] bg-white"
                >
                    <option value="">Todos los tipos</option>
                    {(Object.keys(STOCK_MOVEMENT_LABELS) as StockMovementType[]).map((t) => (
                        <option key={t} value={t}>{STOCK_MOVEMENT_LABELS[t]}</option>
                    ))}
                </select>
                <label className="text-xs text-gray-500 flex flex-col">
                    Desde
                    <input
                        type="date"
                        value={dateFrom}
                        onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
                        className="border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#4166e0] bg-white"
                    />
                </label>
                <label className="text-xs text-gray-500 flex flex-col">
                    Hasta
                    <input
                        type="date"
                        value={dateTo}
                        onChange={(e) => { setDateTo(e.target.value); setPage(1); }}
                        className="border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#4166e0] bg-white"
                    />
                </label>
                {hasFilters && (
                    <button onClick={clearFilters} className="text-sm text-gray-500 hover:text-gray-700 underline pb-2">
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
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium whitespace-nowrap">Fecha</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">Producto</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">Tipo</th>
                                    <th className="text-right px-4 py-3 text-gray-600 font-medium">Cantidad</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium whitespace-nowrap">Stock</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">Motivo</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">Usuario</th>
                                </tr>
                            </thead>
                            <tbody>
                                {movements.map((m) => (
                                    <tr key={m.id} className="border-b border-gray-100 hover:bg-gray-50">
                                        <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{formatDateTime(m.createdAt)}</td>
                                        <td className="px-4 py-3 font-medium">{m.product?.productName ?? '(producto borrado)'}</td>
                                        <td className="px-4 py-3">
                                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${TYPE_BADGE[m.type]}`}>
                                                {STOCK_MOVEMENT_LABELS[m.type] ?? m.type}
                                            </span>
                                        </td>
                                        <td className={`px-4 py-3 text-right font-semibold ${m.quantity < 0 ? 'text-red-500' : 'text-green-600'}`}>
                                            {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                                        </td>
                                        <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                                            {m.stockBefore} → <span className="text-gray-800 font-medium">{m.stockAfter}</span>
                                        </td>
                                        <td className="px-4 py-3 text-gray-500">{m.note ?? '—'}</td>
                                        <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                                            {m.user ? `${m.user.name} ${m.user.lastname}` : 'Sistema'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {movements.length === 0 && (
                        <p className="text-center py-8 text-gray-400">No hay movimientos de stock.</p>
                    )}
                    <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 text-sm text-gray-500">
                        <span>{total} movimiento{total === 1 ? '' : 's'}</span>
                        {totalPages > 1 && (
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => setPage((p) => p - 1)}
                                    disabled={page === 1}
                                    className="px-2 py-1 rounded border border-gray-300 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                    ‹
                                </button>
                                <span>Página {page} de {totalPages}</span>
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
    );
}
