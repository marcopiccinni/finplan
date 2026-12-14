import React, { useEffect, useState } from 'react';
import { Trash2, CheckSquare, Square, RefreshCcw, ArrowUpDown, ArrowUp, ArrowDown, X, Wand2, Users, StickyNote } from 'lucide-react';

export default function Transactions({ direction, title, globalFilters, setGlobalFilters, onCreateRule, onSplit }) {
    const [items, setItems] = useState([]);
    const [categories, setCategories] = useState([]);
    const [selectedIds, setSelectedIds] = useState([]);
    const [sortConfig, setSortConfig] = useState({ key: 'date', direction: 'DESC' });
    const [lastRefresh, setLastRefresh] = useState(Date.now());
    const [batchDescription, setBatchDescription] = useState('');
    const [batchNote, setBatchNote] = useState('');
    const [form, setForm] = useState({
        date: new Date().toISOString().split('T')[0],
        amount: '',
        type: '',
        subcategory: '',
        description: '',
        note: '',
        recurring: false
    });

    // Local advanced filters (not global)
    const [advFilters, setAdvFilters] = useState({
        dateFrom: '',
        dateTo: '',
        tipo: 'Tutte',
        sottocategoria: '',
        nota: '',
        nome: '',
        exactMatch: false,
        descrizione: '',
        amountMin: '',
        amountMax: ''
    });

    // The 'filters' constant and its usage for 'month' are removed as per instruction.
    // The updateFilters function is adjusted to reflect this.
    const updateFilters = (newFilters) => {
        // This function now primarily handles advanced filters locally,
        // as the global 'month' filter is no longer managed here.
        setAdvFilters(f => ({ ...f, ...newFilters }));
        // If setGlobalFilters is still needed for other global filters (e.g., category, search),
        // it would be called here, but the instruction implies month is removed.
        // For now, we assume globalFilters for month is obsolete in this context.
    };

    const fetchCategories = () => {
        fetch('/api/categories')
            .then(res => res.json())
            .then(data => {
                setCategories(data.filter(c => c.direction === direction));
            });
    };

    const fetchItems = (signal = null) => {
        const queryParams = new URLSearchParams();

        // Advanced filters
        if (advFilters.dateFrom) queryParams.set('dateFrom', advFilters.dateFrom);
        if (advFilters.dateTo) queryParams.set('dateTo', advFilters.dateTo);
        if (advFilters.tipo && advFilters.tipo !== 'Tutte') queryParams.set('type', advFilters.tipo);
        if (advFilters.sottocategoria) queryParams.set('subcategory', advFilters.sottocategoria);
        if (advFilters.nota) queryParams.set('note', advFilters.nota.trim());
        if (advFilters.nome) {
            queryParams.set('name', advFilters.nome.trim());
            if (advFilters.exactMatch) queryParams.set('exact', 'true');
        }
        if (advFilters.descrizione) queryParams.set('description', advFilters.descrizione.trim());
        if (advFilters.amountMin) queryParams.set('amountMin', advFilters.amountMin);
        if (advFilters.amountMax) queryParams.set('amountMax', advFilters.amountMax);

        queryParams.set('direction', direction);
        queryParams.set('sortBy', sortConfig.key);
        queryParams.set('sortOrder', sortConfig.direction);
        queryParams.set('_t', lastRefresh);

        fetch(`/api/transactions?${queryParams.toString()}`, { signal })
            .then(res => res.json())
            .then(data => {
                setItems(data);
            })
            .catch(err => {
                if (err.name !== 'AbortError') {
                    console.error('Fetch error:', err);
                }
            });
    };

    useEffect(() => {
        fetchCategories();
    }, [direction]);

    // Sync global filters into local advanced filters
    useEffect(() => {
        if (globalFilters) {
            setAdvFilters(prev => ({
                ...prev,
                // A month coming from Statistiche/Overview becomes a date range
                dateFrom: globalFilters.dateFrom || (globalFilters.month ? `${globalFilters.month}-01` : ''),
                dateTo: globalFilters.dateTo || (globalFilters.month ? new Date(Date.UTC(+globalFilters.month.slice(0, 4), +globalFilters.month.slice(5, 7), 0)).toISOString().slice(0, 10) : ''),
                tipo: globalFilters.category || 'Tutte',
                sottocategoria: globalFilters.subcategory || '',
                nota: '',
                nome: globalFilters.name || globalFilters.search || '',
                exactMatch: globalFilters.exact === true || globalFilters.exact === 'true' || false,
                descrizione: globalFilters.description || '',
                amountMin: globalFilters.amountMin || '',
                amountMax: globalFilters.amountMax || ''
            }));
        }
    }, [globalFilters]);

    useEffect(() => {
        const controller = new AbortController();
        fetchItems(controller.signal);
        return () => controller.abort();
    }, [direction, sortConfig, lastRefresh, advFilters]);

    const handleSort = (key) => {
        let direction = 'DESC';
        if (sortConfig.key === key && sortConfig.direction === 'DESC') {
            direction = 'ASC';
        }
        setSortConfig({ key, direction });
    };

    const getFilteredItems = () => {
        // Now entirely handled by server-side fetching
        return items;
    };

    const filteredItems = getFilteredItems();

    const hasActiveAdvFilters = advFilters.dateFrom || advFilters.dateTo ||
        advFilters.tipo !== 'Tutte' || advFilters.sottocategoria || advFilters.nota || advFilters.nome || advFilters.exactMatch || advFilters.descrizione ||
        advFilters.amountMin !== '' || advFilters.amountMax !== '';

    const resetAdvFilters = () => setAdvFilters({
        dateFrom: '', dateTo: '', tipo: 'Tutte', sottocategoria: '', nota: '', nome: '', exactMatch: false, descrizione: '', amountMin: '', amountMax: ''
    });

    const handleSubmit = (e) => {
        e.preventDefault();
        fetch('/api/transactions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...form, direction })
        }).then(() => {
            fetchItems();
            setForm({ ...form, amount: '', description: '', note: '' });
        });
    };

    const handleDelete = (id) => {
        if (!confirm('Eliminare questa transazione?')) return;
        fetch(`/api/transactions/${id}`, { method: 'DELETE' })
            .then(() => fetchItems());
    };

    const subsFor = (catName) => categories.find(c => c.name === catName)?.subcategories || [];

    // Create a subcategory on the fly (no need to go to Options first). Returns its name or null.
    const createSubcategory = async (catName) => {
        const cat = categories.find(c => c.name === catName);
        if (!cat) { alert('Scegli prima una categoria'); return null; }
        const name = (window.prompt(`Nuova sottocategoria di "${catName}":`) || '').trim();
        if (!name) return null;
        const existing = cat.subcategories.find(sc => sc.name.toLowerCase() === name.toLowerCase());
        if (existing) return existing.name;
        const res = await fetch(`/api/categories/${cat.id}/subcategories`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) { alert(data.error || 'Errore'); return null; }
        fetchCategories();
        return name;
    };
    const NEW_SUB = '__new__';

    const handleUpdate = (id, field, value) => {
        setItems(prev => prev.map(i => {
            if (i.id !== id) return i;
            const next = { ...i, [field]: value };
            if (field === 'type' && !subsFor(value).some(s => s.name === i.subcategory)) next.subcategory = null;
            return next;
        }));

        fetch(`/api/transactions/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ [field]: value })
        }).catch(err => {
            console.error(err);
            fetchItems();
        });
    };

    // Save text fields only when they actually changed (avoids marking rows as manually edited on blur)
    const originalValues = React.useRef({});
    const rememberOriginal = (id, field, value) => { originalValues.current[`${id}:${field}`] = value ?? ''; };
    const saveIfChanged = (id, field, value) => {
        const key = `${id}:${field}`;
        if (key in originalValues.current && originalValues.current[key] === (value ?? '')) return;
        handleUpdate(id, field, value);
    };

    const handleBatch = (updates, message) => {
        if (selectedIds.length === 0) return;
        if (!confirm(message)) return;
        fetch('/api/transactions/batch/update', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids: selectedIds, updates })
        }).then(res => {
            if (res.ok) {
                fetchItems();
                setSelectedIds([]);
                setBatchNote('');
            }
        });
    };

    const selectedCategories = [...new Set(items.filter(i => selectedIds.includes(i.id)).map(i => i.type))];
    const batchSubs = selectedCategories.length === 1 ? subsFor(selectedCategories[0]) : [];

    const createRuleFrom = (item) => {
        const cat = categories.find(c => c.name === item.type);
        const sub = cat?.subcategories.find(s => s.name === item.subcategory);
        onCreateRule && onCreateRule({
            pattern: (item.raw_description || item.description || '').trim().replace(/\s+/g, ' ').slice(0, 40).toUpperCase(),
            match_type: 'contains',
            direction,
            category_id: cat ? cat.id : '',
            subcategory_id: sub ? sub.id : '',
            name: item.description || '',
            note: item.note || '',
            raw_text: item.raw_description || item.description || ''
        });
    };

    const handleBatchUpdate = (category) => {
        if (!category || selectedIds.length === 0) return;
        if (!confirm(`Vuoi assegnare la categoria "${category}" a ${selectedIds.length} transazioni?`)) return;

        fetch('/api/transactions/batch/update', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                ids: selectedIds,
                updates: { type: category }
            })
        }).then(res => {
            if (res.ok) {
                fetchItems();
                setSelectedIds([]);
            }
        });
    };

    const handleBatchDescriptionUpdate = () => {
        if (!batchDescription || selectedIds.length === 0) return;
        if (!confirm(`Vuoi cambiare la descrizione a ${selectedIds.length} transazioni?`)) return;

        fetch('/api/transactions/batch/update', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                ids: selectedIds,
                updates: { description: batchDescription }
            })
        }).then(res => {
            if (res.ok) {
                fetchItems();
                setSelectedIds([]);
                setBatchDescription('');
            }
        });
    };

    const handleSaveAsRecurring = async (item) => {
        // Guess the interval from past movements with the same name (1 = monthly, 2 = bimonthly, 12 = yearly…)
        let detected = {};
        try { detected = await fetch(`/api/recurring/detect?name=${encodeURIComponent(item.description || '')}`).then(r => r.json()); } catch { }
        const guess = detected.found ? detected.interval_months : 1;
        const label = { 1: 'mensile', 2: 'bimestrale', 3: 'trimestrale', 4: 'quadrimestrale', 6: 'semestrale', 12: 'annuale', 24: 'ogni 2 anni' };
        const answer = window.prompt(
            `Salvare "${item.description}" come spesa ricorrente.\nOgni quanti mesi si ripete? (1 = mensile, 2 = bimestrale, 3 = trimestrale, 12 = annuale)\n` +
            (detected.found ? `Dai movimenti sembra ${label[guess] || `ogni ${guess} mesi`}.` : ''), String(guess));
        if (answer === null) return;
        const interval = Math.max(1, parseInt(answer) || 1);
        // With more than one movement, propose the average of the real ones
        const useAverage = detected.found > 1 && window.confirm(`Usare come importo la media dei movimenti reali "${item.description}" (circa € ${Number(detected.amount).toFixed(2)}) invece di € ${item.amount.toFixed(2)} fissi?`);
        const res = await fetch('/api/recurring', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: item.description,
                category: item.type,
                subcategory: item.subcategory || null,
                note: item.note || null,
                amount: item.amount,
                day_of_month: item.date.split('-')[2] || 1,
                description: item.raw_description || '',
                schedule_mode: 'interval',
                interval_months: interval,
                start_month: item.date.slice(0, 7),
                is_average: useAverage,
                average_sources: useAverage ? [item.description] : []
            })
        });
        if (!res.ok) { const d = await res.json().catch(() => ({})); alert(d.error || 'Errore'); return; }
        fetchItems();
    };

    const toggleSelect = (id) => {
        setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    };

    const toggleSelectAll = () => {
        if (selectedIds.length === filteredItems.length && filteredItems.length > 0) {
            setSelectedIds([]);
        } else {
            setSelectedIds(filteredItems.map(i => i.id));
        }
    };

    const renderSortIcon = (key) => {
        if (sortConfig.key !== key) return <ArrowUpDown size={14} style={{ opacity: 0.3, marginLeft: '4px' }} />;
        return sortConfig.direction === 'ASC'
            ? <ArrowUp size={14} style={{ color: 'var(--accent-blue)', marginLeft: '4px' }} />
            : <ArrowDown size={14} style={{ color: 'var(--accent-blue)', marginLeft: '4px' }} />;
    };

    const categoryNames = categories.map(c => c.name);
    const filterOptions = ['Tutte', ...categoryNames];

    const selectStyle = {
        padding: '0.5rem',
        borderRadius: '6px',
        border: '1px solid var(--glass-border)',
        background: '#1a1a1a',
        color: 'white',
        outline: 'none'
    };

    const inputFilterStyle = {
        ...selectStyle,
        padding: '0.4rem 0.6rem',
        fontSize: '0.85rem',
        minWidth: 0
    };

    const HeaderCell = ({ label, sortKey, width }) => (
        <th
            style={{ padding: '1rem', cursor: sortKey ? 'pointer' : 'default', width: width || 'auto' }}
            onClick={() => sortKey && handleSort(sortKey)}
        >
            <div style={{ display: 'flex', alignItems: 'center' }}>
                {label}
                {sortKey && renderSortIcon(sortKey)}
            </div>
        </th>
    );

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>

            {/* Action Bar for Batch Operations */}
            {selectedIds.length > 0 && (
                <div className="glass-panel" style={{
                    padding: '1rem',
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '1rem',
                    background: 'rgba(139, 92, 246, 0.2)',
                    border: '1px solid var(--accent-purple)',
                    position: 'sticky',
                    top: '1rem',
                    zIndex: 10
                }}>
                    <span style={{ fontWeight: 'bold' }}>{selectedIds.length} selezionate</span>
                    <div style={{ flex: 1 }}></div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Rinomina in:</span>
                        <input
                            type="text"
                            placeholder="Nuovo nome..."
                            value={batchDescription}
                            onChange={(e) => setBatchDescription(e.target.value)}
                            style={{ ...selectStyle, padding: '0.25rem 0.5rem', width: '200px' }}
                        />
                        <button
                            onClick={handleBatchDescriptionUpdate}
                            className="btn btn-primary"
                            style={{ padding: '0.25rem 0.75rem', fontSize: '0.875rem' }}
                            disabled={!batchDescription}
                        >
                            Rinomina
                        </button>
                    </div>

                    <div style={{ width: '1px', height: '24px', background: 'var(--glass-border)', margin: '0 0.5rem' }}></div>

                    <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Cambia categoria in:</span>
                    <select
                        onChange={(e) => handleBatchUpdate(e.target.value)}
                        style={{ ...selectStyle, padding: '0.25rem 0.5rem' }}
                        value=""
                    >
                        <option value="" disabled>Seleziona...</option>
                        {categoryNames.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                    {selectedCategories.length === 1 && (
                        <select
                            onChange={async (e) => {
                                let v = e.target.value;
                                if (v === NEW_SUB) { v = await createSubcategory(selectedCategories[0]); if (v === null) return; }
                                handleBatch({ subcategory: v }, `Assegnare la sottocategoria "${v || 'nessuna'}" a ${selectedIds.length} transazioni?`);
                            }}
                            style={{ ...selectStyle, padding: '0.25rem 0.5rem' }}
                            value="__"
                        >
                            <option value="__" disabled>Sottocategoria...</option>
                            <option value="">(nessuna)</option>
                            {batchSubs.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                            <option value={NEW_SUB}>+ Nuova…</option>
                        </select>
                    )}
                    <input
                        type="text"
                        placeholder="Nota..."
                        value={batchNote}
                        onChange={(e) => setBatchNote(e.target.value)}
                        style={{ ...selectStyle, padding: '0.25rem 0.5rem', width: '150px' }}
                    />
                    <button onClick={() => handleBatch({ note: batchNote }, `Impostare la nota su ${selectedIds.length} transazioni?`)} className="btn btn-secondary" style={{ padding: '0.25rem 0.75rem', fontSize: '0.875rem' }}>
                        Nota
                    </button>
                    {onSplit && (
                        <button onClick={() => onSplit(items.filter(i => selectedIds.includes(i.id)))} className="btn btn-secondary" style={{ padding: '0.25rem 0.75rem', fontSize: '0.875rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                            <Users size={14} /> Dividi
                        </button>
                    )}
                    <button onClick={() => setSelectedIds([])} className="btn" style={{ padding: '0.25rem 0.75rem', fontSize: '0.875rem' }}>Deseleziona</button>
                </div>
            )}

            {/* Filters Panel - Always Visible */}
            <div className="glass-panel" style={{ padding: '1.25rem 1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <span style={{ fontWeight: 'bold', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Filtri</span>
                    {hasActiveAdvFilters && (
                        <button
                            onClick={resetAdvFilters}
                            style={{ background: 'none', border: 'none', color: 'var(--accent-red)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.85rem' }}
                        >
                            <X size={14} /> Reset filtri
                        </button>
                    )}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '1rem', alignItems: 'end' }}>

                    {/* Date from */}
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.3rem', fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Data da</label>
                        <input type="date" value={advFilters.dateFrom}
                            onChange={e => setAdvFilters(f => ({ ...f, dateFrom: e.target.value }))}
                            style={inputFilterStyle} />
                    </div>

                    {/* Date to */}
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.3rem', fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Data a</label>
                        <input type="date" value={advFilters.dateTo}
                            onChange={e => setAdvFilters(f => ({ ...f, dateTo: e.target.value }))}
                            style={inputFilterStyle} />
                    </div>

                    {/* Tipo */}
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.3rem', fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Tipo / Categoria</label>
                        <select value={advFilters.tipo}
                            onChange={e => setAdvFilters(f => ({ ...f, tipo: e.target.value, sottocategoria: '' }))}
                            style={inputFilterStyle}>
                            {filterOptions.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                    </div>

                    {/* Sottocategoria */}
                    {subsFor(advFilters.tipo).length > 0 && (
                        <div>
                            <label style={{ display: 'block', marginBottom: '0.3rem', fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Sottocategoria</label>
                            <select value={advFilters.sottocategoria}
                                onChange={e => setAdvFilters(f => ({ ...f, sottocategoria: e.target.value }))}
                                style={inputFilterStyle}>
                                <option value="">Tutte</option>
                                {subsFor(advFilters.tipo).map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                            </select>
                        </div>
                    )}

                    {/* Nota */}
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.3rem', fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Nota</label>
                        <input type="text" placeholder="Cerca nelle note..." value={advFilters.nota}
                            onChange={e => setAdvFilters(f => ({ ...f, nota: e.target.value }))}
                            style={inputFilterStyle} />
                    </div>

                    {/* Nome */}
                    <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
                            <label style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Nome</label>
                            <label style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.3rem', cursor: 'pointer' }}>
                                <input
                                    type="checkbox"
                                    checked={advFilters.exactMatch}
                                    onChange={e => setAdvFilters(f => ({ ...f, exactMatch: e.target.checked }))}
                                    style={{ width: 'auto', margin: 0 }}
                                />
                                Esatto
                            </label>
                        </div>
                        <input type="text" placeholder="Cerca nel nome..." value={advFilters.nome}
                            onChange={e => setAdvFilters(f => ({ ...f, nome: e.target.value }))}
                            style={inputFilterStyle} />
                    </div>

                    {/* Descrizione */}
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.3rem', fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Descrizione</label>
                        <input type="text" placeholder="Cerca nella descrizione..." value={advFilters.descrizione}
                            onChange={e => setAdvFilters(f => ({ ...f, descrizione: e.target.value }))}
                            style={inputFilterStyle} />
                    </div>

                    {/* Amount min */}
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.3rem', fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Importo min (€)</label>
                        <input type="number" step="0.01" placeholder="0.00" value={advFilters.amountMin}
                            onChange={e => setAdvFilters(f => ({ ...f, amountMin: e.target.value }))}
                            style={inputFilterStyle} />
                    </div>

                    {/* Amount max */}
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.3rem', fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Importo max (€)</label>
                        <input type="number" step="0.01" placeholder="9999.99" value={advFilters.amountMax}
                            onChange={e => setAdvFilters(f => ({ ...f, amountMax: e.target.value }))}
                            style={inputFilterStyle} />
                    </div>

                </div>
            </div>

            <div className="glass-panel" style={{ padding: '2rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                    <h2 style={{ margin: 0 }}>{title}</h2>
                    <button
                        onClick={() => setLastRefresh(Date.now())}
                        className="btn"
                        style={{ padding: '0.4rem 0.8rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}
                        title="Ricarica dati dal server"
                    >
                        <RefreshCcw size={14} />
                        Aggiorna
                    </button>
                </div>
                <form onSubmit={handleSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '1rem', alignItems: 'end' }}>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Data</label>
                        <input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} required />
                    </div>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Importo (€)</label>
                        <input type="number" step="0.01" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} required />
                    </div>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Tipo</label>
                        <select value={form.type} onChange={e => setForm({ ...form, type: e.target.value, subcategory: '' })} required style={selectStyle}>
                            <option value="">Seleziona...</option>
                            {categoryNames.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                    </div>
                    {form.type && (
                        <div>
                            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Sottocategoria</label>
                            <select value={form.subcategory} onChange={async e => {
                                let v = e.target.value;
                                if (v === NEW_SUB) { v = await createSubcategory(form.type); if (v === null) return; }
                                setForm(f => ({ ...f, subcategory: v }));
                            }} style={selectStyle}>
                                <option value="">(nessuna)</option>
                                {subsFor(form.type).map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                                {form.subcategory && !subsFor(form.type).some(s => s.name === form.subcategory) && <option value={form.subcategory}>{form.subcategory}</option>}
                                <option value={NEW_SUB}>+ Nuova…</option>
                            </select>
                        </div>
                    )}
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Nome</label>
                        <input type="text" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
                    </div>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Nota</label>
                        <input type="text" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', height: '100%', paddingBottom: '1rem' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                            <input type="checkbox" checked={form.recurring} onChange={e => setForm({ ...form, recurring: e.target.checked })} style={{ width: 'auto' }} />
                            Ricorrente
                        </label>
                    </div>
                    <button type="submit" className="btn btn-primary">Aggiungi</button>
                </form>
            </div>

            <div className="glass-panel" style={{ padding: '0', overflow: 'hidden' }}>
                <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '800px' }}>
                        <thead>
                            <tr style={{ borderBottom: '1px solid var(--glass-border)', color: 'var(--text-secondary)' }}>
                                <th style={{ padding: '1rem', width: '40px' }}>
                                    <div onClick={toggleSelectAll} style={{ cursor: 'pointer' }}>
                                        {selectedIds.length === filteredItems.length && filteredItems.length > 0
                                            ? <CheckSquare size={18} color="var(--accent-purple)" />
                                            : <Square size={18} />}
                                    </div>
                                </th>
                                <HeaderCell label="Data Valuta" sortKey="value_date" />
                                <HeaderCell label="Data Contabile" sortKey="accounting_date" />
                                <HeaderCell label="Tipo" sortKey="type" />
                                <HeaderCell label="Nome" sortKey="description" />
                                <HeaderCell label="Descrizione" sortKey="raw_description" />
                                <HeaderCell label="Importo" sortKey="amount" />
                                <th style={{ padding: '1rem' }}>Azioni</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredItems.map(item => (
                                <tr key={item.id} style={{
                                    borderBottom: '1px solid rgba(255,255,255,0.05)',
                                    background: selectedIds.includes(item.id) ? 'rgba(139, 92, 246, 0.05)' : 'transparent'
                                }}>
                                    <td style={{ padding: '1rem' }}>
                                        <div onClick={() => toggleSelect(item.id)} style={{ cursor: 'pointer' }}>
                                            {selectedIds.includes(item.id)
                                                ? <CheckSquare size={18} color="var(--accent-purple)" />
                                                : <Square size={18} />}
                                        </div>
                                    </td>
                                    {/* Data Valuta */}
                                    <td style={{ padding: '1rem', whiteSpace: 'nowrap', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                                        {item.value_date || item.date}
                                    </td>
                                    {/* Data Contabile */}
                                    <td style={{ padding: '1rem', whiteSpace: 'nowrap', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                                        {item.accounting_date || item.date}
                                    </td>
                                    {/* Tipo */}
                                    <td style={{ padding: '1rem' }}>
                                        <select
                                            value={item.type}
                                            onChange={(e) => handleUpdate(item.id, 'type', e.target.value)}
                                            style={{
                                                ...selectStyle,
                                                padding: '0.25rem 0.5rem',
                                                fontSize: '0.875rem',
                                                maxWidth: '180px',
                                                background: 'rgba(255,255,255,0.1)'
                                            }}
                                        >
                                            {categoryNames.map(c => <option key={c} value={c}>{c}</option>)}
                                        </select>
                                        {(
                                            <select
                                                value={item.subcategory || ''}
                                                onChange={async (e) => {
                                                    let v = e.target.value;
                                                    if (v === NEW_SUB) { v = await createSubcategory(item.type); if (v === null) return; }
                                                    handleUpdate(item.id, 'subcategory', v || null);
                                                }}
                                                style={{ ...selectStyle, padding: '0.2rem 0.5rem', fontSize: '0.78rem', maxWidth: '180px', marginTop: '0.35rem', background: 'rgba(255,255,255,0.05)', display: 'block' }}
                                            >
                                                <option value="">— sottocategoria —</option>
                                                {subsFor(item.type).map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                                                {item.subcategory && !subsFor(item.type).some(s => s.name === item.subcategory) && <option value={item.subcategory}>{item.subcategory}</option>}
                                                <option value={NEW_SUB}>+ Nuova…</option>
                                            </select>
                                        )}
                                    </td>
                                    {/* Nome (editable short description) */}
                                    <td style={{ padding: '1rem', minWidth: '200px' }}>
                                        <textarea
                                            value={item.description}
                                            onChange={(e) => setItems(items.map(i => i.id === item.id ? { ...i, description: e.target.value } : i))}
                                            onFocus={(e) => rememberOriginal(item.id, 'description', e.target.value)}
                                            onBlur={(e) => saveIfChanged(item.id, 'description', e.target.value)}
                                            rows={1}
                                            style={{
                                                background: 'transparent',
                                                border: 'none',
                                                color: 'inherit',
                                                width: '100%',
                                                padding: 0,
                                                fontWeight: '600',
                                                fontSize: '0.95rem',
                                                resize: 'none',
                                                overflow: 'hidden',
                                                minHeight: '1.2em',
                                                whiteSpace: 'normal',
                                                wordBreak: 'break-word',
                                                fontFamily: 'inherit',
                                                cursor: 'text'
                                            }}
                                            onInput={(e) => {
                                                e.target.style.height = 'auto';
                                                e.target.style.height = e.target.scrollHeight + 'px';
                                            }}
                                        />
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', marginTop: '4px' }}>
                                            <StickyNote size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                                            <input
                                                value={item.note || ''}
                                                placeholder="nota…"
                                                onFocus={(e) => rememberOriginal(item.id, 'note', e.target.value)}
                                                onChange={(e) => setItems(items.map(i => i.id === item.id ? { ...i, note: e.target.value } : i))}
                                                onBlur={(e) => saveIfChanged(item.id, 'note', e.target.value)}
                                                style={{ background: 'transparent', border: 'none', padding: 0, fontSize: '0.8rem', color: 'var(--text-secondary)', fontStyle: item.note ? 'normal' : 'italic' }}
                                            />
                                        </div>
                                        {!!item.split_expense_id && (
                                            <span className="chip blue" style={{ marginTop: '4px' }} title="Collegato a spese condivise">
                                                <Users size={11} /> {item.split_event_name || 'Spesa condivisa'}
                                            </span>
                                        )}
                                        {!!item.recurring && (
                                            <span style={{ fontSize: '0.7rem', color: 'var(--accent-purple)', fontWeight: 'bold', textTransform: 'uppercase', display: 'block', marginTop: '4px' }}>
                                                Ricorrente
                                            </span>
                                        )}
                                    </td>
                                    {/* Descrizione (raw / extended) */}
                                    <td style={{ padding: '1rem', minWidth: '280px' }}>
                                        {item.raw_description && (
                                            <div style={{
                                                fontSize: '0.78rem',
                                                color: 'var(--text-secondary)',
                                                lineHeight: '1.4',
                                                background: 'rgba(255,255,255,0.03)',
                                                padding: '6px 8px',
                                                borderRadius: '6px',
                                                borderLeft: '3px solid var(--accent-blue)',
                                                whiteSpace: 'normal',
                                                wordBreak: 'break-word',
                                                fontStyle: 'italic'
                                            }}>
                                                {item.raw_description}
                                            </div>
                                        )}
                                    </td>
                                    {/* Importo */}
                                    <td style={{ padding: '1rem', fontWeight: 'bold', whiteSpace: 'nowrap', color: direction === 'IN' ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                                        € {item.amount.toFixed(2)}
                                    </td>
                                    {/* Azioni */}
                                    <td style={{ padding: '1rem' }}>
                                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                                            {onCreateRule && (
                                                <button onClick={() => createRuleFrom(item)} className="btn" style={{ padding: '0.5rem', background: 'rgba(129, 140, 248, 0.12)', color: 'var(--accent-purple)' }} title="Crea regola da questo movimento">
                                                    <Wand2 size={16} />
                                                </button>
                                            )}
                                            {onSplit && (
                                                <button onClick={() => onSplit([item])} className="btn" style={{ padding: '0.5rem', background: 'rgba(52, 211, 153, 0.1)', color: 'var(--accent-green)' }} title="Dividi con altre persone">
                                                    <Users size={16} />
                                                </button>
                                            )}
                                            {direction === 'OUT' && (
                                                <button onClick={() => handleSaveAsRecurring(item)} className="btn" style={{ padding: '0.5rem', background: 'rgba(56, 189, 248, 0.1)', color: 'var(--accent-blue)' }} title="Salva come Ricorrente">
                                                    <RefreshCcw size={16} />
                                                </button>
                                            )}
                                            <button onClick={() => handleDelete(item.id)} className="btn btn-danger" style={{ padding: '0.5rem' }}>
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {filteredItems.length === 0 && <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Nessuna transazione trovata.</div>}
            </div>
        </div>
    );
}
