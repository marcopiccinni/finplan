import React, { useEffect, useState } from 'react';
import { RefreshCcw, Plus, Trash2, Edit2, X, Wallet, TrendingDown } from 'lucide-react';

export default function RecurringExpenses() {
    const [templates, setTemplates] = useState([]);
    const [categories, setCategories] = useState([]); // Dynamic categories (names)
    const [catObjs, setCatObjs] = useState([]);
    const subsFor = (name) => catObjs.find(c => c.name === name)?.subcategories || [];
    const [loading, setLoading] = useState(true);
    const [editingTemplate, setEditingTemplate] = useState(null);
    const [form, setForm] = useState({
        name: '', category: '', subcategory: '', amount: '', min_amount: '', max_amount: '', day_of_month: '1', description: ''
    });

    const fetchData = () => {
        setLoading(true);
        Promise.all([
            fetch('/api/recurring').then(res => res.json()),
            fetch(`/api/categories?_t=${Date.now()}`).then(res => res.json())
        ]).then(([templatesData, catsData]) => {
            setTemplates(templatesData);
            const outCats = catsData.filter(c => c.direction === 'OUT');
            setCatObjs(outCats);
            setCategories(outCats.map(c => c.name));
            setLoading(false);
        }).catch(err => {
            console.error(err);
            setLoading(false);
        });
    };

    useEffect(() => { fetchData(); }, []);

    const handleSubmit = (e) => {
        e.preventDefault();
        fetch('/api/recurring', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(form)
        }).then(() => {
            fetchData();
            setForm({ name: '', category: '', subcategory: '', amount: '', min_amount: '', max_amount: '', day_of_month: '1', description: '' });
        });
    };

    const handleEditSubmit = (e) => {
        e.preventDefault();
        fetch(`/api/recurring/${editingTemplate.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(editingTemplate)
        }).then(() => {
            setEditingTemplate(null);
            fetchData();
        });
    };

    const deleteTemplate = (id) => {
        if (window.confirm('Eliminare questa spesa ricorrente?')) {
            fetch(`/api/recurring/${id}`, { method: 'DELETE' }).then(fetchData);
        }
    };

    const totalExpected = templates.reduce((acc, t) => acc + t.amount, 0);

    if (loading) return <div className="glass-panel" style={{ padding: '2rem' }}>Caricamento...</div>;

    const selectStyle = {
        padding: '0.5rem',
        borderRadius: '6px',
        border: '1px solid var(--glass-border)',
        background: '#1a1a1a',
        color: 'white',
        outline: 'none',
        width: '100%'
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem' }}>
                <div className="glass-panel stat-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Spese Fisse Mensili (Stimate)</span>
                        <TrendingDown size={20} style={{ color: 'var(--accent-red)' }} />
                    </div>
                    <span className="stat-value" style={{ color: 'var(--accent-red)' }}>€ {totalExpected.toFixed(2)}</span>
                    <p style={{ margin: '0.5rem 0 0', fontSize: '0.75rem', opacity: 0.7 }}>Totale basato sui template attivi</p>
                </div>
            </div>

            <div className="glass-panel" style={{ padding: '2rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.5rem' }}>
                    <Plus size={20} style={{ color: 'var(--accent-blue)' }} />
                    <h3 style={{ margin: 0 }}>Aggiungi Spesa Ricorrente</h3>
                </div>
                <form onSubmit={handleSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', alignItems: 'end' }}>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem' }}>Nome (es. Affitto)</label>
                        <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
                    </div>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem' }}>Categoria</label>
                        <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value, subcategory: '' })} required style={selectStyle}>
                            <option value="">Seleziona...</option>
                            {categories.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                    </div>
                    {subsFor(form.category).length > 0 && (
                        <div>
                            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem' }}>Sottocategoria</label>
                            <select value={form.subcategory} onChange={e => setForm({ ...form, subcategory: e.target.value })} style={selectStyle}>
                                <option value="">(nessuna)</option>
                                {subsFor(form.category).map(sc => <option key={sc.id} value={sc.name}>{sc.name}</option>)}
                            </select>
                        </div>
                    )}
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem' }}>Importo Atteso (€)</label>
                        <input type="number" step="0.01" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} required />
                    </div>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem' }}>Min (€, opz)</label>
                        <input type="number" step="0.01" value={form.min_amount} onChange={e => setForm({ ...form, min_amount: e.target.value })} />
                    </div>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem' }}>Max (€, opz)</label>
                        <input type="number" step="0.01" value={form.max_amount} onChange={e => setForm({ ...form, max_amount: e.target.value })} />
                    </div>
                    <button type="submit" className="btn btn-primary" style={{ height: '42px' }}>Aggiungi</button>
                </form>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem' }}>
                {templates.map(template => (
                    <div key={template.id} className="glass-panel" style={{ padding: '1.5rem', position: 'relative' }}>
                        <div style={{ position: 'absolute', top: '1rem', right: '1rem', display: 'flex', gap: '0.5rem' }}>
                            <button onClick={() => setEditingTemplate(template)} style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                                <Edit2 size={16} />
                            </button>
                            <button onClick={() => deleteTemplate(template.id)} style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                                <Trash2 size={16} />
                            </button>
                        </div>
                        <h4 style={{ margin: '0 0 0.5rem 0' }}>{template.name}</h4>
                        <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                            <span className="badge">{template.category}{template.subcategory ? ` › ${template.subcategory}` : ''}</span>
                            {template.day_of_month && <span style={{ marginLeft: '1rem' }}>Giorno del mese: {template.day_of_month}</span>}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: '1.25rem', fontWeight: 'bold' }}>€ {template.amount.toFixed(2)}</span>
                            {(template.min_amount || template.max_amount) && (
                                <span style={{ fontSize: '0.85rem', opacity: 0.7 }}>
                                    Range: {template.min_amount ? `€${template.min_amount}` : '?'} - {template.max_amount ? `€${template.max_amount}` : '?'}
                                </span>
                            )}
                        </div>
                    </div>
                ))}
            </div>

            {editingTemplate && (
                <div style={{
                    position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
                    background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(8px)',
                    display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000
                }}>
                    <div className="glass-panel" style={{ width: '90%', maxWidth: '500px', padding: '2rem', position: 'relative' }}>
                        <button onClick={() => setEditingTemplate(null)} style={{ position: 'absolute', top: '1rem', right: '1rem', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                            <X size={20} />
                        </button>
                        <h3 style={{ margin: '0 0 1.5rem 0' }}>Modifica Spesa Ricorrente</h3>
                        <form onSubmit={handleEditSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
                            <input value={editingTemplate.name} onChange={e => setEditingTemplate({ ...editingTemplate, name: e.target.value })} placeholder="Nome" required />
                            <select value={editingTemplate.category} onChange={e => setEditingTemplate({ ...editingTemplate, category: e.target.value, subcategory: '' })} style={selectStyle} required>
                                {categories.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                            {subsFor(editingTemplate.category).length > 0 && (
                                <select value={editingTemplate.subcategory || ''} onChange={e => setEditingTemplate({ ...editingTemplate, subcategory: e.target.value })} style={selectStyle}>
                                    <option value="">(nessuna sottocategoria)</option>
                                    {subsFor(editingTemplate.category).map(sc => <option key={sc.id} value={sc.name}>{sc.name}</option>)}
                                </select>
                            )}
                            <input type="number" step="0.01" value={editingTemplate.amount} onChange={e => setEditingTemplate({ ...editingTemplate, amount: e.target.value })} placeholder="Importo Atteso" required />
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                <input type="number" step="0.01" value={editingTemplate.min_amount || ''} onChange={e => setEditingTemplate({ ...editingTemplate, min_amount: e.target.value })} placeholder="Min" />
                                <input type="number" step="0.01" value={editingTemplate.max_amount || ''} onChange={e => setEditingTemplate({ ...editingTemplate, max_amount: e.target.value })} placeholder="Max" />
                            </div>
                            <button type="submit" className="btn btn-primary">Salva Modifiche</button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
