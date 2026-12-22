'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Swal from 'sweetalert2';
import { fmtDeliveryDate, fmtKg, fmtMoney, getWeighables, lineCents, setWeights, type WeighableLine } from '@/services/salesOrderService';

/** "2,5" o "2.5" → 2.5; vacío → null; inválido → NaN. */
function parseKg(value: string): number | null {
    const v = value.trim().replace(',', '.');
    if (v === '') return null;
    return /^\d+(\.\d{1,3})?$/.test(v) ? Number(v) : NaN;
}

const kgInput = (kg: string | number | null) => (kg === null ? '' : String(Number(kg)).replace('.', ','));

interface Props {
    /** Día de reparto elegido en Pedidos ('' = todos los días: hay que elegir uno). */
    deliveryDate: string;
    /** Pestaña de vendedor elegida en Pedidos ('' = todos). */
    sellerId: string;
    sellerName?: string;
    /** Después de guardar pesos (para refrescar la lista de pedidos). */
    onSaved: () => void;
    onClose: () => void;
    /** Lugar fuera del resto de la página donde va la hoja impresa (lo único que sale al imprimir). */
    sheetSlot: HTMLElement | null;
}

/**
 * Pesables dentro de Pedidos (ADMIN): hoja para imprimir (con el espacio en
 * blanco para el peso) y carga de los pesos reales, que se suman al pedido.
 */
