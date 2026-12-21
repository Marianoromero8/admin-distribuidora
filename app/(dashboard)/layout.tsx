'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Menu, X } from 'lucide-react';
import {
    getUser,
    clearAuth,
    isSessionExpired,
    updateLastActivity,
    updateStoredUser,
    canAccess,
    homeFor,
    NAV_ITEMS,
    STAFF_ROLES,
    ROLE_LABELS,
    type Role,
} from '@/lib/auth';
import { getMe } from '@/services/userService';

function AdminLayoutInner({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const [checked, setChecked] = useState(false);
    const [userRole, setUserRole] = useState<Role | null>(null);
    // Rol vigente traído del backend (puede diferir del guardado al loguearse:
    // un ADMIN pudo cambiarlo, o venía del viejo EMPLOYEE).
    const [syncedRole, setSyncedRole] = useState<Role | null>(null);
    const [drawerOpen, setDrawerOpen] = useState(false);

    useEffect(() => {
        setDrawerOpen(false);
    }, [pathname, searchParams]);

    useEffect(() => {
        const user = getUser();
        if (!user || isSessionExpired()) {
            clearAuth();
            router.replace('/login');
            return;
        }
        getMe()
            .then((me) => {
                if (me.role !== user.role || me.name !== user.name) {
                    updateStoredUser({ ...user, role: me.role, name: me.name });
                }
                setSyncedRole(me.role);
            })
            .catch(() => {
                // 401 → fetchWithAuth ya limpia la sesión y manda a /login.
            });
    }, [router]);

    useEffect(() => {
        const user = getUser();
        if (!user) return;
        const role = syncedRole ?? user.role;
        // Rol guardado de una versión vieja (ej. EMPLOYEE): esperar el del backend.
        if (!syncedRole && !(Object.keys(ROLE_LABELS) as string[]).includes(role)) return;
        if (!STAFF_ROLES.includes(role)) {
            clearAuth();
            router.replace('/login');
            return;
        }
        if (!canAccess(role, pathname)) {
            // Bloquea el mount de la página antes de que dispare sus propios
            // fetches (si no, quien entra por URL directa ve un borbotón de 403).
            setChecked(false);
            router.replace(homeFor(role));
            return;
        }
        updateLastActivity();
        setUserRole(role);
        setChecked(true);
    }, [router, pathname, syncedRole]);

    if (!checked) return null;

    const handleLogout = () => {
        clearAuth();
        router.push('/login');
    };

    const navItems = NAV_ITEMS.filter((item) => userRole && item.roles.includes(userRole));

    const isPF = pathname.startsWith('/punto-fiesta');
    const pfTab = searchParams.get('tab') ?? 'summary';

    const pfNavItems = [
        { key: 'summary', label: 'Inicio' },
        { key: 'orders', label: 'Pedidos' },
        { key: 'products', label: 'Productos' },
        { key: 'categories', label: 'Categorías' },
        { key: 'clients', label: 'Clientes' },
        { key: 'ads', label: 'Anuncios' },
    ];

    if (isPF) {
        return (
            <div className="min-h-screen flex flex-col lg:flex-row bg-gray-50">
                <header className="lg:hidden flex items-center justify-between px-4 h-14 bg-black shrink-0">
                    <button onClick={() => setDrawerOpen(true)} aria-label="Abrir menú">
                        <Menu className="h-6 w-6 text-white" />
                    </button>
                    <h2 className="font-bold text-[#FFC800] text-sm tracking-tight uppercase">
                        Punto <span className="text-white">Fiesta</span>
                    </h2>
                    <div className="w-6" />
                </header>
                {drawerOpen && (
                    <div
                        className="fixed inset-0 bg-black/40 z-30 lg:hidden"
                        onClick={() => setDrawerOpen(false)}
                    />
                )}
                <aside
                    className={`fixed inset-y-0 left-0 z-40 w-64 bg-black flex flex-col py-8 px-5 gap-1 shrink-0 transform transition-transform duration-200 ease-in-out lg:static lg:translate-x-0 lg:w-56 ${
                        drawerOpen ? 'translate-x-0' : '-translate-x-full'
                    }`}
                >
                    <button
                        onClick={() => setDrawerOpen(false)}
                        className="lg:hidden absolute top-4 right-4 text-white/60 hover:text-white"
                        aria-label="Cerrar menú"
                    >
                        <X className="h-5 w-5" />
                    </button>
                    <h2 className="font-bold text-[#FFC800] text-base tracking-tight mb-1 uppercase leading-tight">
                        Punto<br /><span className="text-white">Fiesta</span>
                    </h2>
                    <p className="text-[10px] text-white/30 uppercase tracking-widest mb-6">Dashboard</p>
                    <div className="w-6 h-px bg-[#FFC800]/30 mb-6" />
                    {pfNavItems.map((item) => (
                        <Link
                            key={item.key}
                            href={`/punto-fiesta?tab=${item.key}`}
                            onClick={() => setDrawerOpen(false)}
                            className={`px-3 py-2.5 text-[11px] uppercase tracking-[0.12em] font-medium transition-colors border-l-2 pl-2.5 ${
                                pfTab === item.key
                                    ? 'text-[#FFC800] border-[#FFC800]'
                                    : 'text-white/50 border-transparent hover:text-white/80'
                            }`}
                        >
                            {item.label}
                        </Link>
                    ))}
                    <Link
                        href="/"
                        onClick={() => setDrawerOpen(false)}
                        className="mt-2 px-3 py-2.5 text-[11px] uppercase tracking-[0.12em] font-medium text-white/40 hover:text-white border-l-2 border-transparent pl-2.5 transition-colors"
                    >
                        ← SSG Distribuidora
                    </Link>
                    <div className="mt-6 border-t border-white/10 pt-4">
                        <button
                            onClick={handleLogout}
                            className="w-full text-left px-3 py-2.5 text-[11px] uppercase tracking-[0.12em] text-white/30 hover:text-red-300 transition-colors border-l-2 border-transparent pl-2.5"
                        >
                            Cerrar sesión
                        </button>
                    </div>
                </aside>
                <main className="flex-1 p-4 lg:p-10 overflow-auto">{children}</main>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex flex-col lg:flex-row bg-[#f5f2eb] print:bg-white">
            {/* Al imprimir (planillas) solo sale el contenido: sin menú ni encabezado. */}
            <header className="lg:hidden print:hidden flex items-center justify-between px-4 h-14 bg-[#0f1628] shrink-0">
                <button onClick={() => setDrawerOpen(true)} aria-label="Abrir menú">
                    <Menu className="h-6 w-6 text-white" />
                </button>
                <h2 className="font-syne text-white font-bold text-sm tracking-tight uppercase">
                    SSG <span className="text-[#4166e0]">Admin</span>
                </h2>
                <div className="w-6" />
            </header>
            {drawerOpen && (
                <div
                    className="fixed inset-0 bg-black/40 z-30 lg:hidden"
                    onClick={() => setDrawerOpen(false)}
                />
            )}
            <aside
                className={`print:hidden fixed inset-y-0 left-0 z-40 w-64 bg-[#0f1628] flex flex-col py-8 px-5 gap-1 shrink-0 transform transition-transform duration-200 ease-in-out lg:static lg:translate-x-0 lg:w-56 ${
                    drawerOpen ? 'translate-x-0' : '-translate-x-full'
                }`}
            >
                <button
                    onClick={() => setDrawerOpen(false)}
                    className="lg:hidden absolute top-4 right-4 text-white/40 hover:text-white"
                    aria-label="Cerrar menú"
                >
                    <X className="h-5 w-5" />
                </button>
                <h2 className="font-syne text-white font-bold text-base tracking-tight mb-8 uppercase">
                    SSG<br /><span className="text-[#4166e0]">Admin</span>
                </h2>
                <div className="w-6 h-px bg-[#4166e0] mb-6" />
                {navItems.map((item) => {
                    const isActive = item.exact ? pathname === item.href : pathname.startsWith(item.href);
                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setDrawerOpen(false)}
                            className={`px-3 py-2.5 text-[11px] uppercase tracking-[0.12em] font-medium transition-colors ${
                                isActive
                                    ? 'text-white border-l-2 border-[#4166e0] pl-2.5'
                                    : 'text-white/40 hover:text-white/80 border-l-2 border-transparent pl-2.5'
                            }`}
                        >
                            {item.label}
                        </Link>
                    );
                })}
                <div className="mt-6 border-t border-white/10 pt-4">
                    <button
                        onClick={handleLogout}
                        className="w-full text-left px-3 py-2.5 text-[11px] uppercase tracking-[0.12em] text-white/30 hover:text-red-400 transition-colors border-l-2 border-transparent pl-2.5"
                    >
                        Cerrar sesión
                    </button>
                </div>
            </aside>
            <main className="flex-1 p-4 lg:p-10 print:p-0 overflow-auto">{children}</main>
        </div>
    );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
    return (
        <Suspense>
            <AdminLayoutInner>{children}</AdminLayoutInner>
        </Suspense>
    );
}
