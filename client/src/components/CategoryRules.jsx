import React, { useState, useEffect, useMemo } from 'react';
import { Plus, Trash2, Edit2, Save, X, Star, Briefcase, AlertTriangle, Search, SlidersHorizontal, CornerDownRight, Eye } from 'lucide-react';
import { api, MATCH_LABELS, emptyRule, RuleForm, promptNewSubcategory } from './RulesManager';
import RuleMovements from './RuleMovements';
import { CondText } from './Conditions';

// One screen per category: header, subcategories and the rules that lead to it.
// The rules engine stays global (order matters across categories); here we only group the view.

const NONE = 'none'; // pseudo category: rules that set only name/note
const ruleDir = (r) => r.direction || r.category_direction;

export default function CategoryRules({ categories, rules, onChange, draft, clearDraft, onDraftTest, onSelectCategory, setGlobalFilters, focusRule }) {
    const [dir, setDir] = useState('OUT');
    const [selected, setSelected] = useState(null);
    const [search, setSearch] = useState('');
    const [stats, setStats] = useState({});
    const [editing, setEditing] = useState(null); // rule id | 'new'
    const [newInitial, setNewInitial] = useState(null);
    const [parentOptions, setParentOptions] = useState([]);
    const [quick, setQuick] = useState({ match_type: 'contains', pattern: '', name: '', subcategory_id: '', note: '' });
    const [newCatName, setNewCatName] = useState('');
    const [renaming, setRenaming] = useState(null);
    const [newSub, setNewSub] = useState('');
    const [editingSub, setEditingSub] = useState(null);
    const [detail, setDetail] = useState(null); // rule id whose movements are shown

    useEffect(() => {
        api('/api/rules/stats').then(d => setStats(d.rules || {})).catch(() => setStats({}));
    }, [rules]);

    const catsOfDir = categories.filter(c => c.direction === dir);
    const cat = selected === NONE ? null : categories.find(c => c.id === selected) || null;

    // Default selection: first category of the direction
    useEffect(() => {
        if (selected === NONE) return;
        if (!cat || cat.direction !== dir) setSelected(catsOfDir[0]?.id ?? NONE);
    }, [dir, categories]);

    useEffect(() => { onSelectCategory && onSelectCategory(cat); }, [cat?.id]);

    const run = async (fn) => { try { await fn(); await onChange(); } catch (err) { alert(err.message); } };
    const childrenOf = (id) => rules.filter(r => r.parent_id === id);
    const byId = useMemo(() => new Map(rules.map(r => [r.id, r])), [rules]);
    const categoryIdOf = (r) => r.category_id || (r.parent_id ? byId.get(r.parent_id)?.category_id : null) || null;

    // Main rules shown under a category; sub-rules that send movements here from another category
    const mainRulesFor = (catId) => rules.filter(r => !r.parent_id && (catId === NONE ? !r.category_id && ruleDir(r) === dir : r.category_id === catId));
    const incomingFor = (catId) => catId === NONE ? [] : rules.filter(r => r.parent_id && r.category_id === catId && byId.get(r.parent_id)?.category_id !== catId);

    // A rule is "in conflict" when it is enabled and another rule classifies some of its movements
    const conflicts = (r) => r.enabled ? (stats[r.id]?.lostTo || []).filter(l => l.rule_id) : [];
    const hasConflict = (catId) => [...mainRulesFor(catId), ...mainRulesFor(catId).flatMap(m => childrenOf(m.id))].some(r => conflicts(r).length > 0);

    const hit = (text, f) => (text || '').toUpperCase().includes(f);
    const visibleCats = useMemo(() => {
        const f = search.trim().toUpperCase();
        if (!f) return catsOfDir;
        return catsOfDir.filter(c => hit(c.name, f) || c.subcategories.some(s => hit(s.name, f))
            || [...mainRulesFor(c.id), ...mainRulesFor(c.id).flatMap(m => childrenOf(m.id))].some(r => [r.pattern, r.name, r.note].some(v => hit(v, f))));
    }, [search, categories, rules, dir]);

    const goToRule = (ruleId) => {
        const r = byId.get(ruleId);
        if (!r) return;
        const cid = categoryIdOf(r);
        const c = categories.find(x => x.id === cid);
        if (c) { setDir(c.direction); setSelected(c.id); } else { setDir(ruleDir(r) || dir); setSelected(NONE); }
        setEditing(null);
        setDetail(ruleId);
    };

    // Open a rule for editing (from the test box)
    useEffect(() => { if (focusRule) { goToRule(focusRule.id); setEditing(focusRule.id); } }, [focusRule]);

    // "Crea regola" from a movement: open its category; propose a sub-rule if a main rule already matches
    useEffect(() => {
        if (!draft) return;
        const { raw_text, ...fields } = draft;
        const text = raw_text || draft.pattern || '';
        clearDraft && clearDraft();
        onDraftTest && onDraftTest({ text, direction: draft.direction || 'OUT', amount: '' });
        setDir(draft.direction || 'OUT');
        setSelected(draft.category_id ? Number(draft.category_id) : NONE);
        api('/api/rules/test', 'POST', { text, direction: draft.direction || 'OUT', amount: 0 }).then(res => {
            const mains = (res.matches || []).filter(m => !m.parent_id);
            setParentOptions(mains);
            const parent = mains.find(m => m.enabled);
            const initial = { ...emptyRule(), ...fields };
            if (parent) {
                initial.parent_id = parent.id;
                if (Number(initial.category_id) === parent.category_id) initial.category_id = '';
                if (initial.name && initial.name === parent.name) initial.name = '';
                const pc = categories.find(c => c.id === parent.category_id);
                if (pc) setSelected(pc.id);
            }
            setNewInitial(initial);
            setEditing('new');
        }).catch(() => { setNewInitial({ ...emptyRule(), ...fields }); setEditing('new'); });
    }, [draft]);

    const saveRule = (r) => run(async () => {
        if (editing === 'new') await api('/api/rules', 'POST', r);
        else await api(`/api/rules/${editing}`, 'PUT', r);
        setEditing(null); setNewInitial(null); setParentOptions([]);
    });
    const toggle = (r) => run(() => api(`/api/rules/${r.id}`, 'PUT', { enabled: !r.enabled }));
    const remove = (r) => {
        const n = childrenOf(r.id).length;
        if (!window.confirm(`Eliminare la regola "${r.pattern}"${n ? ` e le sue ${n} sottoregole` : ''}? I movimenti già classificati non cambiano.`)) return;
        run(() => api(`/api/rules/${r.id}`, 'DELETE'));
    };

    // "ENI, Q8, TAMOIL" = one condition with several values (any of them)
    const quickValues = () => (quick.match_type === 'regex' ? [quick.pattern.trim()] : quick.pattern.split(',').map(v => v.trim().toUpperCase())).filter(Boolean);
    const quickRule = () => ({
        ...emptyRule(),
        match_type: quick.match_type,
        pattern: quickValues()[0] || '',
        conditions: [{ op: 'or', match_type: quick.match_type, values: quickValues() }],
        direction: cat ? cat.direction : dir,
        category_id: cat ? cat.id : '',
        subcategory_id: quick.subcategory_id,
        name: quick.name,
        note: quick.note
    });
    const addQuick = () => {
        if (!quick.pattern.trim()) return;
        run(async () => {
            await api('/api/rules', 'POST', quickRule());
            setQuick({ match_type: quick.match_type, pattern: '', name: '', subcategory_id: '', note: '' });
        });
    };
    const openAdvanced = () => { setNewInitial(quickRule()); setParentOptions([]); setEditing('new'); };

    // Category actions
    const addCategory = () => newCatName.trim() && run(async () => {
        const res = await api('/api/categories', 'POST', { name: newCatName.trim(), direction: dir });
        setNewCatName(''); setSelected(res.id);
    });
    const resetCategoryFilter = () => setGlobalFilters && setGlobalFilters(prev => ({ ...prev, category: 'Tutte', subcategory: '' }));
    const updateCategory = (body) => run(async () => {
        await api(`/api/categories/${cat.id}`, 'PUT', body);
        if (body.name) { resetCategoryFilter(); setRenaming(null); }
    });
    const deleteCategory = () => {
        const def = categories.find(c => c.direction === cat.direction && c.is_default);
        if (!window.confirm(`Eliminare "${cat.name}"? I movimenti verranno spostati nella categoria predefinita${def ? ` "${def.name}"` : ''} e verranno eliminate anche le sue ${mainRulesFor(cat.id).length} regole.`)) return;
        run(async () => { await api(`/api/categories/${cat.id}`, 'DELETE'); resetCategoryFilter(); setSelected(null); });
    };
    const addSub = () => newSub.trim() && run(async () => { await api(`/api/categories/${cat.id}/subcategories`, 'POST', { name: newSub.trim() }); setNewSub(''); });
    const renameSub = () => editingSub && run(async () => { await api(`/api/subcategories/${editingSub.id}`, 'PUT', { name: editingSub.name }); setEditingSub(null); });
    const deleteSub = (s) => {
        if (!window.confirm(`Eliminare la sottocategoria "${s.name}"? I movimenti resteranno nella categoria senza sottocategoria.`)) return;
        run(() => api(`/api/subcategories/${s.id}`, 'DELETE'));
    };

    const statsLine = (r) => {
        const st = stats[r.id];
        if (!st) return null;
        if (!r.enabled) return <span className="muted" style={{ cursor: 'pointer' }} onClick={() => setDetail(detail === r.id ? null : r.id)}>disattivata · corrisponderebbe a {st.matched}</span>;
        const lost = conflicts(r);
        return (
            <span style={{ fontSize: '0.78rem' }}>
                <span className="muted" style={{ cursor: 'pointer', textDecoration: 'underline dotted' }} onClick={() => setDetail(detail === r.id ? null : r.id)} title="Vedi i movimenti">vince {st.won}</span>
                {lost.map(l => (
                    <span key={l.rule_id}>
                        {' · '}
                        <span onClick={() => goToRule(l.rule_id)} style={{ color: 'var(--accent-yellow, #facc15)', cursor: 'pointer' }} title="Vai alla regola che vince">
                            {l.count} presi da «{l.pattern}»{l.category_name ? ` → ${l.category_name}` : ''}
                        </span>
                    </span>
                ))}
            </span>
        );
    };

    const describe = (r, parent) => {
        const parts = [];
        const otherCat = r.category_name && (parent ? r.category_id !== parent.category_id : r.category_id !== cat?.id);
        if (otherCat) parts.push(<span key="c" className="chip blue">→ {r.category_name}</span>);
        if (r.subcategory_name) parts.push(<span key="s">sottocat. <strong>{r.subcategory_name}</strong></span>);
        if (r.name) parts.push(<span key="n">nome <strong>{r.name}</strong></span>);
        if (r.note) parts.push(<span key="o">nota <em>{r.note}</em></span>);
        if (!parts.length) parts.push(<span key="x" className="muted">{parent ? '(nessun cambiamento)' : 'solo categoria'}</span>);
        return parts.reduce((acc, p, i) => i ? [...acc, <span key={`sep${i}`} className="muted"> · </span>, p] : [p], []);
    };

    const ruleRow = (r, parent = null) => editing === r.id ? (
        <div key={r.id} style={{ margin: '0.5rem 0' }}>
            <RuleForm initial={{ ...r, direction: ruleDir(r) }} categories={categories} rules={rules} onSave={saveRule} onCancel={() => setEditing(null)} onCategoriesChanged={onChange} />
        </div>
    ) : (
        <div key={r.id} style={{
            display: 'flex', alignItems: 'flex-start', gap: '0.6rem', padding: '0.6rem 0.75rem', marginLeft: parent ? '1.75rem' : 0,
            borderBottom: '1px solid rgba(255,255,255,0.05)', opacity: r.enabled ? 1 : 0.55,
            background: parent ? 'rgba(129,140,248,0.04)' : undefined
        }}>
            <input type="checkbox" checked={!!r.enabled} onChange={() => toggle(r)} title={r.enabled ? 'Attiva: clic per disattivare' : 'Disattivata: clic per attivare'} style={{ marginTop: '0.25rem' }} />
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'baseline' }}>
                    {parent && <CornerDownRight size={13} className="muted" />}
                    <span className="muted">{parent ? 'e se' : 'Se'}</span>
                    <CondText rule={r} />
                    {(r.amount_min != null || r.amount_max != null) && <span className="muted">(€ {r.amount_min ?? '…'}–{r.amount_max ?? '…'})</span>}
                    <span className="muted">→</span>
                    {describe(r, parent)}
                </div>
                <div style={{ marginTop: '0.2rem' }}>
                    <span className="muted" style={{ fontSize: '0.75rem' }} title="Ordine di controllo (numero più basso = prima)">#{r.priority} · </span>
                    {statsLine(r)}
                </div>
            </div>
            <div style={{ whiteSpace: 'nowrap' }}>
                {!parent && (
                    <button className="btn-icon" title="Aggiungi sottoregola" onClick={() => { setNewInitial({ ...emptyRule(), parent_id: r.id, direction: ruleDir(r) }); setParentOptions([]); setEditing('new'); }}>
                        <Plus size={14} />
                    </button>
                )}
                <button className="btn-icon" title="Movimenti e cosa cambierebbe" onClick={() => setDetail(detail === r.id ? null : r.id)} style={{ color: detail === r.id ? 'var(--accent-purple)' : undefined }}><Eye size={14} /></button>
                <button className="btn-icon" title="Modifica" onClick={() => setEditing(r.id)}><Edit2 size={14} /></button>
                <button className="btn-icon" title="Elimina" onClick={() => remove(r)} style={{ color: 'var(--accent-red)' }}><Trash2 size={14} /></button>
            </div>
        </div>
    );
    const ruleBlock = (r, parent = null) => (
        <React.Fragment key={r.id}>
            {ruleRow(r, parent)}
            {detail === r.id && editing !== r.id && (
                <RuleMovements ruleId={r.id} onClose={() => setDetail(null)} onGoToRule={goToRule} onApplied={onChange} />
            )}
        </React.Fragment>
    );

    const mains = selected ? mainRulesFor(selected) : [];
    const incoming = selected ? incomingFor(selected) : [];
    const noneCount = mainRulesFor(NONE).length;

    return (
        <div className="cat-rules-grid">
            {/* Left: categories */}
            <div className="glass-panel" style={{ padding: '1rem', alignSelf: 'start' }}>
                <div className="tabs" style={{ marginBottom: '0.75rem' }}>
                    <button className={`tab ${dir === 'OUT' ? 'active' : ''}`} onClick={() => { setDir('OUT'); setSelected(null); }}>Uscite</button>
                    <button className={`tab ${dir === 'IN' ? 'active' : ''}`} onClick={() => { setDir('IN'); setSelected(null); }}>Entrate</button>
                </div>
                <div style={{ position: 'relative', marginBottom: '0.75rem' }}>
                    <Search size={14} style={{ position: 'absolute', left: 10, top: 12, opacity: 0.5 }} />
                    <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Cerca categorie, regole…" style={{ paddingLeft: '2rem' }} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', maxHeight: '60vh', overflowY: 'auto' }}>
                    {visibleCats.map(c => {
                        const n = mainRulesFor(c.id).length;
                        return (
                            <div key={c.id} onClick={() => { setSelected(c.id); setEditing(null); }} style={{
                                display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.5rem 0.6rem', borderRadius: '8px', cursor: 'pointer',
                                background: selected === c.id ? 'rgba(129,140,248,0.15)' : 'transparent'
                            }}>
                                <span style={{ flex: 1, fontWeight: selected === c.id ? 600 : 400 }}>{c.name}</span>
                                {c.is_default ? <Star size={12} style={{ color: '#facc15' }} /> : null}
                                {c.role === 'salary' ? <Briefcase size={12} style={{ color: 'var(--accent-blue)' }} /> : null}
                                {hasConflict(c.id) && <AlertTriangle size={12} style={{ color: '#facc15' }} title="Alcune regole vengono anticipate da altre" />}
                                <span className="muted" style={{ fontSize: '0.72rem' }}>{n}r · {c.tx_count ?? 0}m</span>
                            </div>
                        );
                    })}
                    {!search.trim() && (
                        <div onClick={() => { setSelected(NONE); setEditing(null); }} style={{
                            padding: '0.5rem 0.6rem', borderRadius: '8px', cursor: 'pointer', fontStyle: 'italic', marginTop: '0.4rem',
                            borderTop: '1px solid rgba(255,255,255,0.06)', background: selected === NONE ? 'rgba(129,140,248,0.15)' : 'transparent'
                        }}>
                            <span className="muted">Regole senza categoria ({noneCount})</span>
                        </div>
                    )}
                </div>
                <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.75rem' }}>
                    <input value={newCatName} onChange={e => setNewCatName(e.target.value)} onKeyDown={e => e.key === 'Enter' && addCategory()} placeholder={`Nuova categoria (${dir === 'IN' ? 'entrata' : 'uscita'})`} />
                    <button className="btn btn-secondary" onClick={addCategory} style={{ minWidth: 'auto', padding: '0 0.75rem' }}><Plus size={16} /></button>
                </div>
                <p className="muted" style={{ fontSize: '0.72rem', margin: '0.75rem 0 0' }}>
                    r = regole · m = movimenti · <Star size={10} /> predefinita · <Briefcase size={10} /> stipendio · <AlertTriangle size={10} /> regole anticipate da altre
                </p>
            </div>

            {/* Right: selected category */}
            <div className="glass-panel" style={{ padding: '1.5rem', minWidth: 0 }}>
                {!selected && <p className="muted">Seleziona una categoria</p>}

                {cat && (
                    <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                            {renaming !== null ? (
                                <>
                                    <input value={renaming} onChange={e => setRenaming(e.target.value)} onKeyDown={e => e.key === 'Enter' && updateCategory({ name: renaming })} autoFocus style={{ maxWidth: '260px', fontSize: '1.1rem' }} />
                                    <button className="btn-icon" style={{ color: 'var(--accent-green)' }} onClick={() => updateCategory({ name: renaming })}><Save size={18} /></button>
                                    <button className="btn-icon" onClick={() => setRenaming(null)}><X size={18} /></button>
                                </>
                            ) : (
                                <>
                                    <h2 style={{ margin: 0 }}>{cat.name}</h2>
                                    <button className="btn-icon" title="Rinomina" onClick={() => setRenaming(cat.name)} style={{ opacity: 0.6 }}><Edit2 size={15} /></button>
                                </>
                            )}
                            <span className={`chip ${cat.direction === 'IN' ? 'green' : 'red'}`}>{cat.direction === 'IN' ? 'Entrata' : 'Uscita'}</span>
                            <span className="muted" style={{ fontSize: '0.85rem' }}>{cat.tx_count ?? 0} movimenti</span>
                            <div style={{ marginLeft: 'auto', display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                                {cat.is_default
                                    ? <span className="chip yellow"><Star size={11} /> Predefinita</span>
                                    : <button className="btn btn-secondary btn-sm" onClick={() => updateCategory({ is_default: true })} title="Usata per i movimenti senza regola"><Star size={13} /> Rendi predefinita</button>}
                                {cat.direction === 'IN' && (
                                    <button className={`btn btn-sm ${cat.role === 'salary' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => updateCategory({ role: cat.role === 'salary' ? null : 'salary' })} title="Conta come stipendio nelle medie della Overview">
                                        <Briefcase size={13} /> Stipendio
                                    </button>
                                )}
                                {!cat.is_default && <button className="btn-icon" title="Elimina categoria" onClick={deleteCategory} style={{ color: 'var(--accent-red)' }}><Trash2 size={16} /></button>}
                            </div>
                        </div>

                        <div style={{ background: 'rgba(0,0,0,0.2)', padding: '0.9rem 1rem', borderRadius: '10px', marginBottom: '1.25rem' }}>
                            <div className="field-label" style={{ textTransform: 'uppercase', fontSize: '0.72rem' }}>Sottocategorie</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
                                {cat.subcategories.length === 0 && <span className="muted" style={{ fontSize: '0.85rem', fontStyle: 'italic' }}>Nessuna</span>}
                                {cat.subcategories.map(s => editingSub?.id === s.id ? (
                                    <span key={s.id} style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
                                        <input value={editingSub.name} onChange={e => setEditingSub({ ...editingSub, name: e.target.value })} onKeyDown={e => e.key === 'Enter' && renameSub()} autoFocus className="input-sm" style={{ width: '140px' }} />
                                        <Save size={14} style={{ cursor: 'pointer', color: 'var(--accent-green)' }} onClick={renameSub} />
                                        <X size={14} style={{ cursor: 'pointer' }} onClick={() => setEditingSub(null)} />
                                    </span>
                                ) : (
                                    <span key={s.id} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', background: 'rgba(255,255,255,0.06)', padding: '3px 10px', borderRadius: '6px', fontSize: '0.85rem' }}>
                                        {s.name} <span className="muted" style={{ fontSize: '0.72rem' }}>{s.tx_count ?? 0}</span>
                                        <Edit2 size={11} style={{ cursor: 'pointer', opacity: 0.6 }} onClick={() => setEditingSub({ id: s.id, name: s.name })} />
                                        <Trash2 size={11} style={{ cursor: 'pointer', opacity: 0.6 }} onClick={() => deleteSub(s)} />
                                    </span>
                                ))}
                                <span style={{ display: 'flex', gap: '0.25rem' }}>
                                    <input value={newSub} onChange={e => setNewSub(e.target.value)} onKeyDown={e => e.key === 'Enter' && addSub()} placeholder="+ nuova" className="input-sm" style={{ width: '130px' }} />
                                    {newSub.trim() && <button className="btn btn-secondary btn-sm" onClick={addSub}><Plus size={13} /></button>}
                                </span>
                            </div>
                        </div>
                    </>
                )}

                {selected === NONE && (
                    <>
                        <h2 style={{ marginTop: 0 }}>Regole senza categoria</h2>
                        <p className="muted" style={{ marginTop: 0 }}>Regole che assegnano solo nome o nota, senza cambiare la categoria ({dir === 'IN' ? 'entrate' : 'uscite'}).</p>
                    </>
                )}

                {selected && (
                    <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '1rem', flexWrap: 'wrap' }}>
                            <h3 style={{ margin: '0 0 0.25rem' }}>Regole</h3>
                            <span className="muted" style={{ fontSize: '0.78rem' }}>Tutte le regole sono controllate insieme, in ordine #; vince la prima attiva che corrisponde.</span>
                        </div>

                        {editing === 'new' && newInitial && (
                            <div style={{ margin: '0.75rem 0' }}>
                                <RuleForm key={JSON.stringify(newInitial)} initial={newInitial} categories={categories} rules={rules} parentOptions={parentOptions} onCategoriesChanged={onChange}
                                    onSave={saveRule} onCancel={() => { setEditing(null); setNewInitial(null); setParentOptions([]); }} />
                            </div>
                        )}

                        <div>
                            {mains.length === 0 && <p className="muted" style={{ fontStyle: 'italic' }}>Nessuna regola: aggiungine una qui sotto.</p>}
                            {mains.map(m => (
                                <React.Fragment key={m.id}>
                                    {ruleBlock(m)}
                                    {childrenOf(m.id).map(c => ruleBlock(c, m))}
                                </React.Fragment>
                            ))}
                        </div>

                        {/* Quick add */}
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center', marginTop: '1rem', padding: '0.75rem', background: 'rgba(255,255,255,0.03)', borderRadius: '10px' }}>
                            <span className="muted">Se</span>
                            <select value={quick.match_type} onChange={e => setQuick({ ...quick, match_type: e.target.value })} className="input-sm" style={{ width: 'auto' }}>
                                {Object.entries(MATCH_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                            </select>
                            <input value={quick.pattern} onChange={e => setQuick({ ...quick, pattern: e.target.value })} onKeyDown={e => e.key === 'Enter' && addQuick()} placeholder="testo (es. ENI, Q8)" className="input-sm" style={{ width: '170px' }} title="Più valori separati da virgola: ne basta uno" />
                            <span className="muted">→ nome</span>
                            <input value={quick.name} onChange={e => setQuick({ ...quick, name: e.target.value })} onKeyDown={e => e.key === 'Enter' && addQuick()} placeholder="(descrizione)" className="input-sm" style={{ width: '150px' }} />
                            {cat && (
                                <select value={quick.subcategory_id} className="input-sm" style={{ width: 'auto' }} onChange={async e => {
                                    if (e.target.value !== '__new__') return setQuick({ ...quick, subcategory_id: e.target.value });
                                    const created = await promptNewSubcategory(cat);
                                    if (!created) return;
                                    await onChange();
                                    setQuick(q => ({ ...q, subcategory_id: String(created.id) }));
                                }}>
                                    <option value="">sottocat. —</option>
                                    {cat.subcategories.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                    <option value="__new__">+ Nuova…</option>
                                </select>
                            )}
                            <input value={quick.note} onChange={e => setQuick({ ...quick, note: e.target.value })} onKeyDown={e => e.key === 'Enter' && addQuick()} placeholder="nota" className="input-sm" style={{ width: '110px' }} />
                            <button className="btn btn-primary btn-sm" onClick={addQuick} disabled={!quick.pattern.trim() || (selected === NONE && !quick.name.trim() && !quick.note.trim())}><Plus size={13} /> Aggiungi</button>
                            <button className="btn btn-secondary btn-sm" onClick={openAdvanced} title="Importi, regex, ordine, sottoregola"><SlidersHorizontal size={13} /> Avanzate</button>
                        </div>

                        {incoming.length > 0 && (
                            <div style={{ marginTop: '1.25rem' }}>
                                <div className="muted" style={{ fontSize: '0.8rem', marginBottom: '0.3rem' }}>Arrivano qui anche da sottoregole di altre categorie:</div>
                                {incoming.map(r => {
                                    const p = byId.get(r.parent_id);
                                    return (
                                        <div key={r.id} style={{ fontSize: '0.85rem', padding: '0.3rem 0', opacity: r.enabled ? 1 : 0.55 }}>
                                            <CornerDownRight size={12} className="muted" /> <CondText rule={r} />
                                            <span className="muted"> (da regola «{p?.pattern}»{p?.category_name ? ` in ${p.category_name}` : ''}) </span>
                                            <button className="btn btn-secondary btn-sm" onClick={() => goToRule(p.id)}>Apri</button>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}