export default function WeighPanel({ deliveryDate, sellerId, sellerName, onSaved, onClose, sheetSlot }: Props) {
    const [lines, setLines] = useState<WeighableLine[]>([]);
    const [inputs, setInputs] = useState<Record<string, string>>({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => {
        if (!deliveryDate) {
            setLines([]);
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const all = await getWeighables(deliveryDate);
            const data = sellerId ? all.filter((l) => l.seller?.id === sellerId) : all;
            setLines(data);
            setInputs(Object.fromEntries(data.map((l) => [l.itemId, kgInput(l.weightKg)])));
        } catch (e) {
            Swal.fire('Error', e instanceof Error ? e.message : 'No se pudieron cargar los pesables', 'error');
        } finally {
            setLoading(false);
        }
    }, [deliveryDate, sellerId]);

    useEffect(() => {
        load();
    }, [load]);

    // Renglones cuyo peso escrito difiere del guardado (los que se van a mandar).
    const changes = useMemo(
        () =>
            lines
                .filter((l) => l.orderStatus === 'PENDING')
                .map((l) => ({ line: l, value: parseKg(inputs[l.itemId] ?? '') }))
                .filter(({ line, value }) => {
                    const saved = line.weightKg === null ? null : Number(line.weightKg);
                    if (value === null || saved === null) return value !== saved;
                    return Number.isNaN(value) || Math.abs(value - saved) > 1e-9;
                }),
        [lines, inputs],
    );
    const invalid = changes.filter((c) => c.value !== null && (Number.isNaN(c.value) || c.value <= 0 || c.value > 1000));
    const pendingCount = lines.filter((l) => l.weightKg === null).length;

    const handleSave = async () => {
        if (invalid.length > 0) {
            Swal.fire('Revisá los pesos', 'Escribí el peso en kg, con hasta 3 decimales (ej: 2,450).', 'warning');
            return;
        }
        if (changes.length === 0) return;
        setSaving(true);
        try {
            const result = await setWeights(changes.map((c) => ({ itemId: c.line.itemId, weightKg: c.value })));
            Swal.fire({
                icon: 'success',
                title: `${changes.length} peso${changes.length === 1 ? '' : 's'} guardado${changes.length === 1 ? '' : 's'}`,
                text: `Pedidos recalculados: ${result.updatedOrders.map((n) => `#${n}`).join(', ')}`,
                confirmButtonColor: '#4166e0',
            });
            await load();
            onSaved();
        } catch (e) {
            Swal.fire('Error', e instanceof Error ? e.message : 'No se pudieron guardar los pesos', 'error');
        } finally {
            setSaving(false);
        }
    };

    /** Importe que quedaría con el peso escrito; null si todavía no hay un peso válido. */
    const preview = (l: WeighableLine) => {
        const value = parseKg(inputs[l.itemId] ?? '');
        if (value === null || Number.isNaN(value) || value <= 0) return null;
        return lineCents(Number(l.unitPrice), l.quantity, Number(l.discountPercent), Math.round(value * 1000));
    };

    const scope = `${deliveryDate ? fmtDeliveryDate(deliveryDate) : ''}${sellerName ? ` · ${sellerName}` : ''}`;

    return (
        <>
            {/* ---------- pantalla ---------- */}
            <div className="bg-white rounded-lg border border-gray-200 p-4 sm:p-6 mb-6 print:hidden" data-testid="weigh-panel">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
                    <div>
                        <h2 className="font-semibold text-gray-700">Pesables {scope && <span className="text-gray-500 font-normal">— {scope}</span>}</h2>
                        <p className="text-xs text-gray-500">
                            Imprimí la hoja, pesá y cargá el peso total de cada renglón (si son varias piezas, se pesan todas juntas): el importe se suma al pedido. Usa el día de reparto y
                            el vendedor elegidos abajo.
                        </p>
                        {lines.length > 0 && (
                            <p className={`text-sm mt-1 ${pendingCount ? 'text-amber-700' : 'text-green-700'}`} data-testid="weigh-status">
                                {pendingCount ? `Faltan pesar ${pendingCount} de ${lines.length}` : `Todo pesado (${lines.length})`}
                            </p>
                        )}
                    </div>
                    <div className="flex gap-2 flex-wrap items-center">
                        <button
                            onClick={() => window.print()}
                            disabled={lines.length === 0}
                            className="border border-gray-300 bg-white px-4 py-2 rounded text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                            data-testid="print-weigh-sheet"
                        >
                            Imprimir hoja de pesables
                        </button>
                        <button
                            onClick={handleSave}
                            disabled={saving || changes.length === 0}
                            className="bg-[#4166e0] text-white px-4 py-2 rounded text-sm font-medium hover:bg-[#3155c9] disabled:opacity-50"
                            data-testid="save-weights"
                        >
                            {saving ? 'Guardando...' : `Guardar pesos${changes.length ? ` (${changes.length})` : ''}`}
                        </button>
                        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none ml-1" aria-label="Cerrar pesables">
                            ×
                        </button>
                    </div>
                </div>

                {!deliveryDate ? (
                    <p className="text-center py-6 text-gray-400 text-sm">Elegí un día de reparto para ver sus pesables.</p>
                ) : loading ? (
                    <p className="text-gray-500 text-sm">Cargando...</p>
                ) : lines.length === 0 ? (
                    <p className="text-center py-6 text-gray-400 text-sm">No hay pesables para {scope}.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm" data-testid="weigh-table">
                            <thead className="bg-gray-50 border-b border-gray-200">
                                <tr>
                                    <th className="text-left px-3 py-2 text-gray-600 font-medium whitespace-nowrap">N° cliente</th>
                                    <th className="text-left px-3 py-2 text-gray-600 font-medium">Cliente</th>
                                    <th className="text-left px-3 py-2 text-gray-600 font-medium">Pedido</th>
                                    <th className="text-left px-3 py-2 text-gray-600 font-medium">Código</th>
                                    <th className="text-left px-3 py-2 text-gray-600 font-medium">Producto</th>
                                    <th className="text-right px-3 py-2 text-gray-600 font-medium">Piezas</th>
                                    <th className="text-right px-3 py-2 text-gray-600 font-medium whitespace-nowrap">Precio /kg</th>
                                    <th className="text-left px-3 py-2 text-gray-600 font-medium whitespace-nowrap">Peso total (kg)</th>
                                    <th className="text-right px-3 py-2 text-gray-600 font-medium">Importe</th>
                                </tr>
                            </thead>
                            <tbody>
                                {lines.map((l) => {
                                    const editable = l.orderStatus === 'PENDING';
                                    const value = parseKg(inputs[l.itemId] ?? '');
                                    const bad = value !== null && (Number.isNaN(value) || value <= 0 || value > 1000);
                                    const p = preview(l);
                                    return (
                                        <tr key={l.itemId} className="border-b border-gray-100">
                                            <td className="px-3 py-2 font-semibold">{l.customer.customerNumber}</td>
                                            <td className="px-3 py-2">
                                                {l.customer.businessName}
                                                {l.customer.contactName && <span className="block text-xs text-gray-500">{l.customer.contactName}</span>}
                                            </td>
                                            <td className="px-3 py-2 text-gray-500">#{l.orderNumber}</td>
                                            <td className="px-3 py-2 font-mono text-gray-500">{l.productCode ?? '—'}</td>
                                            <td className="px-3 py-2 font-medium">{l.productName}</td>
                                            <td className="px-3 py-2 text-right">{l.quantity}</td>
                                            <td className="px-3 py-2 text-right text-gray-500 whitespace-nowrap">
                                                {fmtMoney(l.unitPrice)}
                                                {Number(l.discountPercent) > 0 && <span className="block text-xs">−{Number(l.discountPercent)}%</span>}
                                            </td>
                                            <td className="px-3 py-2">
                                                {editable ? (
                                                    <input
                                                        inputMode="decimal"
                                                        value={inputs[l.itemId] ?? ''}
                                                        onChange={(e) =>
                                                            setInputs((prev) => ({
                                                                ...prev,
                                                                [l.itemId]: e.target.value,
                                                            }))
                                                        }
                                                        placeholder="0,000"
                                                        aria-label={`Peso ${l.productName} N° ${l.customer.customerNumber}`}
                                                        className={`w-28 border rounded px-2 py-1 text-sm ${bad ? 'border-red-400' : 'border-gray-300'}`}
                                                    />
                                                ) : (
                                                    <span className="text-gray-500 text-xs">
                                                        {l.weightKg !== null ? fmtKg(l.weightKg) : '—'} (pedido impreso)
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-3 py-2 text-right whitespace-nowrap">
                                                {p === null ? <span className="text-xs text-amber-700">a pesar</span> : fmtMoney(p / 100)}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* ---------- hoja impresa (con el espacio en blanco para el peso) ---------- */}
            {sheetSlot &&
                createPortal(
                    <div className="hidden print:block text-black" data-testid="weigh-sheet">
                        <h1 className="text-lg font-bold mb-1">Hoja de pesables — {scope}</h1>
                        <p className="text-xs mb-3">Anotá el peso total de cada renglón en kg (si son varias piezas, todas juntas).</p>
                        <table className="w-full text-sm border-collapse">
                            <thead>
                                <tr>
                                    {['N° cliente', 'Nombre y apellido', 'Código', 'Fiambre', 'Piezas', 'Peso total (kg)'].map((h) => (
                                        <th key={h} className="border border-black px-2 py-1 text-left">
                                            {h}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {lines.map((l) => (
                                    <tr key={l.itemId}>
                                        <td className="border border-black px-2 py-2 font-semibold">{l.customer.customerNumber}</td>
                                        <td className="border border-black px-2 py-2">
                                            {l.customer.contactName || l.customer.businessName}
                                            {l.customer.contactName && <span className="block text-xs">{l.customer.businessName}</span>}
                                        </td>
                                        <td className="border border-black px-2 py-2 font-mono">{l.productCode ?? ''}</td>
                                        <td className="border border-black px-2 py-2">{l.productName}</td>
                                        <td className="border border-black px-2 py-2 text-right">{l.quantity}</td>
                                        <td className="border border-black px-2 py-2 w-40" />
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>,
                    sheetSlot,
                )}
        </>
    );
}
