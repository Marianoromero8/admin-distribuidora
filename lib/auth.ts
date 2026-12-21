import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export type Role = 'ADMIN' | 'SELLER' | 'DRIVER' | 'CLIENT';

export interface AuthUser {
    id: string;
    name: string;
    email: string;
    role: Role;
}

/** Roles que pueden entrar al panel. */
export const STAFF_ROLES: Role[] = ['ADMIN', 'SELLER', 'DRIVER'];

export const ROLE_LABELS: Record<string, string> = {
    ADMIN: 'Admin',
    SELLER: 'Vendedor',
    DRIVER: 'Repartidor',
    CLIENT: 'Cliente',
};

export const ROLE_COLORS: Record<string, string> = {
    ADMIN: 'bg-purple-100 text-purple-700',
    SELLER: 'bg-blue-100 text-blue-700',
    DRIVER: 'bg-amber-100 text-amber-700',
    CLIENT: 'bg-gray-100 text-gray-600',
};

/**
 * Menú del panel y quién puede entrar a cada sección. El layout usa esta misma
 * lista para bloquear el acceso por URL directa (no solo para esconder links).
 */
export const NAV_ITEMS: { href: string; label: string; roles: Role[]; exact?: boolean }[] = [
    { href: '/dashboard', label: 'Inicio', roles: ['ADMIN', 'SELLER'], exact: true },
    { href: '/pedidos', label: 'Pedidos', roles: ['ADMIN', 'SELLER'] },
    { href: '/pesables', label: 'Pesables', roles: ['ADMIN'] },
    { href: '/clientes', label: 'Clientes', roles: ['ADMIN', 'SELLER'] },
    { href: '/zonas', label: 'Zonas', roles: ['ADMIN'] },
    { href: '/products', label: 'Productos', roles: ['ADMIN', 'SELLER'] },
    { href: '/stock', label: 'Stock', roles: ['ADMIN'] },
    { href: '/categories', label: 'Categorías', roles: ['ADMIN'] },
    { href: '/brands', label: 'Marcas', roles: ['ADMIN'] },
    { href: '/usuarios', label: 'Usuarios', roles: ['ADMIN'] },
    { href: '/anuncios', label: 'Anuncios', roles: ['ADMIN'] },
    { href: '/punto-fiesta', label: 'Punto Fiesta', roles: ['ADMIN'] },
    { href: '/perfil', label: 'Perfil', roles: ['ADMIN', 'SELLER', 'DRIVER'] },
];

/** Una ruta que no figura en el menú queda solo para ADMIN. */
export function canAccess(role: Role, pathname: string): boolean {
    const item = NAV_ITEMS.find((i) => pathname === i.href || pathname.startsWith(i.href + '/'));
    return item ? item.roles.includes(role) : role === 'ADMIN';
}

/** Primera sección a la que puede entrar el rol (Inicio, o Perfil para el repartidor). */
export function homeFor(role: Role): string {
    return NAV_ITEMS.find((i) => i.roles.includes(role))?.href ?? '/login';
}

const TOKEN_KEY = 'ssg_token';
const USER_KEY = 'ssg_user';
const LAST_ACTIVITY_KEY = 'ssg_last_activity';
const SESSION_EXPIRY_DAYS = 30;

export function saveAuth(token: string, user: AuthUser) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    localStorage.setItem(LAST_ACTIVITY_KEY, Date.now().toString());
}

export function getToken(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(TOKEN_KEY);
}

export function getUser(): AuthUser | null {
    if (typeof window === 'undefined') return null;
    const user = localStorage.getItem(USER_KEY);
    return user ? JSON.parse(user) : null;
}

export function clearAuth() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(LAST_ACTIVITY_KEY);
}

export function isSessionExpired(): boolean {
    if (typeof window === 'undefined') return false;
    const last = localStorage.getItem(LAST_ACTIVITY_KEY);
    if (!last) return true;
    const elapsed = Date.now() - parseInt(last, 10);
    return elapsed > SESSION_EXPIRY_DAYS * 24 * 60 * 60 * 1000;
}

export function updateLastActivity() {
    if (typeof window === 'undefined') return;
    localStorage.setItem(LAST_ACTIVITY_KEY, Date.now().toString());
}

/** Actualiza el usuario guardado (ej. con el rol vigente que devuelve /users/me). */
export function updateStoredUser(user: AuthUser) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function isAdmin(): boolean {
    const user = getUser();
    return user?.role === 'ADMIN';
}

export function useRequireAdmin() {
    const router = useRouter();
    useEffect(() => {
        const user = getUser();
        if (!user || user.role !== 'ADMIN') router.replace(user ? homeFor(user.role) : '/login');
    }, [router]);
}
