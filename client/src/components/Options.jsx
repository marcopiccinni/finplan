import React, { useState, useEffect } from 'react';
import { Save, Settings as SettingsIcon, Plus, Trash2, Tag, ChevronDown, ChevronUp, AlertCircle, Edit2, X } from 'lucide-react';

export default function Options({ setGlobalFilters }) {
    const [settings, setSettings] = useState({ savings_goal: '500' });
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saved, setSaved] = useState(false);

    // UI State
    const [newCatName, setNewCatName] = useState('');
    const [newCatDir, setNewCatDir] = useState('OUT');
    const [newKeyword, setNewKeyword] = useState({}); // { catId: 'keyword' }

    // Edit State
    const [editingCatId, setEditingCatId] = useState(null);
    const [editingCatName, setEditingCatName] = useState('');

    const fetchData = async () => {
        setLoading(true);
        try {
            const [settingsRes, categoriesRes] = await Promise.all([
                fetch(`/api/settings?_t=${Date.now()}`),
                fetch(`/api/categories?_t=${Date.now()}`)
            ]);
            const settingsData = await settingsRes.json();
            const categoriesData = await categoriesRes.json();
            setSettings(settingsData);
            setCategories(categoriesData);
        } catch (err) {
            console.error('Error fetching data:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, []);

    const handleSaveSetting = (key, value) => {
        fetch('/api/settings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key, value })
        }).then(() => {
            setSaved(true);
            setTimeout(() => setSaved(false), 2000);
        });
    };

    const handleAddCategory = async () => {
        if (!newCatName.trim()) return;
        try {
            await fetch('/api/categories', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: newCatName.trim(), direction: newCatDir })
            });
            setNewCatName('');
            fetchData();
        } catch (err) { console.error(err); }
    };

    const handleDeleteCategory = async (id) => {
        if (!window.confirm('Sei sicuro di voler eliminare questa categoria? Tutti i movimenti associati verranno spostati in "Altro".')) return;
        try {
            const res = await fetch(`/api/categories/${id}`, { method: 'DELETE' });
            if (!res.ok) {
                const errData = await res.json();
                alert(errData.error || 'Errore durante l\'eliminazione');
                return;
            }
            if (setGlobalFilters) {
                setGlobalFilters(prev => ({ ...prev, category: 'Tutte' }));
            }
            fetchData();
        } catch (err) { console.error(err); }
    };

    const handleUpdateCategory = async (id) => {
        if (!editingCatName.trim()) return;
        try {
            const res = await fetch(`/api/categories/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: editingCatName.trim() })
            });
            if (!res.ok) {
                const errData = await res.json();
                alert(errData.error || 'Errore durante l\'aggiornamento');
                return;
            }
            if (setGlobalFilters) {
                setGlobalFilters(prev => ({ ...prev, category: 'Tutte' }));
            }
            setEditingCatId(null);
            fetchData();
        } catch (err) { console.error(err); }
    };

    const handleAddKeyword = async (catId) => {
        const kw = newKeyword[catId];
        if (!kw || !kw.trim()) return;
        try {
            await fetch(`/api/categories/${catId}/keywords`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ keyword: kw.trim() })
            });
            setNewKeyword({ ...newKeyword, [catId]: '' });
            fetchData();
        } catch (err) { console.error(err); }
    };

    const handleDeleteKeyword = async (id) => {
        try {
            await fetch(`/api/category-keywords/${id}`, { method: 'DELETE' });
            fetchData();
        } catch (err) { console.error(err); }
    };

    if (loading) return <div className="glass-panel" style={{ padding: '2rem' }}>Caricamento impostazioni...</div>;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', paddingBottom: '4rem' }}>
            {/* PLATFORM SETTINGS */}
            <div className="glass-panel" style={{ padding: '2rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '2rem' }}>
                    <SettingsIcon size={24} style={{ color: 'var(--accent-blue)' }} />
                    <h2 style={{ margin: 0 }}>Impostazioni Piattaforma</h2>
                </div>

                <div style={{ maxWidth: '600px', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                    <div className="stat-card" style={{ padding: '1.5rem', background: 'rgba(255,255,255,0.03)' }}>
                        <label style={{ display: 'block', marginBottom: '1rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                            Obiettivo di Risparmio Mensile (€)
                        </label>
                        <div style={{ display: 'flex', gap: '1rem' }}>
                            <input
                                type="number"
                                value={settings.savings_goal}
                                onChange={e => setSettings({ ...settings, savings_goal: e.target.value })}
                                style={{ flex: 1 }}
                            />
                            <button
                                onClick={() => handleSaveSetting('savings_goal', settings.savings_goal)}
                                className="btn btn-primary"
                                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
                            >
                                <Save size={18} />
                                {saved ? 'Salvato!' : 'Salva'}
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* CATEGORY MANAGEMENT */}
            <div className="glass-panel" style={{ padding: '2rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.5rem' }}>
                    <Tag size={24} style={{ color: 'var(--accent-green)' }} />
                    <h2 style={{ margin: 0 }}>Gestione Categorie & Keyword</h2>
                </div>

                <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>
                    Definisci le categorie per le tue transazioni e aggiungi delle parole chiave (keyword).
                    Durante l'importazione, se la descrizione contiene una keyword, la categoria verrà assegnata automaticamente.
                </p>

                {/* Add New Category */}
                <div style={{
                    display: 'flex',
                    gap: '1rem',
                    marginBottom: '3rem',
                    padding: '1.5rem',
                    background: 'rgba(255,255,255,0.02)',
                    borderRadius: '12px',
                    alignItems: 'flex-end',
                    flexWrap: 'wrap'
                }}>
                    <div style={{ flex: 2, minWidth: '200px' }}>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Nuova Categoria</label>
                        <input
                            value={newCatName}
                            onChange={e => setNewCatName(e.target.value)}
                            placeholder="Es: Ristoranti, Amazon, Stipendio..."
                        />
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

                {/* Categories List */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(400px, 1fr))', gap: '1.5rem' }}>
                    {categories.map(cat => (
                        <div key={cat.id} className="stat-card" style={{ padding: '1.25rem', borderLeft: `4px solid ${cat.direction === 'IN' ? 'var(--accent-green)' : 'var(--accent-red)'}` }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
                                <div style={{ flex: 1 }}>
                                    {editingCatId === cat.id ? (
                                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                                            <input
                                                value={editingCatName}
                                                onChange={e => setEditingCatName(e.target.value)}
                                                style={{ padding: '4px 8px', fontSize: '1rem' }}
                                                autoFocus
                                            />
                                            <button onClick={() => handleUpdateCategory(cat.id)} className="btn-icon" style={{ color: 'var(--accent-green)' }} title="Salva">
                                                <Save size={18} />
                                            </button>
                                            <button onClick={() => setEditingCatId(null)} className="btn-icon" title="Annulla">
                                                <X size={18} />
                                            </button>
                                        </div>
                                    ) : (
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                            <h3 style={{ margin: 0 }}>{cat.name}</h3>
                                            <button
                                                onClick={() => { setEditingCatId(cat.id); setEditingCatName(cat.name); }}
                                                className="btn-icon"
                                                style={{ opacity: 0.5 }}
                                                title="Modifica nome"
                                            >
                                                <Edit2 size={14} />
                                            </button>
                                            <span style={{
                                                fontSize: '0.7rem',
                                                padding: '2px 8px',
                                                borderRadius: '20px',
                                                background: cat.direction === 'IN' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                                                color: cat.direction === 'IN' ? 'var(--accent-green)' : 'var(--accent-red)'
                                            }}>
                                                {cat.direction === 'IN' ? 'Entrata' : 'Uscita'}
                                            </span>
                                        </div>
                                    )}
                                </div>
                                <button onClick={() => handleDeleteCategory(cat.id)} className="btn-icon" style={{ color: 'var(--accent-red)' }}>
                                    <Trash2 size={16} />
                                </button>
                            </div>

                            {/* Keywords for this category */}
                            <div style={{ background: 'rgba(0,0,0,0.2)', padding: '1rem', borderRadius: '8px' }}>
                                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.75rem', textTransform: 'uppercase' }}>
                                    Keyword Auto-Associazione
                                </label>

                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
                                    {cat.keywords.length === 0 && <span style={{ fontSize: '0.85rem', fontStyle: 'italic', color: 'var(--text-muted)' }}>Nessuna keyword</span>}
                                    {cat.keywords.map(kw => (
                                        <div key={kw.id} style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '0.4rem',
                                            background: 'rgba(255,255,255,0.05)',
                                            padding: '4px 10px',
                                            borderRadius: '6px',
                                            fontSize: '0.85rem'
                                        }}>
                                            {kw.keyword}
                                            <Trash2
                                                size={12}
                                                style={{ cursor: 'pointer', color: 'var(--text-muted)' }}
                                                onClick={() => handleDeleteKeyword(kw.id)}
                                            />
                                        </div>
                                    ))}
                                </div>

                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    <input
                                        size="small"
                                        placeholder="Carburante, Netflix..."
                                        value={newKeyword[cat.id] || ''}
                                        onChange={e => setNewKeyword({ ...newKeyword, [cat.id]: e.target.value })}
                                        onKeyDown={e => e.key === 'Enter' && handleAddKeyword(cat.id)}
                                        style={{ height: '32px', fontSize: '0.85rem', padding: '0 0.75rem' }}
                                    />
                                    <button
                                        onClick={() => handleAddKeyword(cat.id)}
                                        className="btn btn-secondary"
                                        style={{ height: '32px', padding: '0 0.75rem', minWidth: 'auto' }}
                                    >
                                        <Plus size={14} />
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '1rem', background: 'rgba(52, 211, 235, 0.05)', borderRadius: '12px', border: '1px solid rgba(52, 211, 235, 0.1)' }}>
                <AlertCircle size={20} style={{ color: 'var(--accent-blue)' }} />
                <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                    <strong>Tip:</strong> Le keyword non sono case-sensitive. Se una descrizione contiene la parola (es: "ZOOPLUS"), verrà associata automaticamente alla categoria scelta.
                </p>
            </div>
        </div>
    );
}
