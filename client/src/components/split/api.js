export const api = async (url, method = 'GET', body) => {
    const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Errore');
    return data;
};

export const eur = (v) => `€ ${(Number(v) || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const today = () => new Date().toISOString().slice(0, 10);

export const personName = (people, id) => people.find(p => p.id === Number(id))?.name || `#${id}`;

export const signedClass = (v) => (v > 0.004 ? 'pos' : v < -0.004 ? 'neg' : 'muted');
