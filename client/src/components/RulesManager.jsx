import React, { useState, useEffect, useMemo } from 'react';
import ChangeSelector from './ChangeSelector';
import { Wand2, Plus, Trash2, Edit2, Save, X, FlaskConical, RefreshCcw, ChevronDown, ChevronRight } from 'lucide-react';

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

export const MATCH_LABELS = { contains: 'contiene', starts: 'inizia con', exact: 'uguale a', regex: 'regex' };

export const emptyRule = () => ({
    pattern: '', match_type: 'contains', direction: 'OUT', amount_min: '', amount_max: '',
    category_id: '', subcategory_id: '', name: '', note: '', priority: 100, enabled: 1
});

// Create a subcategory from a form; returns { id, name } or null
export const promptNewSubcategory = async (category) => {
    if (!category) { alert('Scegli prima una categoria'); return null; }
    const name = (window.prompt(`Nuova sottocategoria di "${category.name}":`) || '').trim();
    if (!name) return null;
    const existing = (category.subcategories || []).find(s => s.name.toLowerCase() === name.toLowerCase());
    if (existing) return existing;
    try { const res = await api(`/api/categories/${category.id}/subcategories`, 'POST', { name }); return { id: res.id, name }; }
    catch (err) { alert(err.message); return null; }
};

