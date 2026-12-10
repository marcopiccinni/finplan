import React, { useEffect, useMemo, useState } from 'react';
import { X, Save, Link2, Unlink } from 'lucide-react';
import { api, eur, today } from './api';

const MODES = [
    { id: 'equal', label: 'Parti uguali', help: 'Spunta chi partecipa: il totale è diviso in parti uguali.' },
    { id: 'weights', label: 'Quote', help: 'Ognuno ha un numero di quote (es. una coppia = 2).' },
    { id: 'exact', label: 'Importi esatti', help: 'Indichi quanto spetta a ciascuno: la somma deve fare il totale.' },
    { id: 'percent', label: 'Percentuali', help: 'Ognuno paga una percentuale: la somma deve fare 100%.' },
    { id: 'advanced', label: 'Misto', help: 'Prima si tolgono gli importi esatti, poi le percentuali sul resto, poi quello che avanza si divide a quote tra chi è "nelle quote". Es: uno paga il bere (importo esatto) e resta nelle quote, oppure mette una cifra ed esce dalle quote.' }
];

const detectMode = (shares) => {
    if (!shares.length) return 'equal';
    const hasFixed = shares.some(s => s.fixed_amount != null);
    const hasPct = shares.some(s => s.percent != null);
    const hasW = shares.some(s => s.weight != null && Number(s.weight) !== 1);
    const allPool = shares.every(s => s.in_pool);
    const nonePool = shares.every(s => !s.in_pool);
    if (!hasFixed && !hasPct && allPool) return hasW ? 'weights' : 'equal';
    if (hasFixed && !hasPct && nonePool && shares.every(s => s.fixed_amount != null)) return 'exact';
    if (hasPct && !hasFixed && nonePool && shares.every(s => s.percent != null)) return 'percent';
    return 'advanced';
};

const emptyRow = (pid) => ({ person_id: pid, included: false, fixed_amount: '', percent: '', weight: '', in_pool: true });

/**
 * props: expense (existing or null), eventId (number | 'none'), participants, allPeople, me, onClose, onSaved
 */
