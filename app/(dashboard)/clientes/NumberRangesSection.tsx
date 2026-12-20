'use client';
import { useCallback, useEffect, useState } from 'react';
import Swal from 'sweetalert2';
import { Pencil, Trash2 } from 'lucide-react';
import type { ApiUser } from '@/lib/schemas';
import {
    createNumberRange,
    deleteNumberRange,
    getNumberRanges,
    updateNumberRange,
    type NumberRange,
} from '@/services/customerService';

const INPUT =
    'w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#4166e0] bg-white';

const empty = { sellerId: '', rangeStart: '', rangeEnd: '' };

/** Rangos de N° de cliente por vendedor (ej. José 200–399). Solo ADMIN. */
export default function NumberRangesSection({
    sellers,
    onChange,
    refreshKey,
}: {
    sellers: ApiUser[];
    onChange?: () => void;
    /** Cambia cuando se crea un cliente, para refrescar usados/disponibles. */
    refreshKey?: number;
}) {
    const [ranges, setRanges] = useState<NumberRange[]>([]);
    const [form, setForm] = useState({ ...empty });
    const [editingId, setEditingId] = useState<string | null>(null);
    const [showForm, setShowForm] = useState(false);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    const load = useCallback(() => {
        getNumberRanges()
            .then(setRanges)
            .catch((e) => Swal.fire('Error', e instanceof Error ? e.message : 'No se pudieron cargar los rangos', 'error'));
    }, []);

    useEffect(() => {
        load();
    }, [load, refreshKey]);

    const openCreate = () => {
        setEditingId(null);
        setForm({ ...empty });
        setError('');
        setShowForm(true);
    };

    const openEdit = (r: NumberRange) => {
        setEditingId(r.id);
        setForm({ sellerId: r.sellerId, rangeStart: String(r.rangeStart), rangeEnd: String(r.rangeEnd) });
        setError('');
        setShowForm(true);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        const data = {
            sellerId: form.sellerId,
            rangeStart: parseInt(form.rangeStart, 10),
            rangeEnd: parseInt(form.rangeEnd, 10),
        };
        if (!data.sellerId) return setError('Elegí un vendedor.');
        if (!Number.isInteger(data.rangeStart) || !Number.isInteger(data.rangeEnd) || data.rangeStart < 1) {
            return setError('Desde y hasta deben ser números enteros mayores a 0.');
        }
        setSaving(true);
        try {
            if (editingId) await updateNumberRange(editingId, data);
            else await createNumberRange(data);
            setShowForm(false);
            load();
            onChange?.();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo guardar');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (r: NumberRange) => {
        const name = r.seller ? `${r.seller.name} ${r.seller.lastname}` : 'vendedor';
        const result = await Swal.fire({
            title: '¿Eliminar rango?',
            text: `${r.rangeStart}–${r.rangeEnd} de ${name}. Los clientes que ya tienen número lo conservan.`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#6b7280',
            confirmButtonText: 'Sí, eliminar',
            cancelButtonText: 'Cancelar',
        });
        if (!result.isConfirmed) return;
        try {
            await deleteNumberRange(r.id);
            load();
            onChange?.();
        } catch (err) {
            Swal.fire('Error', err instanceof Error ? err.message : 'No se pudo eliminar', 'error');
        }
    };

    return (
        <div className="bg-white rounded-lg border border-gray-200 p-5 mb-6">
            <div className="flex items-start justify-between gap-3 mb-3">
                <div>
                    <h2 className="font-semibold text-gray-700">Numeración de clientes por vendedor</h2>
                    <p className="text-xs text-gray-500">
                        Cada cliente nuevo toma el primer número libre del rango de su vendedor. Sin vendedor, toma el
                        primer número libre fuera de los rangos.
                    </p>
                </div>
                <button
                    onClick={openCreate}
                    className="shrink-0 border border-[#4166e0] text-[#4166e0] px-3 py-1.5 rounded text-sm font-medium hover:bg-[#4166e0] hover:text-white transition-colors"
                >
                    + Nuevo rango
                </button>
            </div>

            {showForm && (
                <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-4 items-end">
                    <div>
                        <label className="block text-xs text-gray-600 mb-1">Vendedor</label>
                        <select
                            value={form.sellerId}
                            onChange={(e) => setForm({ ...form, sellerId: e.target.value })}
                            className={INPUT}
                        >
                            <option value="">Seleccionar...</option>
                            {sellers.map((s) => (
                                <option key={s.id} value={s.id}>
                                    {s.name} {s.lastname}
                                </option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="block text-xs text-gray-600 mb-1">Desde N°</label>
                        <input
                            type="number"
                            min={1}
                            value={form.rangeStart}
                            onChange={(e) => setForm({ ...form, rangeStart: e.target.value })}
                            className={INPUT}
                        />
                    </div>
                    <div>
                        <label className="block text-xs text-gray-600 mb-1">Hasta N°</label>
                        <input
                            type="number"
                            min={1}
                            value={form.rangeEnd}
                            onChange={(e) => setForm({ ...form, rangeEnd: e.target.value })}
                            className={INPUT}
                        />
                    </div>
                    <div className="flex gap-2">
                        <button
                            type="submit"
                            disabled={saving}
                            className="bg-[#4166e0] text-white px-4 py-2 rounded text-sm font-medium hover:bg-[#3155c9] disabled:opacity-50"
                        >
                            {saving ? 'Guardando...' : 'Guardar'}
                        </button>
                        <button
                            type="button"
                            onClick={() => setShowForm(false)}
                            className="border border-gray-300 px-3 py-2 rounded text-sm text-gray-600 hover:bg-gray-50"
                        >
                            Cancelar
                        </button>
                    </div>
                    {error && <p className="sm:col-span-4 text-red-500 text-sm">{error}</p>}
                </form>
            )}

            {ranges.length === 0 ? (
                <p className="text-sm text-gray-400">Todavía no hay rangos cargados.</p>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="border-b border-gray-200">
                            <tr>
                                <th className="text-left px-3 py-2 text-gray-600 font-medium">Vendedor</th>
                                <th className="text-left px-3 py-2 text-gray-600 font-medium">Números</th>
                                <th className="text-left px-3 py-2 text-gray-600 font-medium">Usados</th>
                                <th className="text-left px-3 py-2 text-gray-600 font-medium">Disponibles</th>
                                <th className="px-3 py-2" />
                            </tr>
                        </thead>
                        <tbody>
                            {ranges.map((r) => (
                                <tr key={r.id} className="border-b border-gray-100">
                                    <td className="px-3 py-2 font-medium">
                                        {r.seller ? `${r.seller.name} ${r.seller.lastname}` : '—'}
                                    </td>
                                    <td className="px-3 py-2">
                                        {r.rangeStart} – {r.rangeEnd}
                                    </td>
                                    <td className="px-3 py-2 text-gray-500">{r.used}</td>
                                    <td className={`px-3 py-2 font-medium ${r.available === 0 ? 'text-red-500' : r.available < 10 ? 'text-orange-500' : 'text-green-600'}`}>
                                        {r.available}
                                    </td>
                                    <td className="px-3 py-2 text-right whitespace-nowrap">
                                        <button onClick={() => openEdit(r)} className="p-1 rounded hover:bg-gray-100" title="Editar">
                                            <Pencil className="h-4 w-4 text-[#4166e0]" />
                                        </button>
                                        <button onClick={() => handleDelete(r)} className="p-1 rounded hover:bg-gray-100" title="Eliminar">
                                            <Trash2 className="h-4 w-4 text-red-500" />
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
