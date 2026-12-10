import React, { useState, useEffect } from 'react';
import { Save, Settings as SettingsIcon, Plus, Trash2, Tag, Edit2, X, Star, Briefcase, Wand2 } from 'lucide-react';
import RulesManager from './RulesManager';

const api = async (url, method = 'GET', body) => {
    const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Errore');
    return data;
};

const chip = (bg, color) => ({ fontSize: '0.7rem', padding: '2px 8px', borderRadius: '20px', background: bg, color, whiteSpace: 'nowrap' });

export default function Options({ setGlobalFilters, ruleDraft, clearRuleDraft }) {
    const [settings, setSettings] = useState({ savings_goal: '500', large_expense_threshold: '2000' });
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [savedKey, setSavedKey] = useState(null);
    const [section, setSection] = useState(ruleDraft ? 'rules' : 'categories');

    const [newCatName, setNewCatName] = useState('');
    const [newCatDir, setNewCatDir] = useState('OUT');
    const [newSub, setNewSub] = useState({});
    const [newKeyword, setNewKeyword] = useState({});
    const [editingCatId, setEditingCatId] = useState(null);
    const [editingCatName, setEditingCatName] = useState('');
    const [editingSub, setEditingSub] = useState(null); // { id, name }
    const [rules, setRules] = useState([]);

    const fetchData = async () => {
        try {
            const [s, c, r] = await Promise.all([api('/api/settings'), api('/api/categories'), api('/api/rules')]);
            setSettings(prev => ({ ...prev, ...s }));
            setCategories(c);
            setRules(r);
        } catch (err) {
            console.error('Error fetching data:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchData(); }, []);
    useEffect(() => { if (ruleDraft) setSection('rules'); }, [ruleDraft]);

    const run = async (fn) => {
        try { await fn(); await fetchData(); }
        catch (err) { alert(err.message); }
    };

    const resetCategoryFilter = () => setGlobalFilters && setGlobalFilters(prev => ({ ...prev, category: 'Tutte', subcategory: '' }));

    const handleSaveSetting = (key) => run(async () => {
        await api('/api/settings', 'POST', { key, value: settings[key] ?? '' });
        setSavedKey(key);
        setTimeout(() => setSavedKey(null), 2000);
    });

    const handleAddCategory = () => newCatName.trim() && run(async () => {
        await api('/api/categories', 'POST', { name: newCatName.trim(), direction: newCatDir });
        setNewCatName('');
    });

    const handleDeleteCategory = (cat) => {
        const def = categories.find(c => c.direction === cat.direction && c.is_default);
        if (!window.confirm(`Eliminare "${cat.name}"? I movimenti associati verranno spostati nella categoria predefinita${def ? ` "${def.name}"` : ''}.`)) return;
        run(async () => { await api(`/api/categories/${cat.id}`, 'DELETE'); resetCategoryFilter(); });
    };

    const handleUpdateCategory = (id, body) => run(async () => {
        await api(`/api/categories/${id}`, 'PUT', body);
        if (body.name) { resetCategoryFilter(); setEditingCatId(null); }
    });

    const handleAddSub = (catId) => {
        const name = (newSub[catId] || '').trim();
        if (!name) return;
        run(async () => { await api(`/api/categories/${catId}/subcategories`, 'POST', { name }); setNewSub({ ...newSub, [catId]: '' }); });
    };

    const handleRenameSub = () => editingSub && run(async () => {
        await api(`/api/subcategories/${editingSub.id}`, 'PUT', { name: editingSub.name });
        setEditingSub(null);
    });

    const handleDeleteSub = (sub) => {
        if (!window.confirm(`Eliminare la sottocategoria "${sub.name}"? I movimenti resteranno nella categoria senza sottocategoria.`)) return;
        run(() => api(`/api/subcategories/${sub.id}`, 'DELETE'));
    };

    // Quick rule: "contains" keyword → category (same UX as the old keywords)
    const handleAddKeyword = (cat) => {
        const kw = (newKeyword[cat.id] || '').trim();
        if (!kw) return;
        run(async () => {
            await api('/api/rules', 'POST', { pattern: kw.toUpperCase(), match_type: 'contains', direction: cat.direction, category_id: cat.id });
            setNewKeyword({ ...newKeyword, [cat.id]: '' });
        });
    };

    if (loading) return <div className="glass-panel" style={{ padding: '2rem' }}>Caricamento impostazioni...</div>;

    const settingRow = (key, label, help) => (
        <div className="stat-card" style={{ padding: '1.25rem', background: 'rgba(255,255,255,0.03)' }}>
            <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-secondary)', fontWeight: 500 }}>{label}</label>
            {help && <p style={{ margin: '0 0 0.75rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>{help}</p>}
            <div style={{ display: 'flex', gap: '1rem' }}>
                <input type="number" value={settings[key] ?? ''} onChange={e => setSettings({ ...settings, [key]: e.target.value })} style={{ flex: 1 }} />
                <button onClick={() => handleSaveSetting(key)} className="btn btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Save size={18} /> {savedKey === key ? 'Salvato!' : 'Salva'}
                </button>
            </div>
        </div>
    );

    const tabBtn = (id, label, Icon) => (
        <button key={id} onClick={() => setSection(id)} className={`btn ${section === id ? 'btn-primary' : ''}`}
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: section === id ? undefined : 'rgba(255,255,255,0.06)', color: section === id ? undefined : 'var(--text-primary)' }}>
            <Icon size={16} /> {label}
        </button>
    );

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', paddingBottom: '4rem' }}>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                {tabBtn('categories', 'Categorie', Tag)}
                {tabBtn('rules', 'Regole di assegnazione', Wand2)}
                {tabBtn('platform', 'Impostazioni', SettingsIcon)}
            </div>

            {section === 'platform' && (
                <div className="glass-panel" style={{ padding: '2rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '2rem' }}>
                        <SettingsIcon size={24} style={{ color: 'var(--accent-blue)' }} />
                        <h2 style={{ margin: 0 }}>Impostazioni Piattaforma</h2>
                    </div>
                    <div style={{ maxWidth: '600px', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                        {settingRow('savings_goal', 'Obiettivo di Risparmio Mensile (€)')}
                        {settingRow('large_expense_threshold', 'Soglia spese straordinarie (€)', 'Le uscite pari o sopra questa cifra non entrano nella media delle spese "normali" della Overview.')}
                    </div>
                </div>
            )}

            {section === 'rules' && (
                <RulesManager categories={categories} rules={rules} onChange={fetchData} draft={ruleDraft} clearDraft={clearRuleDraft} />
            )}

            {section === 'categories' && (
                <div className="glass-panel" style={{ padding: '2rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
                        <Tag size={24} style={{ color: 'var(--accent-green)' }} />
                        <h2 style={{ margin: 0 }}>Categorie e Sottocategorie</h2>
                    </div>
                    <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>
                        Le sottocategorie sono facoltative (es. Automobile → GPL, Benzina). <Star size={12} /> = categoria predefinita per i movimenti senza regola;
                        <Briefcase size={12} style={{ marginLeft: 4 }} /> = conta come stipendio nelle medie della Overview.
                        Le keyword sono regole rapide "contiene"; per assegnare anche nome, nota o sottocategoria usa <strong>Regole di assegnazione</strong>.
                    </p>

                    <div style={{ display: 'flex', gap: '1rem', marginBottom: '2.5rem', padding: '1.5rem', background: 'rgba(255,255,255,0.02)', borderRadius: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                        <div style={{ flex: 2, minWidth: '200px' }}>
                            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Nuova Categoria</label>
                            <input value={newCatName} onChange={e => setNewCatName(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleAddCategory()} placeholder="Es: Automobile, Ristoranti..." />
                        </div>
                        <div style={{ flex: 1, minWidth: '120px' }}>
                            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Tipo</label>
                            <select value={newCatDir} onChange={e => setNewCatDir(e.target.value)}>
                                <option value="OUT">Uscita</option>
                                <option value="IN">Entrata</option>
                            </select>
                        </div>
                        <button onClick={handleAddCategory} className="btn btn-primary" style={{ height: '42px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <Plus size={18} /> Aggiungi
                        </button>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 380px), 1fr))', gap: '1.5rem' }}>
                        {categories.map(cat => {
                            const catRules = rules.filter(r => r.category_id === cat.id);
                            const keywordRules = catRules.filter(r => r.match_type === 'contains' && !r.name && !r.note && !r.subcategory_id && r.amount_min == null && r.amount_max == null);
                            const advancedCount = catRules.length - keywordRules.length;
                            return (
                                <div key={cat.id} className="stat-card" style={{ padding: '1.25rem', borderLeft: `4px solid ${cat.direction === 'IN' ? 'var(--accent-green)' : 'var(--accent-red)'}` }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem', gap: '0.5rem' }}>
                                        <div style={{ flex: 1 }}>
                                            {editingCatId === cat.id ? (
                                                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                                                    <input value={editingCatName} onChange={e => setEditingCatName(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleUpdateCategory(cat.id, { name: editingCatName })} style={{ padding: '4px 8px', fontSize: '1rem' }} autoFocus />
                                                    <button onClick={() => handleUpdateCategory(cat.id, { name: editingCatName })} className="btn-icon" style={{ color: 'var(--accent-green)' }} title="Salva"><Save size={18} /></button>
                                                    <button onClick={() => setEditingCatId(null)} className="btn-icon" title="Annulla"><X size={18} /></button>
                                                </div>
                                            ) : (
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                                    <h3 style={{ margin: 0 }}>{cat.name}</h3>
                                                    <button onClick={() => { setEditingCatId(cat.id); setEditingCatName(cat.name); }} className="btn-icon" style={{ opacity: 0.5 }} title="Rinomina"><Edit2 size={14} /></button>
                                                    <span style={chip(cat.direction === 'IN' ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)', cat.direction === 'IN' ? 'var(--accent-green)' : 'var(--accent-red)')}>
                                                        {cat.direction === 'IN' ? 'Entrata' : 'Uscita'}
                                                    </span>
                                                    {cat.is_default ? <span style={chip('rgba(250,204,21,0.12)', '#facc15')}>Predefinita</span> : null}
                                                    {cat.role === 'salary' ? <span style={chip('rgba(56,189,248,0.12)', 'var(--accent-blue)')}>Stipendio</span> : null}
                                                </div>
                                            )}
                                        </div>
                                        <div style={{ display: 'flex', gap: '0.25rem' }}>
                                            {!cat.is_default && (
                                                <button onClick={() => handleUpdateCategory(cat.id, { is_default: true })} className="btn-icon" title="Imposta come predefinita"><Star size={16} /></button>
                                            )}
                                            {cat.direction === 'IN' && (
                                                <button onClick={() => handleUpdateCategory(cat.id, { role: cat.role === 'salary' ? null : 'salary' })} className="btn-icon"
                                                    style={{ color: cat.role === 'salary' ? 'var(--accent-blue)' : undefined }} title={cat.role === 'salary' ? 'Non è stipendio' : 'Conta come stipendio'}>
                                                    <Briefcase size={16} />
                                                </button>
                                            )}
                                            <button onClick={() => handleDeleteCategory(cat)} className="btn-icon" style={{ color: 'var(--accent-red)' }} title="Elimina"><Trash2 size={16} /></button>
                                        </div>
                                    </div>

                                    {/* Subcategories */}
                                    <div style={{ background: 'rgba(0,0,0,0.2)', padding: '1rem', borderRadius: '8px', marginBottom: '0.75rem' }}>
                                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.75rem', textTransform: 'uppercase' }}>Sottocategorie</label>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
                                            {cat.subcategories.length === 0 && <span style={{ fontSize: '0.85rem', fontStyle: 'italic', color: 'var(--text-muted)' }}>Nessuna</span>}
                                            {cat.subcategories.map(sub => (
                                                editingSub?.id === sub.id ? (
                                                    <div key={sub.id} style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
                                                        <input value={editingSub.name} onChange={e => setEditingSub({ ...editingSub, name: e.target.value })} onKeyDown={e => e.key === 'Enter' && handleRenameSub()} style={{ height: '28px', fontSize: '0.85rem', padding: '0 0.5rem', width: '140px' }} autoFocus />
                                                        <Save size={14} style={{ cursor: 'pointer', color: 'var(--accent-green)' }} onClick={handleRenameSub} />
                                                        <X size={14} style={{ cursor: 'pointer' }} onClick={() => setEditingSub(null)} />
                                                    </div>
                                                ) : (
                                                    <div key={sub.id} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'rgba(255,255,255,0.05)', padding: '4px 10px', borderRadius: '6px', fontSize: '0.85rem' }}>
                                                        {sub.name}
                                                        <Edit2 size={11} style={{ cursor: 'pointer', color: 'var(--text-muted)' }} onClick={() => setEditingSub({ id: sub.id, name: sub.name })} />
                                                        <Trash2 size={12} style={{ cursor: 'pointer', color: 'var(--text-muted)' }} onClick={() => handleDeleteSub(sub)} />
                                                    </div>
                                                )
                                            ))}
                                        </div>
                                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                                            <input placeholder="Es: GPL, Benzina..." value={newSub[cat.id] || ''} onChange={e => setNewSub({ ...newSub, [cat.id]: e.target.value })} onKeyDown={e => e.key === 'Enter' && handleAddSub(cat.id)} style={{ height: '32px', fontSize: '0.85rem', padding: '0 0.75rem' }} />
                                            <button onClick={() => handleAddSub(cat.id)} className="btn btn-secondary" style={{ height: '32px', padding: '0 0.75rem', minWidth: 'auto' }}><Plus size={14} /></button>
                                        </div>
                                    </div>

                                    {/* Quick keyword rules */}
                                    <div style={{ background: 'rgba(0,0,0,0.2)', padding: '1rem', borderRadius: '8px' }}>
                                        <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.75rem', textTransform: 'uppercase' }}>
                                            Keyword (regole rapide){advancedCount > 0 && <span style={{ textTransform: 'none', fontWeight: 400 }}> · +{advancedCount} regole avanzate</span>}
                                        </label>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
                                            {keywordRules.length === 0 && <span style={{ fontSize: '0.85rem', fontStyle: 'italic', color: 'var(--text-muted)' }}>Nessuna keyword</span>}
                                            {keywordRules.map(r => (
                                                <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'rgba(255,255,255,0.05)', padding: '4px 10px', borderRadius: '6px', fontSize: '0.85rem', opacity: r.enabled ? 1 : 0.5 }}>
                                                    {r.pattern}
                                                    <Trash2 size={12} style={{ cursor: 'pointer', color: 'var(--text-muted)' }} onClick={() => run(() => api(`/api/rules/${r.id}`, 'DELETE'))} />
                                                </div>
                                            ))}
                                        </div>
                                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                                            <input placeholder="Carburante, Netflix..." value={newKeyword[cat.id] || ''} onChange={e => setNewKeyword({ ...newKeyword, [cat.id]: e.target.value })} onKeyDown={e => e.key === 'Enter' && handleAddKeyword(cat)} style={{ height: '32px', fontSize: '0.85rem', padding: '0 0.75rem' }} />
                                            <button onClick={() => handleAddKeyword(cat)} className="btn btn-secondary" style={{ height: '32px', padding: '0 0.75rem', minWidth: 'auto' }}><Plus size={14} /></button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}
