import React, { useEffect, useState } from 'react';
import { RefreshCcw, Plus, Trash2, Edit2, X, Wallet, TrendingDown, CalendarClock, Search } from 'lucide-react';

const MONTH_NAMES = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const monthlyEq = (t) => t.frequency === 'yearly' ? t.amount / 12 : t.amount;
const describeSchedule = (t) => t.frequency === 'yearly'
    ? `Annuale · ${t.day_of_month || 1} ${MONTH_NAMES[(t.month_of_year || 1) - 1]}`
    : `Mensile · giorno ${t.day_of_month || 1}`;

// Frequency / billing month / day fields, plus detection from past movements
function ScheduleFields({ value, onChange, selectStyle, compact }) {
    const [detecting, setDetecting] = useState(false);
    const [hint, setHint] = useState(null);
    const set = (patch) => onChange({ ...value, ...patch });

    const detect = async () => {
        if (!value.name) return setHint('Scrivi prima il nome (come appare nei movimenti)');
        setDetecting(true);
        try {
            const d = await fetch(`/api/recurring/detect?name=${encodeURIComponent(value.name)}`).then(r => r.json());
            if (!d.found) { setHint('Nessun movimento trovato con questo nome'); return; }
            onChange({
                ...value,
                frequency: d.frequency,
                month_of_year: d.month_of_year,
                day_of_month: d.day_of_month,
                amount: value.amount || d.amount,
                min_amount: value.min_amount || (d.min_amount !== d.max_amount ? d.min_amount : ''),
                max_amount: value.max_amount || (d.min_amount !== d.max_amount ? d.max_amount : '')
            });
            setHint(`${d.found} movimenti trovati, ultimo il ${d.last_date}: ${d.frequency === 'yearly' ? `annuale, a ${MONTH_NAMES[d.month_of_year - 1]}` : 'mensile'}, giorno ${d.day_of_month}, circa € ${d.amount.toFixed(2)}`);
        } catch (err) { setHint(err.message); }
        finally { setDetecting(false); }
    };

    const label = { display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem' };
    return (
        <>
            <div>
                {!compact && <label style={label}>Frequenza</label>}
                <select value={value.frequency || 'monthly'} onChange={e => set({ frequency: e.target.value, month_of_year: value.month_of_year || new Date().getMonth() + 1 })} style={selectStyle}>
                    <option value="monthly">Mensile</option>
                    <option value="yearly">Annuale</option>
                </select>
            </div>
            {value.frequency === 'yearly' && (
                <div>
                    {!compact && <label style={label}>Mese di fatturazione</label>}
                    <select value={value.month_of_year || 1} onChange={e => set({ month_of_year: parseInt(e.target.value) })} style={selectStyle}>
                        {MONTH_NAMES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                    </select>
                </div>
            )}
            <div>
                {!compact && <label style={label}>Giorno</label>}
                <input type="number" min="1" max="31" value={value.day_of_month || ''} onChange={e => set({ day_of_month: e.target.value })} placeholder="Giorno" />
            </div>
            <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={detect} disabled={detecting} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                    <Search size={14} /> Rileva dai movimenti
                </button>
                {hint && <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{hint}</span>}
            </div>
        </>
    );
}

export default function RecurringExpenses() {
    const [templates, setTemplates] = useState([]);
    const [categories, setCategories] = useState([]); // Dynamic categories (names)
    const [catObjs, setCatObjs] = useState([]);
    const subsFor = (name) => catObjs.find(c => c.name === name)?.subcategories || [];
    const [loading, setLoading] = useState(true);
    const [editingTemplate, setEditingTemplate] = useState(null);
    const [form, setForm] = useState({
        name: '', category: '', subcategory: '', amount: '', min_amount: '', max_amount: '', day_of_month: '1', description: '', frequency: 'monthly', month_of_year: ''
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
            setForm({ name: '', category: '', subcategory: '', amount: '', min_amount: '', max_amount: '', day_of_month: '1', description: '', frequency: 'monthly', month_of_year: '' });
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

    const monthlyTemplates = templates.filter(t => t.frequency !== 'yearly');
    const yearlyTemplates = templates.filter(t => t.frequency === 'yearly');
    const totalExpected = monthlyTemplates.reduce((acc, t) => acc + t.amount, 0);
    const totalYearly = yearlyTemplates.reduce((acc, t) => acc + t.amount, 0);
    const totalMonthlyEq = templates.reduce((acc, t) => acc + monthlyEq(t), 0);
    // Yearly payments in the next 12 months, in order
    const nowMonth = new Date().getMonth() + 1;
    const upcomingYearly = [...yearlyTemplates].sort((a, b) =>
        ((a.month_of_year - nowMonth + 12) % 12) - ((b.month_of_year - nowMonth + 12) % 12) || (a.day_of_month || 1) - (b.day_of_month || 1));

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
                    <p style={{ margin: '0.5rem 0 0', fontSize: '0.75rem', opacity: 0.7 }}>{monthlyTemplates.length} spese mensili</p>
                </div>
                <div className="glass-panel stat-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Spese Annuali</span>
                        <CalendarClock size={20} style={{ color: 'var(--accent-purple)' }} />
                    </div>
                    <span className="stat-value" style={{ color: 'var(--accent-purple)' }}>€ {totalYearly.toFixed(2)}</span>
                    <p style={{ margin: '0.5rem 0 0', fontSize: '0.75rem', opacity: 0.7 }}>
                        {upcomingYearly.length ? <>Prossima: {upcomingYearly[0].name} a {MONTH_NAMES[upcomingYearly[0].month_of_year - 1]}</> : 'Nessuna spesa annuale'}
                    </p>
                </div>
                <div className="glass-panel stat-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Costo medio mensile</span>
                        <Wallet size={20} style={{ color: 'var(--accent-blue)' }} />
                    </div>
                    <span className="stat-value" style={{ color: 'var(--accent-blue)' }}>€ {totalMonthlyEq.toFixed(2)}</span>
                    <p style={{ margin: '0.5rem 0 0', fontSize: '0.75rem', opacity: 0.7 }}>Mensili + annuali divise per 12</p>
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
                    <ScheduleFields value={form} onChange={setForm} selectStyle={selectStyle} />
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
                            <span style={{ marginLeft: '1rem' }} className={template.frequency === 'yearly' ? 'chip blue' : ''}>{describeSchedule(template)}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: '1.25rem', fontWeight: 'bold' }}>
                                € {template.amount.toFixed(2)}
                                {template.frequency === 'yearly' && <span style={{ fontSize: '0.75rem', fontWeight: 'normal', opacity: 0.7 }}> /anno (≈ € {(template.amount / 12).toFixed(2)}/mese)</span>}
                            </span>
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
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '1rem' }}>
                                <ScheduleFields value={editingTemplate} onChange={setEditingTemplate} selectStyle={selectStyle} compact />
                            </div>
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
