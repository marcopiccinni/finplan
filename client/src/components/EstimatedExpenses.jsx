import React, { useState, useEffect } from 'react';
import { PlusCircle, Trash2, Calendar, TrendingUp } from 'lucide-react';

export default function EstimatedExpenses() {
    const [estimates, setEstimates] = useState([]);
    const [categories, setCategories] = useState([]); // Dynamic categories
    const [formData, setFormData] = useState({
        date: new Date().toISOString().split('T')[0],
        amount: '',
        direction: 'OUT',
        category: '',
        subcategory: '',
        description: ''
    });
    const [loading, setLoading] = useState(false);

    const fetchCategories = async () => {
        try {
            const res = await fetch(`/api/categories?_t=${Date.now()}`);
            const data = await res.json();
            setCategories(data);
        } catch (err) { console.error(err); }
    };

    const fetchEstimates = async () => {
        const res = await fetch('/api/estimated');
        const data = await res.json();
        setEstimates(data);
    };

    useEffect(() => {
        fetchEstimates();
        fetchCategories();
    }, []);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            const res = await fetch('/api/estimated', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData)
            });
            if (res.ok) {
                setFormData({ ...formData, amount: '', description: '' });
                fetchEstimates();
            }
        } finally {
            setLoading(false);
        }
    };

    const handleDelete = async (id) => {
        if (!confirm("Rimuovere questa stima?")) return;
        await fetch(`/api/estimated/${id}`, { method: 'DELETE' });
        fetchEstimates();
    };

    return (
        <div style={{ maxWidth: '900px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            {/* Form Section */}
            <div className="glass-panel" style={{ padding: '2rem' }}>
                <h2 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <PlusCircle size={24} /> Aggiungi Spesa/Entrata Stimata
                </h2>
                <form onSubmit={handleSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                    <div>
                        <label>Data Prevista</label>
                        <input type="date" value={formData.date} onChange={e => setFormData({ ...formData, date: e.target.value })} required />
                    </div>
                    <div>
                        <label>Importo (€)</label>
                        <input type="number" step="0.01" value={formData.amount} onChange={e => setFormData({ ...formData, amount: e.target.value })} required />
                    </div>
                    <div>
                        <label>Tipo</label>
                        <select value={formData.direction} onChange={e => setFormData({ ...formData, direction: e.target.value, category: '', subcategory: '' })}>
                            <option value="OUT">Uscita Stimata</option>
                            <option value="IN">Entrata Stimata</option>
                        </select>
                    </div>
                    <div>
                        <label>Categoria</label>
                        <select value={formData.category} onChange={e => setFormData({ ...formData, category: e.target.value, subcategory: '' })}>
                            <option value="">(predefinita)</option>
                            {categories
                                .filter(c => c.direction === formData.direction)
                                .map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                        </select>
                    </div>
                    {(() => {
                        const subs = categories.find(c => c.direction === formData.direction && c.name === formData.category)?.subcategories || [];
                        return subs.length > 0 && (
                            <div>
                                <label>Sottocategoria</label>
                                <select value={formData.subcategory} onChange={e => setFormData({ ...formData, subcategory: e.target.value })}>
                                    <option value="">(nessuna)</option>
                                    {subs.map(sc => <option key={sc.id} value={sc.name}>{sc.name}</option>)}
                                </select>
                            </div>
                        );
                    })()}
                    <div style={{ gridColumn: '1 / -1' }}>
                        <label>Descrizione/Note</label>
                        <input type="text" value={formData.description} onChange={e => setFormData({ ...formData, description: e.target.value })} placeholder="Es: Bonus produzione atteso, Spesa dentista prevista..." />
                    </div>
                    <button type="submit" className="btn btn-primary" style={{ gridColumn: '1 / -1' }} disabled={loading}>
                        {loading ? 'Salvataggio...' : 'Aggiungi Stima'}
                    </button>
                </form>
            </div>

            {/* List Section */}
            <div className="glass-panel" style={{ padding: '0', overflow: 'hidden' }}>
                <div style={{ padding: '1.5rem', borderBottom: '1px solid var(--glass-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <TrendingUp size={24} /> Elenco Previsioni Future
                    </h2>
                    <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Queste voci appariranno tratteggiate nel grafico Overview</span>
                </div>

                <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                            <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--glass-border)', background: 'rgba(255,255,255,0.02)' }}>
                                <th style={{ padding: '1rem' }}>Data Prevista</th>
                                <th style={{ padding: '1rem' }}>Categoria</th>
                                <th style={{ padding: '1rem' }}>Descrizione</th>
                                <th style={{ padding: '1rem' }}>Importo</th>
                                <th style={{ padding: '1rem' }}>Azione</th>
                            </tr>
                        </thead>
                        <tbody>
                            {estimates.map(item => (
                                <tr key={item.id} style={{ borderBottom: '1px solid var(--glass-border)', transition: 'background 0.2s' }}>
                                    <td style={{ padding: '1rem' }}>{item.date}</td>
                                    <td style={{ padding: '1rem' }}>
                                        <span className="badge">{item.category}</span>
                                    </td>
                                    <td style={{ padding: '1rem' }}>{item.description}</td>
                                    <td style={{ padding: '1rem', fontWeight: 'bold', color: item.direction === 'IN' ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                                        {item.direction === 'IN' ? '+' : '-'} € {item.amount.toFixed(2)}
                                    </td>
                                    <td style={{ padding: '1rem' }}>
                                        <button onClick={() => handleDelete(item.id)} className="btn btn-danger" style={{ padding: '0.5rem' }}>
                                            <Trash2 size={16} />
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {estimates.length === 0 && (
                        <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                            Nessuna spesa stimata aggiunta.
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