export default function ExpenseEditor({ expense, eventId, participants, allPeople, me, onClose, onSaved }) {
    const isNew = !expense?.id;
    const [form, setForm] = useState({
        description: expense?.description || '',
        date: expense?.date || today(),
        total: expense?.total ?? '',
        note: expense?.note || '',
        transaction_id: expense?.transaction_id || null
    });
    const [extraPeople, setExtraPeople] = useState([]);
    const people = useMemo(() => {
        const ids = new Set([...participants.map(p => p.id), ...extraPeople,
            ...(expense?.shares || []).map(s => s.person_id), ...(expense?.payers || []).map(p => p.person_id)]);
        if (me) ids.add(me.id);
        return allPeople.filter(p => ids.has(p.id)).sort((a, b) => b.is_me - a.is_me || a.name.localeCompare(b.name));
    }, [participants, allPeople, extraPeople, expense, me]);

    const [mode, setMode] = useState(detectMode(expense?.shares || []));
    const [rows, setRows] = useState(() => {
        const map = {};
        for (const p of people) map[p.id] = emptyRow(p.id);
        if (expense?.shares?.length) {
            for (const s of expense.shares) map[s.person_id] = {
                person_id: s.person_id, included: true,
                fixed_amount: s.fixed_amount ?? '', percent: s.percent ?? '', weight: s.weight ?? '', in_pool: !!s.in_pool
            };
        } else {
            // Default: equal parts among the event participants (or just me without an event)
            const base = participants.length ? participants : (me ? [me] : []);
            for (const p of base) map[p.id] = { ...emptyRow(p.id), included: true };
        }
        return map;
    });
    useEffect(() => {
        setRows(prev => {
            const next = { ...prev };
            for (const p of people) if (!next[p.id]) next[p.id] = emptyRow(p.id);
            return next;
        });
    }, [people]);

    const [multiPayer, setMultiPayer] = useState((expense?.payers || []).length > 1);
    const [payer, setPayer] = useState(expense?.payers?.[0]?.person_id || me?.id || '');
    const [payerAmounts, setPayerAmounts] = useState(() => Object.fromEntries((expense?.payers || []).map(p => [p.person_id, p.amount])));
    const [preview, setPreview] = useState({ owed: {}, errors: [] });
    const [saving, setSaving] = useState(false);

    const setRow = (pid, patch) => setRows(r => ({ ...r, [pid]: { ...r[pid], ...patch } }));

    const buildShares = () => Object.values(rows).filter(r => r.included).map(r => {
        const n = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
        switch (mode) {
            case 'equal': return { person_id: r.person_id, in_pool: 1 };
            case 'weights': return { person_id: r.person_id, weight: n(r.weight) ?? 1, in_pool: 1 };
            case 'exact': return { person_id: r.person_id, fixed_amount: n(r.fixed_amount) ?? 0, in_pool: 0 };
            case 'percent': return { person_id: r.person_id, percent: n(r.percent) ?? 0, in_pool: 0 };
            default: return { person_id: r.person_id, fixed_amount: n(r.fixed_amount), percent: n(r.percent), weight: n(r.weight), in_pool: r.in_pool ? 1 : 0 };
        }
    });

    const buildPayers = () => multiPayer
        ? Object.entries(payerAmounts).filter(([, a]) => Number(a) > 0).map(([pid, a]) => ({ person_id: Number(pid), amount: Number(a) }))
        : (payer ? [{ person_id: Number(payer), amount: Number(form.total) || 0 }] : []);

    const sharesKey = JSON.stringify([rows, mode, form.total, multiPayer, payer, payerAmounts]);
    useEffect(() => {
        const t = setTimeout(() => {
            if (!(Number(form.total) > 0)) { setPreview({ owed: {}, errors: [] }); return; }
            api('/api/split/expenses/preview', 'POST', { total: form.total, shares: buildShares(), payers: buildPayers() })
                .then(setPreview).catch(() => { });
        }, 250);
        return () => clearTimeout(t);
    }, [sharesKey]);

    const save = async () => {
        if (!form.description.trim()) return alert('Inserisci una descrizione');
        if (preview.errors.length) return alert(preview.errors.join('\n'));
        setSaving(true);
        try {
            const body = { ...form, event_id: eventId, shares: buildShares(), payers: buildPayers() };
            if (isNew) await api('/api/split/expenses', 'POST', body);
            else await api(`/api/split/expenses/${expense.id}`, 'PUT', body);
            onSaved();
        } catch (err) { alert(err.message); }
        finally { setSaving(false); }
    };

    const notInList = allPeople.filter(p => !p.archived && !people.some(x => x.id === p.id));
    const payersSum = Object.values(payerAmounts).reduce((t, a) => t + (Number(a) || 0), 0);
    const modeInfo = MODES.find(m => m.id === mode);
    const cell = { padding: '0.35rem 0.4rem' };

    return (
        <div className="modal-backdrop" onClick={onClose}>
            <div className="glass-panel modal" onClick={e => e.stopPropagation()}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <h3 style={{ margin: 0 }}>{isNew ? 'Nuova spesa' : 'Modifica spesa'}</h3>
                    <button className="btn-icon" onClick={onClose}><X size={20} /></button>
                </div>

                <div className="grid-form">
                    <div style={{ gridColumn: 'span 2' }}>
                        <label className="field-label">Descrizione</label>
                        <input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Cena, benzina, spesa…" autoFocus />
                    </div>
                    <div>
                        <label className="field-label">Data</label>
                        <input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} />
                    </div>
                    <div>
                        <label className="field-label">Totale (€)</label>
                        <input type="number" step="0.01" min="0" value={form.total} onChange={e => setForm({ ...form, total: e.target.value })} />
                    </div>
                    <div style={{ gridColumn: '1 / -1' }}>
                        <label className="field-label">Nota</label>
                        <input value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} placeholder="facoltativa" />
                    </div>
                </div>

                {form.transaction_id && (
                    <div style={{ marginTop: '0.75rem', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }} className="muted">
                        <Link2 size={14} /> Collegata al movimento {expense?.transaction_name ? `"${expense.transaction_name}"` : `#${form.transaction_id}`}
                        {expense?.transaction_amount != null && ` (${eur(expense.transaction_amount)})`}
                        <button className="btn-icon" title="Scollega" onClick={() => setForm({ ...form, transaction_id: null })}><Unlink size={14} /></button>
                    </div>
                )}

                {/* Payers */}
                <div style={{ marginTop: '1.25rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                        <strong>Pagato da</strong>
                        {!multiPayer && (
                            <select value={payer} onChange={e => setPayer(e.target.value)} style={{ maxWidth: '220px' }}>
                                {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                        )}
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.9rem' }}>
                            <input type="checkbox" checked={multiPayer} onChange={e => {
                                setMultiPayer(e.target.checked);
                                if (e.target.checked && !Object.keys(payerAmounts).length && payer) setPayerAmounts({ [payer]: form.total });
                            }} />
                            Più persone hanno pagato
                        </label>
                    </div>
                    {multiPayer && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: '0.5rem', marginTop: '0.75rem' }}>
                            {people.map(p => (
                                <label key={p.id} style={{ fontSize: '0.85rem' }}>
                                    <span className="muted">{p.name}</span>
                                    <input type="number" step="0.01" min="0" className="input-sm" value={payerAmounts[p.id] ?? ''} onChange={e => setPayerAmounts({ ...payerAmounts, [p.id]: e.target.value })} />
                                </label>
                            ))}
                            <div style={{ alignSelf: 'end', fontSize: '0.85rem' }} className={Math.abs(payersSum - Number(form.total || 0)) < 0.005 ? 'pos' : 'neg'}>
                                Somma {eur(payersSum)} / {eur(form.total)}
                            </div>
                        </div>
                    )}
                </div>

                {/* Split */}
                <div style={{ marginTop: '1.25rem' }}>
                    <strong>Come dividere</strong>
                    <div className="tabs" style={{ margin: '0.6rem 0' }}>
                        {MODES.map(m => <button key={m.id} className={`tab ${mode === m.id ? 'active' : ''}`} onClick={() => setMode(m.id)}>{m.label}</button>)}
                    </div>
                    <p className="muted" style={{ fontSize: '0.8rem', margin: '0 0 0.6rem' }}>{modeInfo.help}</p>
                    <div className="table-wrap">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th></th>
                                    <th>Persona</th>
                                    {(mode === 'exact' || mode === 'advanced') && <th className="num">Importo esatto €</th>}
                                    {(mode === 'percent' || mode === 'advanced') && <th className="num">%</th>}
                                    {(mode === 'weights' || mode === 'advanced') && <th className="num">Quote</th>}
                                    {mode === 'advanced' && <th>Nelle quote</th>}
                                    <th className="num">Deve</th>
                                </tr>
                            </thead>
                            <tbody>
                                {people.map(p => {
                                    const r = rows[p.id] || emptyRow(p.id);
                                    return (
                                        <tr key={p.id} style={{ opacity: r.included ? 1 : 0.5 }}>
                                            <td style={cell}><input type="checkbox" checked={r.included} onChange={e => setRow(p.id, { included: e.target.checked })} /></td>
                                            <td style={cell}>{p.name}</td>
                                            {(mode === 'exact' || mode === 'advanced') && <td style={cell} className="num"><input type="number" step="0.01" min="0" className="input-sm" style={{ maxWidth: '110px' }} disabled={!r.included} value={r.fixed_amount} onChange={e => setRow(p.id, { fixed_amount: e.target.value })} /></td>}
                                            {(mode === 'percent' || mode === 'advanced') && <td style={cell} className="num"><input type="number" step="0.01" min="0" max="100" className="input-sm" style={{ maxWidth: '80px' }} disabled={!r.included} value={r.percent} onChange={e => setRow(p.id, { percent: e.target.value })} /></td>}
                                            {(mode === 'weights' || mode === 'advanced') && <td style={cell} className="num"><input type="number" step="0.5" min="0" className="input-sm" style={{ maxWidth: '70px' }} disabled={!r.included || (mode === 'advanced' && !r.in_pool)} placeholder="1" value={r.weight} onChange={e => setRow(p.id, { weight: e.target.value })} /></td>}
                                            {mode === 'advanced' && <td style={cell}><input type="checkbox" disabled={!r.included} checked={r.in_pool} onChange={e => setRow(p.id, { in_pool: e.target.checked })} /></td>}
                                            <td style={cell} className="num"><strong>{r.included && preview.owed[p.id] !== undefined ? eur(preview.owed[p.id]) : '—'}</strong></td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                    {notInList.length > 0 && (
                        <div style={{ marginTop: '0.5rem', display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                            <span className="muted" style={{ fontSize: '0.8rem' }}>Aggiungi:</span>
                            {notInList.map(p => (
                                <button key={p.id} className="chip" style={{ cursor: 'pointer', border: 'none' }} onClick={() => { setExtraPeople(x => [...x, p.id]); setRows(r => ({ ...r, [p.id]: { ...emptyRow(p.id), included: true } })); }}>+ {p.name}</button>
                            ))}
                        </div>
                    )}
                    {preview.errors.length > 0 && (
                        <div style={{ marginTop: '0.75rem', color: 'var(--accent-red)', fontSize: '0.85rem' }}>{preview.errors.map((e, i) => <div key={i}>• {e}</div>)}</div>
                    )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.5rem' }}>
                    <button className="btn btn-secondary" onClick={onClose}>Annulla</button>
                    <button className="btn btn-primary" disabled={saving} onClick={save} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><Save size={16} /> Salva</button>
                </div>
            </div>
        </div>
    );
}