export function RuleForm({ initial, categories, rules, onSave, onCancel, parentOptions, onCategoriesChanged }) {
    const [extraSubs, setExtraSubs] = useState([]); // created here, until categories are reloaded
    const [r, setR] = useState({ ...emptyRule(), ...initial });
    const [preview, setPreview] = useState(null);
    const parent = r.parent_id ? rules.find(x => x.id === Number(r.parent_id)) : null;
    const parentDir = parent ? (parent.direction || parent.category_direction) : null;
    const dir = parentDir || r.direction;
    const cats = categories.filter(c => !dir || c.direction === dir);
    // Subcategory list: of the chosen category, or (sub-rule without category) of the main rule's category
    const subCatId = Number(r.category_id) || (parent ? parent.category_id : null);
    const subCat = categories.find(c => c.id === subCatId) || null;
    const subs = [...(subCat?.subcategories || []), ...extraSubs.filter(x => x.category_id === subCatId && !(subCat?.subcategories || []).some(s => s.id === x.id))];
    const hasChildren = r.id && rules.some(x => x.parent_id === r.id);
    // Possible main rules: those offered (matching the draft) or, when editing, any main rule of the same direction
    const mains = (parentOptions && parentOptions.length ? parentOptions : rules.filter(x => !x.parent_id && x.id !== r.id && (!r.direction || (x.direction || x.category_direction) === r.direction)));

    useEffect(() => {
        if (!r.pattern || !r.pattern.trim()) { setPreview(null); return; }
        const t = setTimeout(() => {
            api('/api/rules/preview-match', 'POST', r).then(setPreview).catch(() => setPreview(null));
        }, 400);
        return () => clearTimeout(t);
    }, [r.pattern, r.match_type, r.direction, r.amount_min, r.amount_max, r.category_id, r.parent_id]);

    const set = (k, v) => setR(prev => {
        const next = { ...prev, [k]: v };
        if (k === 'direction') { next.category_id = ''; next.subcategory_id = ''; }
        if (k === 'category_id') next.subcategory_id = '';
        if (k === 'parent_id') { next.subcategory_id = ''; if (v) { const p = rules.find(x => x.id === Number(v)); if (p && Number(next.category_id) === p.category_id) next.category_id = ''; } }
        return next;
    });

    return (
        <div className="stat-card" style={{ padding: '1.25rem', background: 'rgba(255,255,255,0.03)', display: 'flex', flexDirection: 'column', gap: '1rem', borderLeft: parent ? '3px solid var(--accent-purple)' : undefined }}>
            {!hasChildren && (
                <div>
                    <label className="field-label">Tipo di regola</label>
                    <select value={r.parent_id || ''} onChange={e => set('parent_id', e.target.value ? Number(e.target.value) : null)} style={{ maxWidth: '520px' }}>
                        <option value="">Regola principale</option>
                        {mains.map(m => <option key={m.id} value={m.id}>Sottoregola di: {MATCH_LABELS[m.match_type]} "{m.pattern}"{m.category_name ? ` → ${m.category_name}` : ''}</option>)}
                    </select>
                    {parent && <p className="muted" style={{ fontSize: '0.8rem', margin: '0.4rem 0 0' }}>Viene controllata solo sui movimenti che corrispondono a "{parent.pattern}". Cambia solo i campi che compili; gli altri restano quelli della regola principale{parent.category_name ? ` (${parent.category_name}${parent.subcategory_name ? ' › ' + parent.subcategory_name : ''}${parent.name ? ', nome "' + parent.name + '"' : ''})` : ''}.</p>}
                </div>
            )}
            <div className="grid-form">
                <div style={{ gridColumn: 'span 2' }}>
                    <label className="field-label">{parent ? '…e se la descrizione bancaria' : 'Se la descrizione bancaria…'}</label>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <select value={r.match_type} onChange={e => set('match_type', e.target.value)} style={{ maxWidth: '140px' }}>
                            {Object.entries(MATCH_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                        <input value={r.pattern} onChange={e => set('pattern', e.target.value)} placeholder={parent ? 'Es: COMMISSIONI, GAS, LUCE…' : 'Es: ENI STATION, NETFLIX...'} />
                    </div>
                </div>
                {!parent && (
                    <div>
                        <label className="field-label">Direzione</label>
                        <select value={r.direction || ''} onChange={e => set('direction', e.target.value || null)}>
                            <option value="OUT">Uscite</option>
                            <option value="IN">Entrate</option>
                        </select>
                    </div>
                )}
                <div>
                    <label className="field-label">Importo min / max (facoltativi)</label>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <input type="number" step="0.01" value={r.amount_min ?? ''} onChange={e => set('amount_min', e.target.value)} placeholder="min" />
                        <input type="number" step="0.01" value={r.amount_max ?? ''} onChange={e => set('amount_max', e.target.value)} placeholder="max" />
                    </div>
                </div>
            </div>
            <div className="grid-form">
                <div>
                    <label className="field-label">…assegna categoria</label>
                    <select value={r.category_id ?? ''} onChange={e => set('category_id', e.target.value)}>
                        <option value="">{parent ? `(come principale${parent.category_name ? ': ' + parent.category_name : ''})` : '(non cambiare)'}</option>
                        {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                </div>
                <div>
                    <label className="field-label">Sottocategoria</label>
                    <select value={r.subcategory_id ?? ''} disabled={!subCat} title={subCat ? '' : 'Scegli prima una categoria'}
                        onChange={async e => {
                            if (e.target.value !== '__new__') return set('subcategory_id', e.target.value);
                            const created = await promptNewSubcategory(subCat);
                            if (!created) return;
                            setExtraSubs(x => [...x, { ...created, category_id: subCat.id }]);
                            set('subcategory_id', created.id);
                            onCategoriesChanged && onCategoriesChanged();
                        }}>
                        <option value="">{!subCat ? '(scegli prima una categoria)' : parent && !r.category_id ? '(come principale)' : '(nessuna)'}</option>
                        {subs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                        {subCat && <option value="__new__">+ Nuova…</option>}
                    </select>
                </div>
                <div>
                    <label className="field-label">Nome</label>
                    <input value={r.name ?? ''} onChange={e => set('name', e.target.value)} placeholder={parent ? (parent.name ? `(come principale: ${parent.name})` : '(usa la descrizione)') : '(usa la descrizione)'} />
                </div>
                <div>
                    <label className="field-label">Nota</label>
                    <input value={r.note ?? ''} onChange={e => set('note', e.target.value)} placeholder={parent && parent.note ? `(come principale: ${parent.note})` : '(nessuna)'} />
                </div>
                <div>
                    <label className="field-label">Ordine (numero più basso = controllata prima)</label>
                    <input type="number" value={r.priority ?? 100} onChange={e => set('priority', e.target.value)} />
                </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    {preview ? <>Corrisponde a <strong>{preview.count}</strong> movimenti esistenti{parent ? ' (tra quelli della regola principale)' : ''}{preview.sample.length > 0 && <> (es. <em>{(preview.sample[0].raw_description || preview.sample[0].description || '').slice(0, 50)}</em>)</>}</> : 'Scrivi un testo per vedere quanti movimenti corrispondono'}
                </span>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button className="btn btn-secondary" onClick={onCancel}><X size={16} /> Annulla</button>
                    <button className="btn btn-primary" onClick={() => onSave({ ...r, direction: parent ? null : r.direction })} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><Save size={16} /> Salva {parent ? 'sottoregola' : 'regola'}</button>
                </div>
            </div>
        </div>
    );
}

// mode 'full' = global list + tools; 'tools' = only test box and re-apply (used by the per-category screen)
export default function RulesManager({ categories, rules, onChange, draft, clearDraft, mode = 'full', onEditRule, currentCategory, initialTest }) {
    const [editing, setEditing] = useState(null); // 'new' | rule id
    const [newInitial, setNewInitial] = useState(null);
    const [parentOptions, setParentOptions] = useState([]);
    const [expanded, setExpanded] = useState({});
    const [filter, setFilter] = useState('');
    const [test, setTest] = useState({ text: '', direction: 'OUT', amount: '' });
    // Prefill the test box from outside (e.g. "Crea regola" from a movement in the per-category screen)
    useEffect(() => { if (initialTest && initialTest.text) setTest(t => ({ ...t, ...initialTest })); }, [initialTest]);
    const [testResult, setTestResult] = useState(null);
    const [apply, setApply] = useState({ scope: 'all', overwriteManual: false, dateFrom: '', dateTo: '', fields: ['category', 'subcategory', 'name', 'note'] });
    const [applyPreview, setApplyPreview] = useState(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (draft && mode === 'full') {
            const { raw_text, ...fields } = draft;
            const text = raw_text || draft.pattern || '';
            setTest({ text, direction: draft.direction || 'OUT', amount: '' });
            clearDraft && clearDraft();
            // If main rules already match this movement, propose it as a sub-rule of the first one
            api('/api/rules/test', 'POST', { text, direction: draft.direction || 'OUT', amount: 0 }).then(res => {
                const mains = (res.matches || []).filter(m => !m.parent_id);
                setParentOptions(mains);
                const parent = mains.find(m => m.enabled);
                const initial = { ...emptyRule(), ...fields };
                if (parent) {
                    initial.parent_id = parent.id;
                    if (Number(initial.category_id) === parent.category_id) initial.category_id = '';
                    if (initial.name && initial.name === parent.name) initial.name = '';
                    setExpanded(e => ({ ...e, [parent.id]: true }));
                }
                setNewInitial(initial);
                setEditing('new');
            }).catch(() => { setNewInitial({ ...emptyRule(), ...fields }); setEditing('new'); });
        }
    }, [draft]);

    const save = async (r) => {
        try {
            if (editing === 'new') await api('/api/rules', 'POST', r);
            else await api(`/api/rules/${editing}`, 'PUT', r);
            setEditing(null);
            setNewInitial(null);
            setParentOptions([]);
            setApplyPreview(null);
            if (r.parent_id) setExpanded(e => ({ ...e, [r.parent_id]: true }));
            onChange();
        } catch (err) { alert(err.message); }
    };

    const remove = async (rule) => {
        const n = rules.filter(x => x.parent_id === rule.id).length;
        if (!window.confirm(`Eliminare la regola "${rule.pattern}"${n ? ` e le sue ${n} sottoregole` : ''}? I movimenti già classificati non cambiano.`)) return;
        try { await api(`/api/rules/${rule.id}`, 'DELETE'); onChange(); } catch (err) { alert(err.message); }
    };

    const toggle = async (rule) => {
        try { await api(`/api/rules/${rule.id}`, 'PUT', { enabled: !rule.enabled }); onChange(); } catch (err) { alert(err.message); }
    };

    const runTest = async () => {
        try { setTestResult(await api('/api/rules/test', 'POST', test)); } catch (err) { alert(err.message); }
    };

    // dryRun = preview; otherwise apply only the selected ids (and protect the excluded ones if asked)
    const runApply = async (dryRun, ids, protectIds) => {
        setBusy(true);
        try {
            const body = { ...apply, dryRun };
            if (!dryRun) { body.ids = ids; body.protectIds = protectIds || []; }
            if (apply.onlyCategory && currentCategory) body.category = { name: currentCategory.name, direction: currentCategory.direction };
            const res = await api('/api/rules/apply', 'POST', body);
            setApplyPreview(dryRun ? res : null);
            if (!dryRun) { alert(`Aggiornati ${res.changed} movimenti` + (res.protected ? `, ${res.protected} lasciati così` : '') + '.'); onChange(); }
        } catch (err) { alert(err.message); }
        finally { setBusy(false); }
    };

    const childrenOf = (id) => rules.filter(r => r.parent_id === id);
    const hit = (r, f) => [r.pattern, r.name, r.note, r.category_name, r.subcategory_name].some(v => (v || '').toUpperCase().includes(f));
    // Main rules; with a search, also those whose sub-rules match (shown expanded)
    const visible = useMemo(() => {
        const f = filter.trim().toUpperCase();
        return rules.filter(r => !r.parent_id && (!f || hit(r, f) || childrenOf(r.id).some(c => hit(c, f))));
    }, [rules, filter]);
    const isOpen = (r) => expanded[r.id] || (filter.trim() && childrenOf(r.id).some(c => hit(c, filter.trim().toUpperCase())));

    const ruleRow = (r, isChild) => editing === r.id ? (
        <tr key={r.id}><td colSpan={8}>
            <RuleForm initial={{ ...r, direction: r.direction || r.category_direction }} categories={categories} rules={rules} onSave={save} onCancel={() => setEditing(null)} onCategoriesChanged={onChange} />
        </td></tr>
    ) : (
        <tr key={r.id} style={{ opacity: r.enabled ? 1 : 0.55, background: isChild ? 'rgba(129,140,248,0.04)' : undefined }}>
            <td>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', cursor: 'pointer', fontSize: '0.8rem' }} title={r.enabled ? 'Clic per disattivare' : 'Clic per attivare'}>
                    <input type="checkbox" checked={!!r.enabled} onChange={() => toggle(r)} />
                    {!r.enabled && <span className="chip red">off</span>}
                </label>
            </td>
            <td className="muted">{r.priority}</td>
            <td style={{ paddingLeft: isChild ? '2rem' : undefined }}>
                {!isChild && (
                    <button className="btn-icon" onClick={() => setExpanded(e => ({ ...e, [r.id]: !e[r.id] }))} style={{ visibility: childrenOf(r.id).length ? 'visible' : 'hidden' }}>
                        {isOpen(r) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </button>
                )}
                {isChild
                    ? <span className="muted">↳ </span>
                    : <span className={`chip ${(r.direction || r.category_direction) === 'IN' ? 'green' : 'red'}`}>{(r.direction || r.category_direction) === 'IN' ? 'IN' : 'OUT'}</span>}{' '}
                <span className="muted">{MATCH_LABELS[r.match_type]}</span> <strong>{r.pattern}</strong>
                {(r.amount_min != null || r.amount_max != null) && <span className="muted"> · € {r.amount_min ?? '…'}–{r.amount_max ?? '…'}</span>}
                {!isChild && childrenOf(r.id).length > 0 && <span className="chip blue" style={{ marginLeft: '0.4rem' }}>{childrenOf(r.id).length} sottoregole</span>}
            </td>
            <td>{r.category_name || <span className="muted">{isChild ? '=' : '—'}</span>}</td>
            <td>{r.subcategory_name || <span className="muted">{isChild && !r.category_name ? '=' : '—'}</span>}</td>
            <td>{r.name || <span className="muted">{isChild ? '=' : '—'}</span>}</td>
            <td>{r.note || <span className="muted">{isChild ? '=' : '—'}</span>}</td>
            <td style={{ whiteSpace: 'nowrap' }}>
                {!isChild && (
                    <button className="btn-icon" title="Aggiungi sottoregola" onClick={() => { setNewInitial({ ...emptyRule(), parent_id: r.id, direction: r.direction || r.category_direction }); setParentOptions([]); setEditing('new'); setExpanded(e => ({ ...e, [r.id]: true })); }}>
                        <Plus size={14} />
                    </button>
                )}
                <button className="btn-icon" title="Modifica" onClick={() => setEditing(r.id)}><Edit2 size={14} /></button>
                <button className="btn-icon" title="Elimina" onClick={() => remove(r)} style={{ color: 'var(--accent-red)' }}><Trash2 size={14} /></button>
            </td>
        </tr>
    );

    const toggleField = (f) => setApply(a => ({ ...a, fields: a.fields.includes(f) ? a.fields.filter(x => x !== f) : [...a.fields, f] }));

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            {mode === 'full' && (
            <div className="glass-panel" style={{ padding: '2rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <Wand2 size={24} style={{ color: 'var(--accent-purple)' }} />
                        <h2 style={{ margin: 0 }}>Regole di assegnazione</h2>
                    </div>
                    <button className="btn btn-primary" onClick={() => { setNewInitial(emptyRule()); setEditing('new'); }} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Plus size={16} /> Nuova regola
                    </button>
                </div>
                <p style={{ color: 'var(--text-secondary)', marginTop: 0 }}>
                    All'import (e quando riapplichi) ogni movimento usa la <strong>prima</strong> regola <strong>attiva</strong> che corrisponde: vengono controllate in ordine crescente (1 prima di 100).
                    La regola può assegnare categoria, sottocategoria, nome e nota; i campi lasciati vuoti restano invariati.
                    Le <strong>sottoregole</strong> (pulsante +) vengono controllate solo sui movimenti della loro regola principale e cambiano solo i campi che compili:
                    es. "ILLUMIA → Utenze" con sottoregole "COMMISSIONI → Tasse" e "GAS → sottocategoria Gas".
                </p>

                {editing === 'new' && newInitial && <RuleForm key={JSON.stringify(newInitial)} initial={newInitial} categories={categories} rules={rules} parentOptions={parentOptions} onCategoriesChanged={onChange} onSave={save} onCancel={() => { setEditing(null); setNewInitial(null); setParentOptions([]); }} />}

                <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Cerca regole…" style={{ margin: '1rem 0' }} />

                <div className="table-wrap">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>Attiva</th><th title="Ordine di valutazione: il numero più basso viene controllato per primo">Ordine</th><th>Condizione</th><th>Categoria</th><th>Sottocat.</th><th>Nome</th><th>Nota</th><th></th>
                            </tr>
                        </thead>
                        <tbody>
                            {visible.map(r => (
                                <React.Fragment key={r.id}>
                                    {ruleRow(r, false)}
                                    {isOpen(r) && childrenOf(r.id).map(c => ruleRow(c, true))}
                                </React.Fragment>
                            ))}
                            {visible.length === 0 && <tr><td colSpan={8} className="muted">Nessuna regola</td></tr>}
                        </tbody>
                    </table>
                </div>
            </div>
            )}

            <div className="glass-panel" style={{ padding: '2rem' }}>
                <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}><FlaskConical size={20} /> Prova una descrizione</h3>
                <div className="grid-form">
                    <div style={{ gridColumn: 'span 2' }}>
                        <label className="field-label">Descrizione bancaria</label>
                        <input value={test.text} onChange={e => setTest({ ...test, text: e.target.value })} onKeyDown={e => e.key === 'Enter' && runTest()} placeholder="PAGAMENTO POS ENI STATION 1234…" />
                    </div>
                    <div>
                        <label className="field-label">Direzione</label>
                        <select value={test.direction} onChange={e => setTest({ ...test, direction: e.target.value })}>
                            <option value="OUT">Uscita</option><option value="IN">Entrata</option>
                        </select>
                    </div>
                    <div>
                        <label className="field-label">Importo</label>
                        <input type="number" value={test.amount} onChange={e => setTest({ ...test, amount: e.target.value })} />
                    </div>
                    <button className="btn btn-secondary" onClick={runTest}>Prova</button>
                </div>
                {testResult && (
                    <div style={{ marginTop: '1rem', fontSize: '0.9rem', display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
                        <span>Categoria: <strong>{testResult.category}</strong></span>
                        <span>Sottocategoria: <strong>{testResult.subcategory || '—'}</strong></span>
                        <span>Nome: <strong>{testResult.name}</strong></span>
                        <span>Nota: <strong>{testResult.note || '—'}</strong></span>
                        <span className="muted">{testResult.rule ? `Regola: ${MATCH_LABELS[testResult.rule.match_type]} "${testResult.rule.pattern}"` : 'Nessuna regola: categoria predefinita'}</span>
                    </div>
                )}
                {testResult?.matches?.length > 0 && (
                    <div style={{ marginTop: '1rem' }}>
                        <div className="muted" style={{ fontSize: '0.8rem', marginBottom: '0.4rem' }}>Tutte le regole che corrispondono, nell'ordine in cui vengono controllate:</div>
                        <table className="data-table">
                            <tbody>
                                {testResult.matches.map(m => (
                                    <tr key={m.id} style={{ opacity: m.enabled ? 1 : 0.6 }}>
                                        <td style={{ width: '1%' }}>{m.id === testResult.rule_id || m.id === testResult.main_rule_id ? <span className="chip green">{m.parent_id ? 'sottoregola usata' : 'usata'}</span> : !m.enabled ? <span className="chip red">disattivata</span> : <span className="chip">ignorata</span>}</td>
                                        <td className="muted">{m.priority}</td>
                                        <td style={{ paddingLeft: m.parent_id ? '1.5rem' : undefined }}>{m.parent_id ? '↳ ' : ''}{MATCH_LABELS[m.match_type]} <strong>{m.pattern}</strong></td>
                                        <td>{m.category_name || '—'}{m.subcategory_name ? ` › ${m.subcategory_name}` : ''}</td>
                                        <td style={{ textAlign: 'right' }}>
                                            {!m.enabled && <button className="btn btn-secondary btn-sm" onClick={async () => { await toggle(m); runTest(); }}>Attiva</button>}
                                            <button className="btn-icon" title="Modifica" onClick={() => { if (onEditRule) return onEditRule(m); setEditing(m.id); if (m.parent_id) setExpanded(e => ({ ...e, [m.parent_id]: true })); }}><Edit2 size={14} /></button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            <div className="glass-panel" style={{ padding: '2rem' }}>
                <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}><RefreshCcw size={20} /> Aggiorna movimenti esistenti</h3>
                <p style={{ color: 'var(--text-secondary)', marginTop: 0, fontSize: '0.9rem' }}>
                    Riapplica le regole ai movimenti già importati. Prima vedi l'anteprima, poi confermi.
                    I movimenti modificati a mano vengono saltati, a meno che tu non scelga di sovrascriverli.
                </p>
                <div className="grid-form">
                    <div>
                        <label className="field-label">Quali movimenti</label>
                        <select value={apply.scope} onChange={e => setApply({ ...apply, scope: e.target.value })}>
                            <option value="all">Tutti</option>
                            <option value="unmatched">Solo senza regola</option>
                            <option value="period">Periodo</option>
                        </select>
                    </div>
                    {apply.scope === 'period' && <>
                        <div><label className="field-label">Dal</label><input type="date" value={apply.dateFrom} onChange={e => setApply({ ...apply, dateFrom: e.target.value })} /></div>
                        <div><label className="field-label">Al</label><input type="date" value={apply.dateTo} onChange={e => setApply({ ...apply, dateTo: e.target.value })} /></div>
                    </>}
                    {currentCategory && (
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem' }}>
                            <input type="checkbox" checked={!!apply.onlyCategory} onChange={e => setApply({ ...apply, onlyCategory: e.target.checked })} />
                            Solo "{currentCategory.name}"
                        </label>
                    )}
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem' }}>
                        <input type="checkbox" checked={apply.overwriteManual} onChange={e => setApply({ ...apply, overwriteManual: e.target.checked })} />
                        Sovrascrivi anche modifiche manuali
                    </label>
                </div>
                <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', margin: '1rem 0', fontSize: '0.9rem' }}>
                    <span className="muted">Campi da aggiornare:</span>
                    {[['category', 'Categoria'], ['subcategory', 'Sottocategoria'], ['name', 'Nome'], ['note', 'Nota']].map(([k, l]) => (
                        <label key={k} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            <input type="checkbox" checked={apply.fields.includes(k)} onChange={() => toggleField(k)} /> {l}
                        </label>
                    ))}
                </div>
                <div style={{ display: 'flex', gap: '0.75rem' }}>
                    <button className="btn btn-secondary" disabled={busy} onClick={() => runApply(true)}>Anteprima</button>

                </div>
                {applyPreview && (
                    <div style={{ marginTop: '1.5rem' }}>
                        <p className="muted" style={{ fontSize: '0.85rem' }}>Esaminati {applyPreview.examined}, da modificare {applyPreview.changed}. Togli la spunta a quelli da lasciare così (anche a gruppi), poi applica.</p>
                        {applyPreview.changed > 0 && (
                            <ChangeSelector rows={applyPreview.changes} allIds={applyPreview.changeIds} rules={rules} busy={busy}
                                onApply={(ids, prot) => runApply(false, ids, prot)} />
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
