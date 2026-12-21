'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import { useRequireAdmin } from '@/lib/auth';
import type { ApiZone } from '@/lib/schemas';
import {
    ASSIGNMENT_LABELS,
    createBarrio,
    createZone,
    deleteBarrio,
    deleteZone,
    getAllZones,
    getBarrios,
    getZoneGrid,
    GRID_DAYS,
    setGridCell,
    updateBarrio,
    updateZone,
    type AssignmentType,
    type Barrio,
    type GridDay,
    type ZoneGrid,
} from '@/services/zoneService';

const INPUT =
    'w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#4166e0] bg-white';
const BTN_LINK = 'text-xs text-[#4166e0] hover:underline';

const errorMessage = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const showError = (e: unknown, fallback: string) => Swal.fire('Error', errorMessage(e, fallback), 'error');

interface EditingCell {
    userId: string;
    personName: string;
    day: GridDay;
    zoneIds: string[];
}

export default function ZonasPage() {
    useRequireAdmin();
    const [zones, setZones] = useState<ApiZone[]>([]);
    const [barrios, setBarrios] = useState<Barrio[]>([]);
    const [grid, setGrid] = useState<ZoneGrid>({ people: [], entries: [] });
    const [loading, setLoading] = useState(true);
    const [newZone, setNewZone] = useState('');
    const [newBarrio, setNewBarrio] = useState<Record<string, string>>({});
    const [mode, setMode] = useState<AssignmentType>('SELLER');
    const [editing, setEditing] = useState<EditingCell | null>(null);
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => {
        try {
            const [z, b, g] = await Promise.all([getAllZones(), getBarrios(), getZoneGrid()]);
            setZones(z);
            setBarrios(b);
            setGrid(g);
        } catch (e) {
            showError(e, 'No se pudieron cargar las zonas');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const barriosByZone = useMemo(() => {
        const map: Record<string, Barrio[]> = {};
        for (const b of barrios) (map[b.zoneId] ??= []).push(b);
        return map;
    }, [barrios]);

    const activeZones = zones.filter((z) => z.isActive);

    // --- Zonas ---

    const handleCreateZone = async (e: React.FormEvent) => {
        e.preventDefault();
        if (newZone.trim().length < 2) return;
        try {
            await createZone(newZone.trim());
            setNewZone('');
            load();
        } catch (err) {
            showError(err, 'No se pudo crear la zona');
        }
    };

    const handleRenameZone = async (zone: ApiZone) => {
        const { value } = await Swal.fire({
            title: 'Renombrar zona',
            input: 'text',
            inputValue: zone.zoneName,
            showCancelButton: true,
            confirmButtonColor: '#4166e0',
            confirmButtonText: 'Guardar',
            cancelButtonText: 'Cancelar',
            inputValidator: (v) => (v.trim().length < 2 ? 'Escribí al menos 2 letras' : undefined),
        });
        if (!value || value.trim() === zone.zoneName) return;
        try {
            await updateZone(zone.id, { zoneName: value.trim() });
            load();
        } catch (err) {
            showError(err, 'No se pudo renombrar la zona');
        }
    };

    const handleToggleZone = async (zone: ApiZone) => {
        try {
            await updateZone(zone.id, { isActive: !zone.isActive });
            load();
        } catch (err) {
            showError(err, 'No se pudo actualizar la zona');
        }
    };

    const handleDeleteZone = async (zone: ApiZone) => {
        const result = await Swal.fire({
            icon: 'warning',
            title: 'Borrar zona',
            text: `"${zone.zoneName}" se borrará. Solo se puede si no tiene barrios.`,
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            confirmButtonText: 'Borrar',
            cancelButtonText: 'Cancelar',
        });
        if (!result.isConfirmed) return;
        try {
            await deleteZone(zone.id);
            load();
        } catch (err) {
            showError(err, 'No se pudo borrar la zona');
        }
    };

    // --- Barrios ---

    const handleCreateBarrio = async (zoneId: string) => {
        const name = (newBarrio[zoneId] ?? '').trim();
        if (name.length < 2) return;
        try {
            await createBarrio(zoneId, name);
            setNewBarrio((prev) => ({ ...prev, [zoneId]: '' }));
            load();
        } catch (err) {
            showError(err, 'No se pudo agregar el barrio');
        }
    };

    const handleRenameBarrio = async (barrio: Barrio) => {
        const { value } = await Swal.fire({
            title: 'Renombrar barrio',
            input: 'text',
            inputValue: barrio.name,
            showCancelButton: true,
            confirmButtonColor: '#4166e0',
            confirmButtonText: 'Guardar',
            cancelButtonText: 'Cancelar',
            inputValidator: (v) => (v.trim().length < 2 ? 'Escribí al menos 2 letras' : undefined),
        });
        if (!value || value.trim() === barrio.name) return;
        try {
            await updateBarrio(barrio.id, { name: value.trim() });
            load();
        } catch (err) {
            showError(err, 'No se pudo renombrar el barrio');
        }
    };

    const handleMoveBarrio = async (barrio: Barrio) => {
        const options = Object.fromEntries(
            activeZones.filter((z) => z.id !== barrio.zoneId).map((z) => [z.id, z.zoneName])
        );
        if (Object.keys(options).length === 0) {
            Swal.fire('Sin otras zonas', 'Creá otra zona activa para poder mover el barrio.', 'info');
            return;
        }
        const { value } = await Swal.fire({
            title: `Mover "${barrio.name}"`,
            text: 'Sus clientes pasan a la zona nueva.',
            input: 'select',
            inputOptions: options,
            inputPlaceholder: 'Elegí la zona',
            showCancelButton: true,
            confirmButtonColor: '#4166e0',
            confirmButtonText: 'Mover',
            cancelButtonText: 'Cancelar',
            inputValidator: (v) => (!v ? 'Elegí una zona' : undefined),
        });
        if (!value) return;
        try {
            await updateBarrio(barrio.id, { zoneId: value });
            load();
        } catch (err) {
            showError(err, 'No se pudo mover el barrio');
        }
    };

    const handleToggleBarrio = async (barrio: Barrio) => {
        try {
            await updateBarrio(barrio.id, { isActive: !barrio.isActive });
            load();
        } catch (err) {
            showError(err, 'No se pudo actualizar el barrio');
        }
    };

    const handleDeleteBarrio = async (barrio: Barrio) => {
        const result = await Swal.fire({
            icon: 'warning',
            title: 'Borrar barrio',
            text: `"${barrio.name}" se borrará. Si tiene clientes, desactivalo en lugar de borrarlo.`,
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            confirmButtonText: 'Borrar',
            cancelButtonText: 'Cancelar',
        });
        if (!result.isConfirmed) return;
        try {
            await deleteBarrio(barrio.id);
            load();
        } catch (err) {
            showError(err, 'No se pudo borrar el barrio');
        }
    };

    // --- Grilla ---

    const cellZones = (userId: string, day: GridDay) =>
        grid.entries.filter((e) => e.userId === userId && e.dayOfWeek === day && e.assignmentType === mode);

    const openCell = (person: ZoneGrid['people'][number], day: GridDay) =>
        setEditing({
            userId: person.id,
            personName: `${person.name} ${person.lastname}`,
            day,
            zoneIds: cellZones(person.id, day).map((e) => e.zoneId),
        });

    const toggleCellZone = (zoneId: string) =>
        setEditing((prev) =>
            prev
                ? {
                      ...prev,
                      zoneIds: prev.zoneIds.includes(zoneId)
                          ? prev.zoneIds.filter((z) => z !== zoneId)
                          : [...prev.zoneIds, zoneId],
                  }
                : prev
        );

    const saveCell = async () => {
        if (!editing) return;
        setSaving(true);
        try {
            await setGridCell({
                userId: editing.userId,
                dayOfWeek: editing.day,
                assignmentType: mode,
                // Una zona desactivada no se puede asignar: solo se guardan las activas.
                zoneIds: editing.zoneIds.filter((id) => activeZones.some((z) => z.id === id)),
            });
            setEditing(null);
            setGrid(await getZoneGrid());
        } catch (err) {
            showError(err, 'No se pudo guardar la grilla');
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <p className="text-gray-500">Cargando...</p>;

    return (
        <div>
            <div className="mb-6">
                <h1 className="text-2xl font-bold text-gray-800">Zonas y barrios</h1>
                <p className="text-sm text-gray-500">
                    Cada barrio pertenece a una zona. Los clientes se asignan a un barrio y quedan en su zona.
                </p>
            </div>

            {/* ---------- Zonas y barrios ---------- */}
            <div className="bg-white rounded-lg border border-gray-200 p-5 mb-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4">
                    <h2 className="font-semibold text-gray-700">Zonas</h2>
                    <form onSubmit={handleCreateZone} className="flex gap-2 w-full sm:w-auto">
                        <input
                            id="new-zone"
                            value={newZone}
                            onChange={(e) => setNewZone(e.target.value)}
                            placeholder="Nueva zona (ej. Zona Norte)"
                            className={INPUT}
                        />
                        <button
                            type="submit"
                            className="bg-[#4166e0] text-white px-4 py-2 rounded text-sm font-medium hover:bg-[#3155c9] whitespace-nowrap"
                        >
                            + Agregar zona
                        </button>
                    </form>
                </div>

                {zones.length === 0 ? (
                    <p className="text-sm text-gray-400">Todavía no hay zonas.</p>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                        {zones.map((zone) => {
                            const list = barriosByZone[zone.id] ?? [];
                            return (
                                <div
                                    key={zone.id}
                                    data-zone={zone.zoneName}
                                    className={`border rounded-lg p-4 ${zone.isActive ? 'border-gray-200' : 'border-gray-200 bg-gray-50 opacity-70'}`}
                                >
                                    <div className="flex items-start justify-between gap-2 mb-3">
                                        <div>
                                            <h3 className="font-semibold text-gray-800">{zone.zoneName}</h3>
                                            <p className="text-xs text-gray-500">
                                                {list.length} barrio{list.length === 1 ? '' : 's'}
                                                {!zone.isActive && ' · desactivada'}
                                            </p>
                                        </div>
                                        <div className="flex gap-3 shrink-0">
                                            <button onClick={() => handleRenameZone(zone)} className={BTN_LINK}>
                                                Renombrar
                                            </button>
                                            <button onClick={() => handleToggleZone(zone)} className={BTN_LINK}>
                                                {zone.isActive ? 'Desactivar' : 'Activar'}
                                            </button>
                                            <button
                                                onClick={() => handleDeleteZone(zone)}
                                                className="text-xs text-red-500 hover:underline"
                                            >
                                                Borrar
                                            </button>
                                        </div>
                                    </div>

                                    <ul className="divide-y divide-gray-100 mb-3">
                                        {list.map((b) => (
                                            <li key={b.id} className="py-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                                                <span
                                                    className={`text-sm ${b.isActive ? 'text-gray-700' : 'text-gray-400 line-through'}`}
                                                >
                                                    {b.name}
                                                </span>
                                                <span className="flex gap-2 shrink-0">
                                                    <button onClick={() => handleRenameBarrio(b)} className={BTN_LINK}>
                                                        Renombrar
                                                    </button>
                                                    <button onClick={() => handleMoveBarrio(b)} className={BTN_LINK}>
                                                        Mover
                                                    </button>
                                                    <button onClick={() => handleToggleBarrio(b)} className={BTN_LINK}>
                                                        {b.isActive ? 'Desactivar' : 'Activar'}
                                                    </button>
                                                    <button
                                                        onClick={() => handleDeleteBarrio(b)}
                                                        className="text-xs text-red-500 hover:underline"
                                                    >
                                                        Borrar
                                                    </button>
                                                </span>
                                            </li>
                                        ))}
                                    </ul>

                                    {zone.isActive && (
                                        <form
                                            onSubmit={(e) => {
                                                e.preventDefault();
                                                handleCreateBarrio(zone.id);
                                            }}
                                            className="flex gap-2"
                                        >
                                            <input
                                                id={`new-barrio-${zone.id}`}
                                                value={newBarrio[zone.id] ?? ''}
                                                onChange={(e) =>
                                                    setNewBarrio((prev) => ({ ...prev, [zone.id]: e.target.value }))
                                                }
                                                placeholder="Nuevo barrio"
                                                className={INPUT}
                                            />
                                            <button
                                                type="submit"
                                                className="border border-[#4166e0] text-[#4166e0] px-3 py-2 rounded text-sm hover:bg-blue-50 whitespace-nowrap"
                                            >
                                                Agregar
                                            </button>
                                        </form>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* ---------- Grilla semanal ---------- */}
            <div className="bg-white rounded-lg border border-gray-200 p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                    <div>
                        <h2 className="font-semibold text-gray-700">Grilla semanal</h2>
                        <p className="text-xs text-gray-500">
                            Qué zonas le tocan a cada persona cada día. Hacé clic en una celda para cambiarla.
                        </p>
                    </div>
                    <div className="flex rounded border border-gray-300 overflow-hidden text-sm">
                        {(Object.keys(ASSIGNMENT_LABELS) as AssignmentType[]).map((t) => (
                            <button
                                key={t}
                                onClick={() => setMode(t)}
                                className={`px-4 py-2 ${mode === t ? 'bg-[#4166e0] text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
                            >
                                {ASSIGNMENT_LABELS[t]}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-sm min-w-[760px]">
                        <thead>
                            <tr className="text-left text-gray-500 border-b border-gray-200">
                                <th className="py-2 pr-3 font-medium">Persona</th>
                                {GRID_DAYS.map((d) => (
                                    <th key={d.key} className="py-2 px-2 font-medium">
                                        {d.label}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {/* Un VENDEDOR solo va en la grilla de venta y un REPARTIDOR solo en la
                                de reparto; un ADMIN puede figurar en las dos. */}
                            {grid.people
                                .filter((p) => p.role === 'ADMIN' || p.role === (mode === 'SELLER' ? 'SELLER' : 'DRIVER'))
                                .map((p) => (
                                <tr key={p.id} className="border-b border-gray-100 align-top">
                                    <td className="py-2 pr-3 text-gray-800 whitespace-nowrap">
                                        {p.name} {p.lastname}
                                    </td>
                                    {GRID_DAYS.map((d) => {
                                        const entries = cellZones(p.id, d.key);
                                        return (
                                            <td key={d.key} className="py-1 px-1">
                                                <button
                                                    onClick={() => openCell(p, d.key)}
                                                    data-cell={`${p.id}-${d.key}`}
                                                    className="w-full min-h-[44px] text-left rounded p-1.5 hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-[#4166e0]"
                                                >
                                                    {entries.length === 0 ? (
                                                        <span className="text-gray-300">—</span>
                                                    ) : (
                                                        <span className="flex flex-wrap gap-1">
                                                            {entries.map((e) => (
                                                                <span
                                                                    key={e.id}
                                                                    className="bg-blue-100 text-blue-700 rounded px-1.5 py-0.5 text-xs"
                                                                >
                                                                    {e.zone?.zoneName ?? '?'}
                                                                </span>
                                                            ))}
                                                        </span>
                                                    )}
                                                </button>
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <p className="text-xs text-gray-400 mt-3">
                    En la grilla de venta figuran los vendedores y en la de reparto los repartidores (los ADMIN, en
                    las dos). Los cambios para un día puntual se van a poder hacer desde los pedidos del día.
                </p>
            </div>

            {editing && (
                <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-lg p-6 w-full max-w-md" role="dialog" aria-modal="true">
                        <h3 className="font-semibold text-gray-800">
                            {editing.personName} · {GRID_DAYS.find((d) => d.key === editing.day)?.label}
                        </h3>
                        <p className="text-xs text-gray-500 mb-4">{ASSIGNMENT_LABELS[mode]}</p>
                        {activeZones.length === 0 ? (
                            <p className="text-sm text-gray-400 mb-4">No hay zonas activas.</p>
                        ) : (
                            <div className="grid grid-cols-2 gap-2 mb-4 max-h-72 overflow-y-auto">
                                {activeZones.map((z) => (
                                    <label key={z.id} className="flex items-center gap-2 text-sm text-gray-700 py-1">
                                        <input
                                            type="checkbox"
                                            checked={editing.zoneIds.includes(z.id)}
                                            onChange={() => toggleCellZone(z.id)}
                                            className="w-4 h-4 accent-[#4166e0]"
                                        />
                                        {z.zoneName}
                                    </label>
                                ))}
                            </div>
                        )}
                        <div className="flex gap-3">
                            <button
                                onClick={saveCell}
                                disabled={saving}
                                className="bg-[#4166e0] text-white px-4 py-2 rounded text-sm font-medium hover:bg-[#3155c9] disabled:opacity-50"
                            >
                                {saving ? 'Guardando...' : 'Guardar'}
                            </button>
                            <button
                                onClick={() => setEditing(null)}
                                className="border border-gray-300 text-gray-600 px-4 py-2 rounded text-sm hover:bg-gray-50"
                            >
                                Cancelar
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
