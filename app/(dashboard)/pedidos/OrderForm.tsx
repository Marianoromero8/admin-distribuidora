'use client';
import { useEffect, useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import type { ApiProduct, ApiUser } from '@/lib/schemas';
import { getCustomers, PRICE_LIST_LABELS, type Customer, type PriceList } from '@/services/customerService';
import {
    createSalesOrder,
    fmtDeliveryDate,
    fmtMoney,
    fmtKg,
    grossCents,
    lineCents,
    updateSalesOrder,
    type SalesOrder,
} from '@/services/salesOrderService';

const INPUT =
    'w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-[#4166e0] bg-white';

interface Line {
    productId: string;
    productCode: string | null;
    productName: string;
    unitPrice: number;
    quantity: string;
    discountPercent: string;
    /** Máximo que se puede pedir: stock libre + lo que este pedido ya tiene reservado. */
    max: number;
    /** Pesable: precio por kg; se piden piezas y el importe sale del peso. */
    isWeighable: boolean;
    /** Peso real ya cargado (al editar) y las piezas con las que se pesó: si cambian las piezas, hay que volver a pesar. */
    weightKg: number | null;
    weighedQty: number | null;
}

const toGrams = (kg: number | string) => Math.round(Number(kg) * 1000);

type CustomerLite = Pick<Customer, 'id' | 'customerNumber' | 'businessName' | 'priceList' | 'sellerId'> & {
    address?: string | null;
    barrioName?: string | null;
};

const priceFor = (p: ApiProduct, list: PriceList) =>
    list === 'MERCADOS' ? Number(p.priceMercados) || 0 : Number(p.priceGastronomicos) || 0;

const isSunday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay() === 0;

interface Props {
    /** Pedido a editar (con renglones); sin él, es un alta. */
    order?: SalesOrder | null;
    products: ApiProduct[];
    sellers: ApiUser[];
    isAdmin: boolean;
    currentUserId: string;
    today: string;
    defaultDeliveryDate: string;
    onDone: (order: SalesOrder) => void;
    onClose: () => void;
}

export default function OrderForm({
    order,
    products,
    sellers,
    isAdmin,
    currentUserId,
    today,
    defaultDeliveryDate,
    onDone,
    onClose,
}: Props) {
    const editing = !!order;

    // Cantidades que este pedido ya tiene reservadas (al editar, cuentan como disponibles).
    const reserved = useMemo(() => {
        const map = new Map<string, number>();
        for (const i of order?.items ?? []) map.set(i.productId, i.quantity);
        return map;
    }, [order]);

    const [customer, setCustomer] = useState<CustomerLite | null>(
        order?.customer
            ? {
                  id: order.customer.id,
                  customerNumber: order.customer.customerNumber,
                  businessName: order.customer.businessName,
                  priceList: order.priceList,
                  sellerId: order.sellerId,
                  address: order.customer.address,
                  barrioName: order.customer.barrio?.name ?? null,
              }
            : null
    );
    const [customerSearch, setCustomerSearch] = useState('');
    const [customerResults, setCustomerResults] = useState<Customer[]>([]);
    const [searchingCustomers, setSearchingCustomers] = useState(false);

    const [sellerId, setSellerId] = useState(order?.sellerId ?? '');
    const [deliveryDate, setDeliveryDate] = useState(order?.deliveryDate ?? defaultDeliveryDate);
    const [notes, setNotes] = useState(order?.notes ?? '');
    const [lines, setLines] = useState<Line[]>(() =>
        (order?.items ?? []).map((i) => {
            const product = products.find((p) => p.id === i.productId);
            return {
                productId: i.productId,
                productCode: i.productCode ?? product?.code ?? null,
                productName: i.productName,
                unitPrice: Number(i.unitPrice),
                quantity: String(i.quantity),
                discountPercent: String(Number(i.discountPercent)),
                max: (product?.stock ?? 0) + i.quantity,
                isWeighable: i.isWeighable,
                weightKg: i.weightKg === null || i.weightKg === undefined ? null : Number(i.weightKg),
                weighedQty: i.weightKg === null || i.weightKg === undefined ? null : i.quantity,
            };
        })
    );
    const [productSearch, setProductSearch] = useState('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    // Búsqueda de clientes (el vendedor solo recibe los suyos desde el backend).
    useEffect(() => {
        if (editing || customer) return;
        const q = customerSearch.trim();
        if (!q) {
            setCustomerResults([]);
            return;
        }
        let alive = true;
        setSearchingCustomers(true);
        const t = setTimeout(() => {
            getCustomers({ search: q, limit: 8, isActive: true })
                .then((page) => alive && setCustomerResults(page.items))
                .catch(() => alive && setCustomerResults([]))
                .finally(() => alive && setSearchingCustomers(false));
        }, 300);
        return () => {
            alive = false;
            clearTimeout(t);
        };
    }, [customerSearch, editing, customer]);

    const chooseCustomer = (c: Customer) => {
        setCustomer({
            id: c.id,
            customerNumber: c.customerNumber,
            businessName: c.businessName,
            priceList: c.priceList,
            sellerId: c.sellerId,
            address: c.address,
            barrioName: c.barrio?.name ?? null,
        });
        setSellerId(c.sellerId ?? currentUserId);
        // Los precios dependen de la lista del cliente: se recalculan los renglones cargados.
        setLines((prev) =>
            prev.map((l) => {
                const p = products.find((x) => x.id === l.productId);
                return p ? { ...l, unitPrice: priceFor(p, c.priceList) } : l;
            })
        );
        setCustomerSearch('');
        setCustomerResults([]);
    };

    const priceList: PriceList = customer?.priceList ?? 'GASTRONOMICOS';
    const inOrder = new Set(lines.map((l) => l.productId));

    const productOptions = useMemo(() => {
        const q = productSearch.trim().toLowerCase();
        if (!q) return [];
        // Por nombre o por código ("42" encuentra el 0042).
        const isCode = /^\d{1,4}$/.test(q);
        const matches = (p: ApiProduct) =>
            p.productName.toLowerCase().includes(q) ||
            (isCode && !!p.code && (p.code.startsWith(q) || p.code === q.padStart(4, '0')));
        return products
            .filter((p) => p.available !== false && matches(p))
            .slice(0, 30)
            .map((p) => {
                const max = (p.stock ?? 0) + (reserved.get(p.id) ?? 0);
                const price = priceFor(p, priceList);
                const reason = inOrder.has(p.id)
                    ? 'Ya está en el pedido'
                    : max <= 0
                      ? 'Sin stock'
                      : price <= 0
                        ? 'Sin precio en esta lista'
                        : null;
                return { product: p, max, price, reason };
            });
    }, [products, productSearch, priceList, reserved, inOrder]);

    const addProduct = (p: ApiProduct, max: number, price: number) => {
        setLines((prev) => [
            ...prev,
            {
                productId: p.id,
                productCode: p.code ?? null,
                productName: p.productName,
                unitPrice: price,
                quantity: '1',
                discountPercent: '0',
                max,
                isWeighable: !!p.isWeighable,
                weightKg: null,
                weighedQty: null,
            },
        ]);
        setProductSearch('');
        setError('');
    };

    // Al tocar un renglón se borra el aviso de error anterior (se vuelve a validar al guardar).
    const updateLine = (productId: string, patch: Partial<Line>) => {
        setError('');
        setLines((prev) => prev.map((l) => (l.productId === productId ? { ...l, ...patch } : l)));
    };

    const parsed = lines.map((l) => {
        const quantity = Number(l.quantity);
        const discount = l.discountPercent === '' ? 0 : Number(l.discountPercent);
        const qtyError =
            !Number.isInteger(quantity) || quantity < 1
                ? 'Cantidad inválida'
                : quantity > l.max
                  ? `Máximo ${l.max}`
                  : null;
        const discountError =
            !Number.isFinite(discount) || discount < 0 || discount > 100 ? 'Entre 0 y 100' : null;
        // Pesable: importe con el peso real si ya se pesó (y no cambiaron las piezas); si no, 0 hasta pesarlo.
        const weighed = l.isWeighable && l.weightKg !== null && l.weighedQty === quantity;
        const grams = l.isWeighable ? (weighed ? toGrams(l.weightKg!) : 0) : null;
        const cents = qtyError || discountError ? 0 : lineCents(l.unitPrice, quantity, discount, grams);
        const gross = qtyError ? 0 : grossCents(l.unitPrice, quantity, grams);
        const pending = l.isWeighable && !weighed;
        return { line: l, quantity, discount, qtyError, discountError, cents, gross, grams, pending };
    });
    const anyPending = parsed.some((p) => p.pending);
    const subtotalCents = parsed.reduce((s, p) => s + p.gross, 0);
    const totalCents = parsed.reduce((s, p) => s + p.cents, 0);

    const handleSubmit = async () => {
        setError('');
        if (!customer) return setError('Elegí el cliente.');
        if (lines.length === 0) return setError('Agregá al menos un producto.');
        if (parsed.some((p) => p.qtyError || p.discountError)) return setError('Revisá las cantidades y descuentos marcados.');
        const dateChanged = deliveryDate !== (order?.deliveryDate ?? defaultDeliveryDate);
        if (isAdmin && dateChanged && (!deliveryDate || deliveryDate < today)) {
            return setError('El día de reparto no puede ser anterior a hoy.');
        }
        if (isAdmin && dateChanged && isSunday(deliveryDate)) return setError('Los domingos no se reparte.');

        const items = parsed.map((p) => ({
            productId: p.line.productId,
            quantity: p.quantity,
            discountPercent: Math.round(p.discount * 100) / 100,
        }));
        setSaving(true);
        try {
            let saved: SalesOrder;
            if (editing && order) {
                // Solo se mandan el día y el vendedor si cambiaron (un pedido viejo
                // sin imprimir puede tener fecha pasada y seguir editándose).
                saved = await updateSalesOrder(order.id, {
                    items,
                    notes: notes.trim() || null,
                    ...(isAdmin && dateChanged ? { deliveryDate } : {}),
                    ...(isAdmin && sellerId && sellerId !== order.sellerId ? { sellerId } : {}),
                });
            } else {
                saved = await createSalesOrder({
                    customerId: customer.id,
                    items,
                    notes: notes.trim() || null,
                    ...(isAdmin && dateChanged ? { deliveryDate } : {}),
                    ...(isAdmin && sellerId ? { sellerId } : {}),
                });
            }
            Swal.fire({
                icon: 'success',
                title: editing ? `Pedido #${saved.orderNumber} actualizado` : `Pedido #${saved.orderNumber} cargado`,
                text: `${saved.customer?.businessName ?? ''} · reparto ${fmtDeliveryDate(saved.deliveryDate)} · ${fmtMoney(saved.total)}${saved.weightPending ? ' + pesables (se suman al cargar el peso)' : ''}`,
                confirmButtonColor: '#4166e0',
            });
            onDone(saved);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'No se pudo guardar el pedido');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="bg-white rounded-lg border border-gray-200 p-4 sm:p-6 mb-6" data-testid="order-form">
            <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                    <h2 className="font-semibold text-gray-700">
                        {editing ? `Editar pedido #${order!.orderNumber}` : 'Nuevo pedido'}
                    </h2>
                    <p className="text-xs text-gray-500">
                        Los productos sin stock o sin precio en la lista del cliente no se pueden elegir.
                        {editing && ' Los productos que ya estaban conservan el precio con el que se cargaron.'}
                    </p>
                </div>
                <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none" aria-label="Cerrar">
                    ×
                </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
                {/* Cliente */}
                <div className="md:col-span-3">
                    <label className="block text-sm text-gray-600 mb-1">Cliente</label>
                    {customer ? (
                        <div className="flex items-center justify-between gap-3 border border-gray-200 rounded px-3 py-2 bg-gray-50">
                            <div className="text-sm">
                                <span className="font-semibold">N° {customer.customerNumber}</span> · {customer.businessName}
                                <span className="text-gray-500">
                                    {' '}
                                    · {PRICE_LIST_LABELS[customer.priceList]}
                                    {customer.barrioName ? ` · ${customer.barrioName}` : ''}
                                    {customer.address ? ` · ${customer.address}` : ''}
                                </span>
                            </div>
                            {!editing && (
                                <button onClick={() => setCustomer(null)} className="text-sm text-[#4166e0] hover:underline whitespace-nowrap">
                                    Cambiar
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="relative">
                            <input
                                autoFocus
                                value={customerSearch}
                                onChange={(e) => setCustomerSearch(e.target.value)}
                                placeholder="Buscar por N° de cliente, nombre, dirección o teléfono..."
                                className={INPUT}
                                data-testid="customer-search"
                            />
                            {customerSearch.trim() && (
                                <div className="absolute z-10 mt-1 w-full bg-white border border-gray-200 rounded shadow-lg max-h-72 overflow-y-auto">
                                    {searchingCustomers && customerResults.length === 0 ? (
                                        <p className="px-3 py-2 text-sm text-gray-400">Buscando...</p>
                                    ) : customerResults.length === 0 ? (
                                        <p className="px-3 py-2 text-sm text-gray-400">Sin resultados</p>
                                    ) : (
                                        customerResults.map((c) => (
                                            <button
                                                key={c.id}
                                                onClick={() => chooseCustomer(c)}
                                                className="block w-full text-left px-3 py-2 text-sm hover:bg-blue-50 border-b border-gray-100 last:border-0"
                                            >
                                                <span className="font-semibold">N° {c.customerNumber}</span> · {c.businessName}
                                                <span className="text-gray-500">
                                                    {' '}
                                                    · {PRICE_LIST_LABELS[c.priceList]}
                                                    {c.contactName ? ` · ${c.contactName}` : ''}
                                                    {c.address ? ` · ${c.address}` : ''}
                                                    {c.barrio ? ` · ${c.barrio.name}` : ''}
                                                </span>
                                            </button>
                                        ))
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {isAdmin ? (
                    <>
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">Vendedor</label>
                            <select value={sellerId} onChange={(e) => setSellerId(e.target.value)} className={INPUT} data-testid="seller-select">
                                {!sellerId && <option value="">El habitual del cliente</option>}
                                {sellers.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.name} {s.lastname}
                                        {s.role === 'ADMIN' ? ' (admin)' : ''}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm text-gray-600 mb-1">Día de reparto</label>
                            <input
                                type="date"
                                min={today}
                                value={deliveryDate}
                                onChange={(e) => setDeliveryDate(e.target.value)}
                                className={INPUT}
                                data-testid="delivery-date"
                            />
                            {deliveryDate &&
                                (isSunday(deliveryDate) ? (
                                    <p className="text-xs text-red-500 mt-1">Los domingos no se reparte.</p>
                                ) : (
                                    <p className="text-xs text-gray-600 mt-1 font-medium" data-testid="delivery-weekday">
                                        {fmtDeliveryDate(deliveryDate)}
                                    </p>
                                ))}
                        </div>
                    </>
                ) : (
                    <div className="md:col-span-2 text-sm text-gray-600 self-end">
                        Reparto: <span className="font-semibold">{fmtDeliveryDate(deliveryDate)}</span>
                        <span className="text-gray-400"> (si hay que adelantarlo, lo cambia la oficina)</span>
                    </div>
                )}
            </div>

            {/* Productos */}
            <div className="mb-4">
                <label className="block text-sm text-gray-600 mb-1">Agregar producto</label>
                <div className="relative">
                    <input
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        placeholder={customer ? 'Buscar producto por nombre o código...' : 'Primero elegí el cliente'}
                        disabled={!customer}
                        className={`${INPUT} disabled:bg-gray-100`}
                        data-testid="product-search"
                    />
                    {productSearch.trim() && (
                        <div className="absolute z-10 mt-1 w-full bg-white border border-gray-200 rounded shadow-lg max-h-72 overflow-y-auto">
                            {productOptions.length === 0 ? (
                                <p className="px-3 py-2 text-sm text-gray-400">Sin resultados</p>
                            ) : (
                                productOptions.map(({ product, max, price, reason }) => (
                                    <button
                                        key={product.id}
                                        disabled={!!reason}
                                        onClick={() => addProduct(product, max, price)}
                                        className="flex w-full items-center justify-between gap-3 text-left px-3 py-2 text-sm border-b border-gray-100 last:border-0 hover:bg-blue-50 disabled:hover:bg-transparent disabled:text-gray-400 disabled:cursor-not-allowed"
                                        data-product={product.productName}
                                    >
                                        <span>
                                            {product.code && <span className="font-mono text-xs text-gray-500 mr-1.5">{product.code}</span>}
                                            {product.productName}
                                        </span>
                                        <span className="whitespace-nowrap text-xs">
                                            {reason ?? `${fmtMoney(price)}${product.isWeighable ? '/kg' : ''} · stock ${max}`}
                                        </span>
                                    </button>
                                ))
                            )}
                        </div>
                    )}
                </div>
            </div>

            <div className="overflow-x-auto mb-4">
                <table className="w-full text-sm" data-testid="order-lines">
                    <thead className="bg-gray-50 border-b border-gray-200">
                        <tr>
                            <th className="text-left px-3 py-2 text-gray-600 font-medium">Producto</th>
                            <th className="text-right px-3 py-2 text-gray-600 font-medium whitespace-nowrap">Precio</th>
                            <th className="text-left px-3 py-2 text-gray-600 font-medium">Cantidad</th>
                            <th className="text-left px-3 py-2 text-gray-600 font-medium whitespace-nowrap">Desc. %</th>
                            <th className="text-right px-3 py-2 text-gray-600 font-medium">Subtotal</th>
                            <th />
                        </tr>
                    </thead>
                    <tbody>
                        {parsed.map(({ line, qtyError, discountError, cents, pending }) => (
                            <tr key={line.productId} className="border-b border-gray-100 align-top">
                                <td className="px-3 py-2 font-medium">
                                    {line.productCode && <span className="font-mono text-xs text-gray-500 mr-1.5">{line.productCode}</span>}
                                    {line.productName}
                                    {line.isWeighable && (
                                        <p className={`text-xs font-normal ${pending ? 'text-amber-700' : 'text-green-700'}`}>
                                            {pending
                                                ? 'Pesable · a pesar: el importe se suma al cargar el peso'
                                                : `Pesable · pesado: ${fmtKg(line.weightKg!)}`}
                                        </p>
                                    )}
                                </td>
                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                    {fmtMoney(line.unitPrice)}
                                    {line.isWeighable && <span className="text-gray-400">/kg</span>}
                                </td>
                                <td className="px-3 py-2">
                                    <input
                                        type="number"
                                        min={1}
                                        max={line.max}
                                        step={1}
                                        value={line.quantity}
                                        onChange={(e) => updateLine(line.productId, { quantity: e.target.value })}
                                        className={`w-24 border rounded px-2 py-1 text-sm ${qtyError ? 'border-red-400' : 'border-gray-300'}`}
                                        aria-label={`Cantidad ${line.productName}`}
                                    />
                                    <p className={`text-xs mt-0.5 ${qtyError ? 'text-red-500' : 'text-gray-400'}`}>
                                        {qtyError ?? `${line.isWeighable ? 'piezas · ' : ''}máx. ${line.max}`}
                                    </p>
                                </td>
                                <td className="px-3 py-2">
                                    <input
                                        type="number"
                                        min={0}
                                        max={100}
                                        step={0.01}
                                        value={line.discountPercent}
                                        onChange={(e) => updateLine(line.productId, { discountPercent: e.target.value })}
                                        className={`w-20 border rounded px-2 py-1 text-sm ${discountError ? 'border-red-400' : 'border-gray-300'}`}
                                        aria-label={`Descuento ${line.productName}`}
                                    />
                                    {discountError && <p className="text-xs mt-0.5 text-red-500">{discountError}</p>}
                                </td>
                                <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                                    {pending ? <span className="text-xs font-normal text-amber-700">a pesar</span> : fmtMoney(cents / 100)}
                                </td>
                                <td className="px-3 py-2 text-right">
                                    <button
                                        onClick={() => setLines((prev) => prev.filter((l) => l.productId !== line.productId))}
                                        className="text-red-500 hover:text-red-700 text-xs"
                                    >
                                        Quitar
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {lines.length === 0 && <p className="text-center py-6 text-gray-400 text-sm">Todavía no hay productos en el pedido.</p>}
            </div>

            <div className="flex flex-col md:flex-row gap-4 md:items-start md:justify-between">
                <div className="flex-1 max-w-xl">
                    <label className="block text-sm text-gray-600 mb-1">Notas (opcional)</label>
                    <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        maxLength={500}
                        rows={2}
                        placeholder="Ej: entregar después de las 10"
                        className={INPUT}
                    />
                </div>
                <div className="text-sm min-w-[220px]" data-testid="order-totals">
                    <div className="flex justify-between text-gray-500">
                        <span>Subtotal</span>
                        <span>{fmtMoney(subtotalCents / 100)}</span>
                    </div>
                    <div className="flex justify-between text-gray-500">
                        <span>Descuentos</span>
                        <span>−{fmtMoney((subtotalCents - totalCents) / 100)}</span>
                    </div>
                    <div className="flex justify-between text-lg font-bold text-gray-800 border-t border-gray-200 mt-1 pt-1">
                        <span>{anyPending ? 'Total (sin pesables)' : 'Total'}</span>
                        <span data-testid="order-total">{fmtMoney(totalCents / 100)}</span>
                    </div>
                    {anyPending && (
                        <p className="text-xs text-amber-700 mt-1" data-testid="estimated-note">
                            Falta sumar los pesables: se suman cuando se carga el peso real.
                        </p>
                    )}
                </div>
            </div>

            {error && <p className="text-red-500 text-sm mt-4" data-testid="order-error">{error}</p>}
            <div className="flex gap-3 mt-5">
                <button
                    onClick={handleSubmit}
                    disabled={saving}
                    className="bg-[#4166e0] text-white px-5 py-2 rounded text-sm font-medium hover:bg-[#3155c9] disabled:opacity-50"
                    data-testid="order-submit"
                >
                    {saving ? 'Guardando...' : editing ? 'Guardar cambios' : 'Cargar pedido'}
                </button>
                <button onClick={onClose} className="border border-gray-300 px-4 py-2 rounded text-sm text-gray-600 hover:bg-gray-50">
                    Cancelar
                </button>
            </div>
        </div>
    );
}
