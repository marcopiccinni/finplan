import React, { useState, useEffect, useMemo } from 'react';
import { Wand2, Plus, Trash2, Edit2, Save, X, FlaskConical, RefreshCcw } from 'lucide-react';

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

const MATCH_LABELS = { contains: 'contiene', starts: 'inizia con', exact: 'uguale a', regex: 'regex' };

const emptyRule = () => ({
    pattern: '', match_type: 'contains', direction: 'OUT', amount_min: '', amount_max: '',
    category_id: '', subcategory_id: '', name: '', note: '', priority: 100, enabled: 1
});

function RuleForm({ initial, categories, onSave, onCancel }) {
    const [r, setR] = useState({ ...emptyRule(), ...initial });
    const [preview, setPreview] = useState(null);
    const cats = categories.filter(c => !r.direction || c.direction === r.direction);
    const subs = categories.find(c => c.id === Number(r.category_id))?.subcategories || [];

    useEffect(() => {
        if (!r.pattern || !r.pattern.trim()) { setPreview(null); return; }
        const t = setTimeout(() => {
            api('/api/rules/preview-match', 'POST', r).then(setPreview).catch(() => setPreview(null));
        }, 400);
        return () => clearTimeout(t);
    }, [r.pattern, r.match_type, r.direction, r.amount_min, r.amount_max, r.category_id]);

    const set = (k, v) => setR(prev => {
        const next = { ...prev, [k]: v };
        if (k === 'direction') { next.category_id = ''; next.subcategory_id = ''; }
        if (k === 'category_id') next.subcategory_id = '';
        return next;
    });

    return (
        <div className="stat-card" style={{ padding: '1.25rem', background: 'rgba(255,255,255,0.03)', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="grid-form">
                <div style={{ gridColumn: 'span 2' }}>
                    <label className="field-label">Se la descrizione bancaria…</label>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <select value={r.match_type} onChange={e => set('match_type', e.target.value)} style={{ maxWidth: '140px' }}>
                            {Object.entries(MATCH_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                        <input value={r.pattern} onChange={e => set('pattern', e.target.value)} placeholder="Es: ENI STATION, NETFLIX..." />
                    </div>
                </div>
                <div>
                    <label className="field-label">Direzione</label>
                    <select value={r.direction || ''} onChange={e => set('direction', e.target.value || null)}>
                        <option value="OUT">Uscite</option>
                        <option value="IN">Entrate</option>
                    </select>
                </div>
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
                        <option value="">(non cambiare)</option>
                        {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                </div>
                <div>
                    <label className="field-label">Sottocategoria</label>
                    <select value={r.subcategory_id ?? ''} onChange={e => set('subcategory_id', e.target.value)} disabled={!subs.length}>
                        <option value="">(nessuna)</option>
                        {subs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                </div>
                <div>
                    <label className="field-label">Nome</label>
                    <input value={r.name ?? ''} onChange={e => set('name', e.target.value)} placeholder="(usa la descrizione)" />
                </div>
                <div>
                    <label className="field-label">Nota</label>
                    <input value={r.note ?? ''} onChange={e => set('note', e.target.value)} placeholder="(nessuna)" />
                </div>
                <div>
                    <label className="field-label">Ordine (numero più basso = controllata prima)</label>
                    <input type="number" value={r.priority ?? 100} onChange={e => set('priority', e.target.value)} />
                </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    {preview ? <>Corrisponde a <strong>{preview.count}</strong> movimenti esistenti{preview.sample.length > 0 && <> (es. <em>{(preview.sample[0].raw_description || preview.sample[0].description || '').slice(0, 50)}</em>)</>}</> : 'Scrivi un testo per vedere quanti movimenti corrispondono'}
                </span>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button className="btn btn-secondary" onClick={onCancel}><X size={16} /> Annulla</button>
                    <button className="btn btn-primary" onClick={() => onSave(r)} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><Save size={16} /> Salva regola</button>
                </div>
            </div>
        </div>
    );
}

export default function RulesManager({ categories, rules, onChange, draft, clearDraft }) {
    const [editing, setEditing] = useState(null); // 'new' | rule id
    const [newInitial, setNewInitial] = useState(null);
    const [filter, setFilter] = useState('');
    const [test, setTest] = useState({ text: '', direction: 'OUT', amount: '' });
    const [testResult, setTestResult] = useState(null);
    const [apply, setApply] = useState({ scope: 'all', overwriteManual: false, dateFrom: '', dateTo: '', fields: ['category', 'subcategory', 'name', 'note'] });
    const [applyPreview, setApplyPreview] = useState(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (draft) {
            setNewInitial({ ...emptyRule(), ...draft });
            setEditing('new');
            setTest({ text: draft.pattern || '', direction: draft.direction || 'OUT', amount: '' });
            clearDraft && clearDraft();
        }
    }, [draft]);

    const save = async (r) => {
        try {
            if (editing === 'new') await api('/api/rules', 'POST', r);
            else await api(`/api/rules/${editing}`, 'PUT', r);
            setEditing(null);
            setNewInitial(null);
            setApplyPreview(null);
            onChange();
        } catch (err) { alert(err.message); }
    };

    const remove = async (rule) => {
        if (!window.confirm(`Eliminare la regola "${rule.pattern}"? I movimenti già classificati non cambiano.`)) return;
        try { await api(`/api/rules/${rule.id}`, 'DELETE'); onChange(); } catch (err) { alert(err.message); }
    };

    const toggle = async (rule) => {
        try { await api(`/api/rules/${rule.id}`, 'PUT', { enabled: !rule.enabled }); onChange(); } catch (err) { alert(err.message); }
    };

    const runTest = async () => {
        try { setTestResult(await api('/api/rules/test', 'POST', test)); } catch (err) { alert(err.message); }
    };

    const runApply = async (dryRun) => {
        if (!dryRun && !window.confirm(`Aggiornare ${applyPreview?.changed ?? ''} movimenti con le regole attuali?`)) return;
        setBusy(true);
        try {
            const res = await api('/api/rules/apply', 'POST', { ...apply, dryRun });
            setApplyPreview(dryRun ? res : null);
            if (!dryRun) alert(`Aggiornati ${res.changed} movimenti.`);
        } catch (err) { alert(err.message); }
        finally { setBusy(false); }
    };

    const visible = useMemo(() => {
        const f = filter.trim().toUpperCase();
        return rules.filter(r => !f || [r.pattern, r.name, r.note, r.category_name, r.subcategory_name].some(v => (v || '').toUpperCase().includes(f)));
    }, [rules, filter]);

    const toggleField = (f) => setApply(a => ({ ...a, fields: a.fields.includes(f) ? a.fields.filter(x => x !== f) : [...a.fields, f] }));

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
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
                </p>

                {editing === 'new' && <RuleForm initial={newInitial} categories={categories} onSave={save} onCancel={() => { setEditing(null); setNewInitial(null); }} />}

                <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Cerca regole…" style={{ margin: '1rem 0' }} />

                <div className="table-wrap">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>Attiva</th><th title="Ordine di valutazione: il numero più basso viene controllato per primo">Ordine</th><th>Condizione</th><th>Categoria</th><th>Sottocat.</th><th>Nome</th><th>Nota</th><th></th>
                            </tr>
                        </thead>
                        <tbody>
                            {visible.map(r => editing === r.id ? (
                                <tr key={r.id}><td colSpan={8}>
                                    <RuleForm initial={{ ...r, direction: r.direction || r.category_direction }} categories={categories} onSave={save} onCancel={() => setEditing(null)} />
                                </td></tr>
                            ) : (
                                <tr key={r.id} style={{ opacity: r.enabled ? 1 : 0.55 }}>
                                    <td>
                                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', cursor: 'pointer', fontSize: '0.8rem' }} title={r.enabled ? 'Clic per disattivare' : 'Clic per attivare'}>
                                            <input type="checkbox" checked={!!r.enabled} onChange={() => toggle(r)} />
                                            {!r.enabled && <span className="chip red">off</span>}
                                        </label>
                                    </td>
                                    <td className="muted">{r.priority}</td>
                                    <td>
                                        <span className={`chip ${(r.direction || r.category_direction) === 'IN' ? 'green' : 'red'}`}>{(r.direction || r.category_direction) === 'IN' ? 'IN' : 'OUT'}</span>{' '}
                                        <span className="muted">{MATCH_LABELS[r.match_type]}</span> <strong>{r.pattern}</strong>
                                        {(r.amount_min != null || r.amount_max != null) && <span className="muted"> · € {r.amount_min ?? '…'}–{r.amount_max ?? '…'}</span>}
                                    </td>
                                    <td>{r.category_name || <span className="muted">—</span>}</td>
                                    <td>{r.subcategory_name || <span className="muted">—</span>}</td>
                                    <td>{r.name || <span className="muted">—</span>}</td>
                                    <td>{r.note || <span className="muted">—</span>}</td>
                                    <td style={{ whiteSpace: 'nowrap' }}>
                                        <button className="btn-icon" title="Modifica" onClick={() => setEditing(r.id)}><Edit2 size={14} /></button>
                                        <button className="btn-icon" title="Elimina" onClick={() => remove(r)} style={{ color: 'var(--accent-red)' }}><Trash2 size={14} /></button>
                                    </td>
                                </tr>
                            ))}
                            {visible.length === 0 && <tr><td colSpan={8} className="muted">Nessuna regola</td></tr>}
                        </tbody>
                    </table>
                </div>
            </div>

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
                                        <td style={{ width: '1%' }}>{m.id === testResult.rule_id ? <span className="chip green">usata</span> : !m.enabled ? <span className="chip red">disattivata</span> : <span className="chip">ignorata</span>}</td>
                                        <td className="muted">{m.priority}</td>
                                        <td>{MATCH_LABELS[m.match_type]} <strong>{m.pattern}</strong></td>
                                        <td>{m.category_name || '—'}{m.subcategory_name ? ` › ${m.subcategory_name}` : ''}</td>
                                        <td style={{ textAlign: 'right' }}>
                                            {!m.enabled && <button className="btn btn-secondary btn-sm" onClick={async () => { await toggle(m); runTest(); }}>Attiva</button>}
                                            <button className="btn-icon" title="Modifica" onClick={() => setEditing(m.id)}><Edit2 size={14} /></button>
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
                    {applyPreview && applyPreview.changed > 0 && (
                        <button className="btn btn-primary" disabled={busy} onClick={() => runApply(false)}>Applica a {applyPreview.changed} movimenti</button>
                    )}
                </div>
                {applyPreview && (
                    <div style={{ marginTop: '1.5rem' }}>
                        <p className="muted" style={{ fontSize: '0.85rem' }}>Esaminati {applyPreview.examined}, da modificare {applyPreview.changed}{applyPreview.changed > applyPreview.changes.length ? ` (mostrati i primi ${applyPreview.changes.length})` : ''}.</p>
                        <div className="table-wrap" style={{ maxHeight: '400px', overflowY: 'auto' }}>
                            <table className="data-table">
                                <thead><tr><th>Data</th><th className="num">Importo</th><th>Prima</th><th>Dopo</th></tr></thead>
                                <tbody>
                                    {applyPreview.changes.map(c => {
                                        const fmt = (x) => [x.type, x.subcategory, x.description, x.note].filter(Boolean).join(' · ');
                                        return (
                                            <tr key={c.id}>
                                                <td className="muted">{c.date}</td>
                                                <td className="num">€ {c.amount.toFixed(2)}</td>
                                                <td className="muted">{fmt(c.before)}</td>
                                                <td>{fmt(c.after)}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
