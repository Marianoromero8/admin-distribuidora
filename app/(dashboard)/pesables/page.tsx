'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import { useRequireAdmin } from '@/lib/auth';
import {
    fmtDeliveryDate,
    fmtKg,
    fmtMoney,
    getSalesOrdersMeta,
    getWeighables,
    lineCents,
    setWeights,
    type WeighableLine,
} from '@/services/salesOrderService';

const FILTER =
    'border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#4166e0] bg-white';

/** "2,5" o "2.5" → 2.5; vacío → null; inválido → NaN. */
function parseKg(value: string): number | null {
    const v = value.trim().replace(',', '.');
    if (v === '') return null;
    return /^\d+(\.\d{1,3})?$/.test(v) ? Number(v) : NaN;
}

const kgInput = (kg: string | number | null) =>
    kg === null ? '' : String(Number(kg)).replace('.', ',');

export default function PesablesPage() {
    useRequireAdmin();
    const [deliveryDate, setDeliveryDate] = useState('');
    const [lines, setLines] = useState<WeighableLine[]>([]);
    const [inputs, setInputs] = useState<Record<string, string>>({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        getSalesOrdersMeta()
            .then((m) => setDeliveryDate(m.defaultDeliveryDate))
            .catch((e) => Swal.fire('Error', e instanceof Error ? e.message : 'No se pudo cargar', 'error'));
    }, []);

    const load = useCallback(async () => {
        if (!deliveryDate) return;
        setLoading(true);
        try {
            const data = await getWeighables(deliveryDate);
            setLines(data);
            setInputs(Object.fromEntries(data.map((l) => [l.itemId, kgInput(l.weightKg)])));
        } catch (e) {
            Swal.fire('Error', e instanceof Error ? e.message : 'No se pudieron cargar los pesables', 'error');
        } finally {
            setLoading(false);
        }
    }, [deliveryDate]);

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
                    return value !== saved && !(value !== null && saved !== null && Math.abs(value - saved) < 1e-9);
                }),
        [lines, inputs]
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
        } catch (e) {
            Swal.fire('Error', e instanceof Error ? e.message : 'No se pudieron guardar los pesos', 'error');
        } finally {
            setSaving(false);
        }
    };

    /** Importe que quedaría con el peso escrito (o el estimado si está vacío). */
    const preview = (l: WeighableLine) => {
        const value = parseKg(inputs[l.itemId] ?? '');
        const kg = value !== null && !Number.isNaN(value) ? value : Number(l.estimatedWeightKg ?? 0);
        return {
            cents: lineCents(Number(l.unitPrice), l.quantity, Number(l.discountPercent), Math.round(kg * 1000)),
            estimated: value === null || Number.isNaN(value),
        };
    };

    return (
        <div>
            {/* ---------- pantalla ---------- */}
            <div className="print:hidden">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                    <div>
                        <h1 className="text-2xl font-bold text-gray-800">Pesables</h1>
                        <p className="text-sm text-gray-500">
                            Imprimí la planilla, pesá y cargá el peso real de cada pieza: el pedido pasa del total estimado al total real.
                        </p>
                    </div>
                    <div className="flex gap-2 flex-wrap">
                        <button
                            onClick={() => window.print()}
                            disabled={lines.length === 0}
                            className="border border-gray-300 bg-white px-4 py-2 rounded text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                        >
                            Imprimir planilla
                        </button>
                        <button
                            onClick={handleSave}
                            disabled={saving || changes.length === 0}
                            className="bg-[#4166e0] text-white px-4 py-2 rounded text-sm font-medium hover:bg-[#3155c9] disabled:opacity-50"
                            data-testid="save-weights"
                        >
                            {saving ? 'Guardando...' : `Guardar pesos${changes.length ? ` (${changes.length})` : ''}`}
                        </button>
                    </div>
                </div>

                <div className="flex gap-3 mb-4 flex-wrap items-end">
                    <label className="text-xs text-gray-500 flex flex-col">
                        Día de reparto
                        <input
                            type="date"
                            value={deliveryDate}
                            onChange={(e) => setDeliveryDate(e.target.value)}
                            className={FILTER}
                            data-testid="weigh-date"
                        />
                    </label>
                    {deliveryDate && (
                        <span className="text-sm font-semibold text-gray-700 pb-2">{fmtDeliveryDate(deliveryDate)}</span>
                    )}
                    {lines.length > 0 && (
                        <span className={`text-sm pb-2 ${pendingCount ? 'text-amber-700' : 'text-green-700'}`} data-testid="weigh-status">
                            {pendingCount ? `Faltan pesar ${pendingCount} de ${lines.length}` : `Todo pesado (${lines.length})`}
                        </span>
                    )}
                </div>

                {loading ? (
                    <p className="text-gray-500">Cargando...</p>
                ) : lines.length === 0 ? (
                    <p className="text-center py-8 text-gray-400 bg-white rounded-lg border border-gray-200">
                        No hay pesables para el {deliveryDate ? fmtDeliveryDate(deliveryDate) : 'día elegido'}.
                    </p>
                ) : (
                    <div className="bg-white rounded-lg border border-gray-200 overflow-x-auto">
                        <table className="w-full text-sm" data-testid="weigh-table">
                            <thead className="bg-gray-50 border-b border-gray-200">
                                <tr>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium whitespace-nowrap">N° cliente</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">Cliente</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">Pedido</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium">Producto</th>
                                    <th className="text-right px-4 py-3 text-gray-600 font-medium">Piezas</th>
                                    <th className="text-right px-4 py-3 text-gray-600 font-medium">Estimado</th>
                                    <th className="text-left px-4 py-3 text-gray-600 font-medium whitespace-nowrap">Peso real (kg)</th>
                                    <th className="text-right px-4 py-3 text-gray-600 font-medium">Importe</th>
                                </tr>
                            </thead>
                            <tbody>
                                {lines.map((l) => {
                                    const editable = l.orderStatus === 'PENDING';
                                    const value = parseKg(inputs[l.itemId] ?? '');
                                    const bad = value !== null && (Number.isNaN(value) || value <= 0 || value > 1000);
                                    const p = preview(l);
                                    return (
                                        <tr key={l.itemId} className="border-b border-gray-100" data-item={l.itemId}>
                                            <td className="px-4 py-2 font-semibold">{l.customer.customerNumber}</td>
                                            <td className="px-4 py-2">
                                                {l.customer.businessName}
                                                {l.customer.contactName && <span className="block text-xs text-gray-500">{l.customer.contactName}</span>}
                                            </td>
                                            <td className="px-4 py-2 text-gray-500">#{l.orderNumber}</td>
                                            <td className="px-4 py-2 font-medium">{l.productName}</td>
                                            <td className="px-4 py-2 text-right">{l.quantity}</td>
                                            <td className="px-4 py-2 text-right text-gray-500 whitespace-nowrap">
                                                {fmtKg(l.estimatedWeightKg ?? 0)}
                                            </td>
                                            <td className="px-4 py-2">
                                                {editable ? (
                                                    <input
                                                        inputMode="decimal"
                                                        value={inputs[l.itemId] ?? ''}
                                                        onChange={(e) => setInputs((prev) => ({ ...prev, [l.itemId]: e.target.value }))}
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
                                            <td className="px-4 py-2 text-right whitespace-nowrap">
                                                {p.estimated && <span className="text-xs text-amber-700 mr-1">≈</span>}
                                                {fmtMoney(p.cents / 100)}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* ---------- planilla impresa (con el espacio en blanco para el peso) ---------- */}
            <div className="hidden print:block text-black">
                <h1 className="text-lg font-bold mb-1">Planilla de pesables — {deliveryDate && fmtDeliveryDate(deliveryDate)}</h1>
                <p className="text-xs mb-3">Anotá el peso real de cada pieza (kg).</p>
                <table className="w-full text-sm border-collapse">
                    <thead>
                        <tr>
                            {['N° cliente', 'Nombre y apellido', 'Fiambre', 'Piezas', 'Peso (kg)'].map((h) => (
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
                                <td className="border border-black px-2 py-2">{l.productName}</td>
                                <td className="border border-black px-2 py-2 text-right">{l.quantity}</td>
                                <td className="border border-black px-2 py-2 w-32" />
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
