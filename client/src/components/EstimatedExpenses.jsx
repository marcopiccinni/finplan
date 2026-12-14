import React, { useState, useEffect, useMemo } from 'react';
import { PlusCircle, Trash2, TrendingUp, CalendarClock, Copy } from 'lucide-react';

const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const todayStr = () => new Date().toISOString().slice(0, 10);
const eur = (n) => `€ ${Number(n || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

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

const emptyForm = () => ({ date: todayStr(), amount: '', direction: 'OUT', category: '', subcategory: '', description: '', note: '' });

export default function EstimatedExpenses() {
    const [estimates, setEstimates] = useState([]);
    const [categories, setCategories] = useState([]);
    const [recurring, setRecurring] = useState([]);
    const [form, setForm] = useState(emptyForm());
    const [loading, setLoading] = useState(false);
    const [showPast, setShowPast] = useState(false);
    const [drafts, setDrafts] = useState({}); // id -> partial edits not yet saved (text fields)

    const load = async () => {
        try {
            const [e, c, r] = await Promise.all([api('/api/estimated'), api(`/api/categories?_t=${Date.now()}`), api('/api/recurring')]);
            setEstimates(e); setCategories(c); setRecurring(r);
        } catch (err) { console.error(err); }
    };
    useEffect(() => { load(); }, []);

    const catsFor = (direction) => categories.filter(c => c.direction === direction);
    const subsFor = (direction, catName) => categories.find(c => c.direction === direction && c.name === catName)?.subcategories || [];

    const createSubcategory = async (direction, catName) => {
        const cat = categories.find(c => c.direction === direction && c.name === catName);
        if (!cat) { alert('Scegli prima una categoria'); return null; }
        const name = (window.prompt(`Nuova sottocategoria di "${catName}":`) || '').trim();
        if (!name) return null;
        const existing = cat.subcategories.find(s => s.name.toLowerCase() === name.toLowerCase());
        if (existing) return existing.name;
        try { await api(`/api/categories/${cat.id}/subcategories`, 'POST', { name }); await load(); return name; }
        catch (err) { alert(err.message); return null; }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            await api('/api/estimated', 'POST', form);
            setForm({ ...form, amount: '', description: '', note: '' });
            load();
        } catch (err) { alert(err.message); }
        finally { setLoading(false); }
    };

    const update = async (item, patch) => {
        // Optimistic update, then reconcile with the server
        setEstimates(list => list.map(x => x.id === item.id ? { ...x, ...patch } : x));
        try {
            const saved = await api(`/api/estimated/${item.id}`, 'PUT', patch);
            setEstimates(list => list.map(x => x.id === item.id ? saved : x).sort((a, b) => a.date.localeCompare(b.date)));
        } catch (err) { alert(err.message); load(); }
    };

    // Text/number fields: edit locally, save on blur or Enter (only if changed)
    const draftVal = (item, k) => drafts[item.id]?.[k] ?? (item[k] ?? '');
    const setDraft = (item, k, v) => setDrafts(d => ({ ...d, [item.id]: { ...d[item.id], [k]: v } }));
    const commit = (item, k) => {
        const v = drafts[item.id]?.[k];
        setDrafts(d => { const n = { ...d }; if (n[item.id]) { const { [k]: _, ...rest } = n[item.id]; n[item.id] = rest; } return n; });
        if (v === undefined) return;
        const cur = item[k] ?? '';
        if (k === 'amount' ? parseFloat(v) === Number(cur) : String(v) === String(cur)) return;
        update(item, { [k]: v });
    };
    const textCell = (item, k, props = {}) => (
        <input className="input-sm" value={draftVal(item, k)} onChange={e => setDraft(item, k, e.target.value)}
            onBlur={() => commit(item, k)} onKeyDown={e => e.key === 'Enter' && e.target.blur()} {...props} />
    );

    const handleDelete = async (item) => {
        if (!window.confirm(`Rimuovere la stima "${item.description || item.category}" del ${item.date}?`)) return;
        try { await api(`/api/estimated/${item.id}`, 'DELETE'); load(); } catch (err) { alert(err.message); }
    };

    const duplicate = async (item) => {
        // Same estimate one year later (e.g. taxes, insurance)
        const d = new Date(item.date + 'T00:00:00');
        d.setFullYear(d.getFullYear() + 1);
        const { id, ...rest } = item;
        try { await api('/api/estimated', 'POST', { ...rest, date: d.toISOString().slice(0, 10) }); load(); } catch (err) { alert(err.message); }
    };

    const today = todayStr();
    const visible = estimates.filter(e => showPast || e.date >= today.slice(0, 8) + '01');
    const pastCount = estimates.filter(e => e.date < today.slice(0, 8) + '01').length;

    // Non-monthly recurring expenses (quarterly, yearly, specific months…) due in the next 12 months
    const yearlyUpcoming = useMemo(() => recurring
        .filter(r => !r.is_monthly && !r.ended)
        .flatMap(r => (r.due_next_12 || []).map(m => ({ ...r, next: `${m}-${String(Math.min(r.day_of_month || 1, 28)).padStart(2, '0')}`, amount: r.effective_amount })))
        .sort((a, b) => a.next.localeCompare(b.next)), [recurring]);

    // Next 12 months: net effect of estimates (+ yearly recurring) per month
    const months = useMemo(() => {
        const out = [];
        const now = new Date();
        for (let i = 0; i < 12; i++) {
            const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            const est = estimates.filter(e => e.date.startsWith(key));
            const inn = est.filter(e => e.direction === 'IN').reduce((t, e) => t + e.amount, 0);
            const out_ = est.filter(e => e.direction === 'OUT').reduce((t, e) => t + e.amount, 0);
            const yearly = yearlyUpcoming.filter(r => r.next.startsWith(key)).reduce((t, r) => t + r.amount, 0);
            out.push({ key, label: `${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`, inn, out: out_, yearly });
        }
        return out;
    }, [estimates, yearlyUpcoming]);
    const maxAbs = Math.max(1, ...months.map(m => Math.max(m.inn, m.out + m.yearly)));

    const formSubs = subsFor(form.direction, form.category || catsFor(form.direction).find(c => c.is_default)?.name);

    return (
        <div style={{ maxWidth: '1100px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            {/* Form */}
            <div className="glass-panel" style={{ padding: '2rem' }}>
                <h2 style={{ marginTop: 0, marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <PlusCircle size={24} /> Aggiungi Spesa/Entrata Stimata
                </h2>
                <form onSubmit={handleSubmit} className="grid-form">
                    <div>
                        <label className="field-label">Data prevista</label>
                        <input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} required />
                    </div>
                    <div>
                        <label className="field-label">Importo (€)</label>
                        <input type="number" step="0.01" min="0.01" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} required />
                    </div>
                    <div>
                        <label className="field-label">Tipo</label>
                        <select value={form.direction} onChange={e => setForm({ ...form, direction: e.target.value, category: '', subcategory: '' })}>
                            <option value="OUT">Uscita stimata</option>
                            <option value="IN">Entrata stimata</option>
                        </select>
                    </div>
                    <div>
                        <label className="field-label">Categoria</label>
                        <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value, subcategory: '' })}>
                            <option value="">(predefinita)</option>
                            {catsFor(form.direction).map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className="field-label">Sottocategoria</label>
                        <select value={form.subcategory} onChange={async e => {
                            let v = e.target.value;
                            if (v === '__new__') { v = await createSubcategory(form.direction, form.category || catsFor(form.direction).find(c => c.is_default)?.name); if (v === null) return; }
                            setForm(f => ({ ...f, subcategory: v }));
                        }}>
                            <option value="">(nessuna)</option>
                            {formSubs.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                            {form.subcategory && !formSubs.some(s => s.name === form.subcategory) && <option value={form.subcategory}>{form.subcategory}</option>}
                            <option value="__new__">+ Nuova…</option>
                        </select>
                    </div>
                    <div style={{ gridColumn: 'span 2' }}>
                        <label className="field-label">Nome</label>
                        <input type="text" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Es: Bonus produzione, Dentista, Acconto tasse…" />
                    </div>
                    <div style={{ gridColumn: 'span 2' }}>
                        <label className="field-label">Nota (facoltativa)</label>
                        <input type="text" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} />
                    </div>
                    <button type="submit" className="btn btn-primary" style={{ gridColumn: '1 / -1' }} disabled={loading}>
                        {loading ? 'Salvataggio...' : 'Aggiungi stima'}
                    </button>
                </form>
            </div>

            {/* Next 12 months */}
            <div className="glass-panel" style={{ padding: '1.5rem' }}>
                <h3 style={{ marginTop: 0 }}>Prossimi 12 mesi</h3>
                <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
                    Stime e spese ricorrenti annuali per mese. Entrano nella proiezione del saldo della Overview, in aggiunta alle medie mensili.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(48px, 1fr))', gap: '0.4rem', overflowX: 'auto', alignItems: 'end' }}>
                    {months.map(m => (
                        <div key={m.key} style={{ textAlign: 'center', fontSize: '0.72rem' }} title={`Entrate stimate ${eur(m.inn)}\nUscite stimate ${eur(m.out)}\nRicorrenti non mensili ${eur(m.yearly)}`}>
                            <div style={{ height: '70px', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: '3px' }}>
                                <div style={{ width: '10px', height: `${(m.inn / maxAbs) * 70}px`, background: 'var(--accent-green)', borderRadius: '3px 3px 0 0' }} />
                                <div style={{ width: '10px', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
                                    <div style={{ height: `${(m.yearly / maxAbs) * 70}px`, background: 'var(--accent-purple)', borderRadius: m.out ? 0 : '3px 3px 0 0' }} />
                                    <div style={{ height: `${(m.out / maxAbs) * 70}px`, background: 'var(--accent-red)' }} />
                                </div>
                            </div>
                            <div className="muted">{m.label}</div>
                            <div className={m.inn - m.out - m.yearly >= 0 ? 'pos' : 'neg'} style={{ fontWeight: 600 }}>
                                {m.inn || m.out || m.yearly ? Math.round(m.inn - m.out - m.yearly).toLocaleString('it-IT') : '·'}
                            </div>
                        </div>
                    ))}
                </div>
                <div className="muted" style={{ fontSize: '0.75rem', marginTop: '0.5rem', display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                    <span><span style={{ color: 'var(--accent-green)' }}>■</span> entrate stimate</span>
                    <span><span style={{ color: 'var(--accent-red)' }}>■</span> uscite stimate</span>
                    <span><span style={{ color: 'var(--accent-purple)' }}>■</span> ricorrenti non mensili</span>
                </div>
            </div>

            {/* Editable list */}
            <div className="glass-panel" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ padding: '1.5rem', borderBottom: '1px solid var(--glass-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <TrendingUp size={24} /> Elenco previsioni
                    </h2>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                        <span className="muted" style={{ fontSize: '0.8rem' }}>Modifica direttamente nelle celle: si salva quando esci dal campo.</span>
                        {pastCount > 0 && (
                            <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.85rem' }}>
                                <input type="checkbox" checked={showPast} onChange={e => setShowPast(e.target.checked)} /> Mostra passate ({pastCount})
                            </label>
                        )}
                    </div>
                </div>
                <div className="table-wrap">
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>Data</th><th>Tipo</th><th>Categoria</th><th>Sottocategoria</th><th>Nome</th><th>Nota</th><th className="num">Importo</th><th></th>
                            </tr>
                        </thead>
                        <tbody>
                            {visible.map(item => {
                                const past = item.date < today;
                                const subs = subsFor(item.direction, item.category);
                                return (
                                    <tr key={item.id} style={{ opacity: past ? 0.55 : 1 }}>
                                        <td style={{ whiteSpace: 'nowrap' }}>
                                            <input type="date" className="input-sm" value={item.date} onChange={e => e.target.value && update(item, { date: e.target.value })} style={{ width: '140px' }} />
                                            {past && <div><span className="chip">passata</span></div>}
                                        </td>
                                        <td>
                                            <select className="input-sm" value={item.direction} onChange={e => update(item, { direction: e.target.value, category: '', subcategory: '' })} style={{ width: 'auto', color: item.direction === 'IN' ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                                                <option value="OUT">Uscita</option>
                                                <option value="IN">Entrata</option>
                                            </select>
                                        </td>
                                        <td>
                                            <select className="input-sm" value={item.category} onChange={e => update(item, { category: e.target.value, subcategory: '' })} style={{ minWidth: '130px' }}>
                                                {catsFor(item.direction).map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                                                {!catsFor(item.direction).some(c => c.name === item.category) && <option value={item.category}>{item.category}</option>}
                                            </select>
                                        </td>
                                        <td>
                                            <select className="input-sm" value={item.subcategory || ''} onChange={async e => {
                                                let v = e.target.value;
                                                if (v === '__new__') { v = await createSubcategory(item.direction, item.category); if (v === null) return; }
                                                update(item, { subcategory: v });
                                            }} style={{ minWidth: '120px' }}>
                                                <option value="">—</option>
                                                {subs.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                                                {item.subcategory && !subs.some(s => s.name === item.subcategory) && <option value={item.subcategory}>{item.subcategory}</option>}
                                                <option value="__new__">+ Nuova…</option>
                                            </select>
                                        </td>
                                        <td>{textCell(item, 'description', { placeholder: '(senza nome)', style: { minWidth: '180px' } })}</td>
                                        <td>{textCell(item, 'note', { placeholder: '—', style: { minWidth: '120px' } })}</td>
                                        <td className="num">
                                            {textCell(item, 'amount', { type: 'number', step: '0.01', min: '0.01', style: { width: '110px', textAlign: 'right', fontWeight: 600, color: item.direction === 'IN' ? 'var(--accent-green)' : 'var(--accent-red)' } })}
                                        </td>
                                        <td style={{ whiteSpace: 'nowrap' }}>
                                            <button className="btn-icon" title="Duplica all'anno successivo" onClick={() => duplicate(item)}><Copy size={15} /></button>
                                            <button className="btn-icon" title="Elimina" onClick={() => handleDelete(item)} style={{ color: 'var(--accent-red)' }}><Trash2 size={15} /></button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                    {visible.length === 0 && (
                        <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Nessuna stima futura.</div>
                    )}
                </div>
            </div>

            {/* Yearly recurring (read-only, managed in Spese Ricorrenti) */}
            {yearlyUpcoming.length > 0 && (
                <div className="glass-panel" style={{ padding: '1.5rem' }}>
                    <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}><CalendarClock size={20} /> Ricorrenti non mensili in arrivo (12 mesi)</h3>
                    <p className="muted" style={{ marginTop: 0, fontSize: '0.85rem' }}>
                        Trimestrali, annuali, mesi specifici… Già incluse nella proiezione nel loro mese: non serve aggiungerle come stime. Si modificano in <strong>Spese Ricorrenti</strong>.
                    </p>
                    <div className="table-wrap">
                        <table className="data-table">
                            <thead><tr><th>Scadenza</th><th>Nome</th><th>Ricorrenza</th><th>Categoria</th><th className="num">Importo</th></tr></thead>
                            <tbody>
                                {yearlyUpcoming.map(r => (
                                    <tr key={`${r.id}-${r.next}`}>
                                        <td>{r.next}</td>
                                        <td>{r.name}{r.is_average ? <span className="chip blue" style={{ marginLeft: '0.3rem', fontSize: '0.65rem' }}>media</span> : null}</td>
                                        <td className="muted">{r.schedule_text}</td>
                                        <td>{r.category}{r.subcategory ? ` › ${r.subcategory}` : ''}</td>
                                        <td className="num neg">{eur(r.amount)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}
