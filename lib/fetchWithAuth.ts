import { getToken, clearAuth } from './auth';

export async function fetchWithAuth(url: string, options: RequestInit = {}) {
    const token = getToken();
    const isFormData = options.body instanceof FormData;

    const res = await fetch(url, {
        ...options,
        headers: {
            ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...options.headers,
        },
    });

    if (!res.ok) {
        if (res.status === 401 && typeof window !== 'undefined') {
            clearAuth();
            window.location.href = '/login';
        }
        const error = await res.json().catch(() => ({ message: 'Request failed' }));
        // status y details (si el backend los manda) quedan disponibles para
        // quien necesite reaccionar a un error puntual (ej. cliente duplicado).
        throw Object.assign(new Error(error.message || 'Request failed'), {
            status: res.status,
            details: error.details,
        });
    }

    return res;
}
