import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Edit2, X, Wallet, CalendarClock, CalendarDays, Sigma, ChevronDown, ChevronUp } from 'lucide-react';
import RecurringForm, { emptyRecurring, toForm, eur, monthLabel, MONTHS_SHORT } from './recurring/RecurringForm';

const api = async (url, method = 'GET', body) => {
    const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Errore');
    return data;
};

const kindOf = (t) => t.schedule_mode === 'months' ? 'Mesi specifici'
    : ({ 1: 'Mensili', 2: 'Bimestrali', 3: 'Trimestrali', 4: 'Quadrimestrali', 6: 'Semestrali', 12: 'Annuali' }[t.interval_months]
        || (t.interval_months % 12 === 0 ? 'Pluriennali' : `Ogni ${t.interval_months} mesi`));

export default function RecurringExpenses() {
    const [templates, setTemplates] = useState([]);
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [editing, setEditing] = useState(null);
    const [showAdd, setShowAdd] = useState(false);
    const [showEnded, setShowEnded] = useState(false);
    const [groupBy, setGroupBy] = useState('category'); // category | kind
    const [sort, setSort] = useState({ key: 'monthly_amount', dir: -1 });

    const fetchData = async () => {
        try {
            const [t, c] = await Promise.all([api('/api/recurring'), api(`/api/categories?_t=${Date.now()}`)]);
            setTemplates(t);
            setCategories(c.filter(x => x.direction === 'OUT'));
        } catch (err) { console.error(err); }
        finally { setLoading(false); }
    };
    useEffect(() => { fetchData(); }, []);

    const create = async (f) => {
        try { await api('/api/recurring', 'POST', f); setShowAdd(false); fetchData(); } catch (err) { alert(err.message); }
    };
    const save = async (f) => {
        try { await api(`/api/recurring/${editing.id}`, 'PUT', f); setEditing(null); fetchData(); } catch (err) { alert(err.message); }
    };
    const remove = async (t) => {
        if (!window.confirm(`Eliminare la spesa ricorrente "${t.name}"?`)) return;
        try { await api(`/api/recurring/${t.id}`, 'DELETE'); fetchData(); } catch (err) { alert(err.message); }
    };

    const active = templates.filter(t => !t.ended);
    const visible = templates.filter(t => showEnded || !t.ended);
    const thisMonth = new Date().toISOString().slice(0, 7);

    const totals = useMemo(() => ({
        monthly: active.reduce((s, t) => s + t.monthly_amount, 0),
        yearly: active.reduce((s, t) => s + t.yearly_amount, 0),
        fixedMonthly: active.filter(t => t.is_monthly).reduce((s, t) => s + t.effective_amount, 0),
        dueNow: active.filter(t => t.due_next_12.includes(thisMonth)),
        averages: active.filter(t => t.is_average).length
    }), [templates]);

    // Aggregates standardized per month and per year
    const groups = useMemo(() => {
        const m = new Map();
        active.forEach(t => {
            const k = groupBy === 'category' ? t.category : kindOf(t);
            const g = m.get(k) || { key: k, count: 0, monthly: 0, yearly: 0 };
            g.count++; g.monthly += t.monthly_amount; g.yearly += t.yearly_amount;
            m.set(k, g);
        });
        return [...m.values()].sort((a, b) => b.yearly - a.yearly);
    }, [templates, groupBy]);

    // Next 12 months: what is actually due each month
    const calendar = useMemo(() => {
        const out = [];
        const now = new Date();
        for (let i = 0; i < 12; i++) {
            const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            const due = active.filter(t => t.due_next_12.includes(key));
            out.push({
                key, label: `${MONTHS_SHORT[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`,
                monthly: due.filter(t => t.is_monthly).reduce((s, t) => s + t.effective_amount, 0),
                other: due.filter(t => !t.is_monthly).reduce((s, t) => s + t.effective_amount, 0),
                others: due.filter(t => !t.is_monthly)
            });
        }
        return out;
    }, [templates]);
    const maxCal = Math.max(1, ...calendar.map(c => c.monthly + c.other));

    const sorted = [...visible].sort((a, b) => {
        const va = a[sort.key], vb = b[sort.key];
        if (typeof va === 'string' || typeof vb === 'string') return String(va || '').localeCompare(String(vb || '')) * sort.dir;
        return ((va || 0) - (vb || 0)) * sort.dir;
    });
    const th = (key, label, cls) => (
        <th className={cls} style={{ cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => setSort(s => ({ key, dir: s.key === key ? -s.dir : (typeof templates[0]?.[key] === 'string' ? 1 : -1) }))}>
            {label}{sort.key === key && (sort.dir > 0 ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}
        </th>
    );

    if (loading) return <div className="glass-panel" style={{ padding: '2rem' }}>Caricamento...</div>;

    const card = (label, value, sub, Icon, color) => (
        <div className="glass-panel stat-card">
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
                <Icon size={20} style={{ color }} />
            </div>
            <span className="stat-value" style={{ color }}>{value}</span>
            <p style={{ margin: '0.5rem 0 0', fontSize: '0.75rem', opacity: 0.7 }}>{sub}</p>
        </div>
    );

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '1.5rem' }}>
                {card('Costo standard al mese', eur(totals.monthly), `Tutte le ${active.length} ricorrenti riportate a 1 mese`, Wallet, 'var(--accent-blue)')}
                {card('Costo standard all\'anno', eur(totals.yearly), 'Tutte le ricorrenti su 12 mesi', CalendarDays, 'var(--accent-purple)')}
                {card('Fisse ogni mese', eur(totals.fixedMonthly), `${active.filter(t => t.is_monthly).length} spese mensili`, CalendarClock, 'var(--accent-red)')}
                {card('In scadenza questo mese', eur(totals.dueNow.reduce((s, t) => s + t.effective_amount, 0)),
                    `${totals.dueNow.length} spese${totals.averages ? ` · ${totals.averages} con importo medio` : ''}`, Sigma, 'var(--accent-green)')}
            </div>

            {/* Add */}
            <div className="glass-panel" style={{ padding: '1.5rem 2rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
                    <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}><Plus size={20} style={{ color: 'var(--accent-blue)' }} /> Aggiungi spesa ricorrente</h3>
                    <button className="btn btn-secondary btn-sm" onClick={() => setShowAdd(s => !s)}>{showAdd ? 'Chiudi' : 'Apri'}</button>
                </div>
                {showAdd && <div style={{ marginTop: '1.25rem' }}><RecurringForm initial={emptyRecurring()} categories={categories} onSave={create} submitLabel="Aggiungi" /></div>}
            </div>

            {/* Aggregates */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: '1.5rem' }}>
                <div className="glass-panel" style={{ padding: '1.5rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                        <h3 style={{ margin: 0 }}>Riepilogo standardizzato</h3>
                        <div className="tabs">
                            <button className={`tab ${groupBy === 'category' ? 'active' : ''}`} onClick={() => setGroupBy('category')}>Per categoria</button>
                            <button className={`tab ${groupBy === 'kind' ? 'active' : ''}`} onClick={() => setGroupBy('kind')}>Per ricorrenza</button>
                        </div>
                    </div>
                    <div className="table-wrap">
                        <table className="data-table">
                            <thead><tr><th>{groupBy === 'category' ? 'Categoria' : 'Ricorrenza'}</th><th className="num">N.</th><th className="num">Al mese</th><th className="num">All'anno</th><th className="num">%</th></tr></thead>
                            <tbody>
                                {groups.map(g => (
                                    <tr key={g.key}>
                                        <td>{g.key}</td>
                                        <td className="num muted">{g.count}</td>
                                        <td className="num">{eur(g.monthly)}</td>
                                        <td className="num">{eur(g.yearly)}</td>
                                        <td className="num muted">{totals.yearly ? Math.round(g.yearly / totals.yearly * 100) : 0}%</td>
                                    </tr>
                                ))}
                                <tr style={{ fontWeight: 700 }}>
                                    <td>Totale</td><td className="num">{active.length}</td><td className="num">{eur(totals.monthly)}</td><td className="num">{eur(totals.yearly)}</td><td className="num">100%</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>

                <div className="glass-panel" style={{ padding: '1.5rem' }}>
                    <h3 style={{ marginTop: 0 }}>Prossimi 12 mesi</h3>
                    <p className="muted" style={{ marginTop: 0, fontSize: '0.8rem' }}>Quanto scade davvero ogni mese: le non mensili pesano solo nel loro mese.</p>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(36px, 1fr))', gap: '0.35rem', alignItems: 'end', overflowX: 'auto' }}>
                        {calendar.map(c => (
                            <div key={c.key} style={{ textAlign: 'center', fontSize: '0.7rem' }}
                                title={`Mensili ${eur(c.monthly)}\nAltre ${eur(c.other)}${c.others.length ? '\n' + c.others.map(t => `· ${t.name} ${eur(t.effective_amount)}`).join('\n') : ''}`}>
                                <div style={{ height: '110px', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
                                    <div style={{ height: `${c.other / maxCal * 110}px`, background: 'var(--accent-purple)', borderRadius: '3px 3px 0 0' }} />
                                    <div style={{ height: `${c.monthly / maxCal * 110}px`, background: 'var(--accent-blue)', opacity: 0.6, borderRadius: c.other ? 0 : '3px 3px 0 0' }} />
                                </div>
                                <div className="muted">{c.label}</div>
                                <div style={{ fontWeight: 600 }}>{Math.round(c.monthly + c.other).toLocaleString('it-IT')}</div>
                            </div>
                        ))}
                    </div>
                    <div className="muted" style={{ fontSize: '0.75rem', marginTop: '0.5rem', display: 'flex', gap: '1rem' }}>
                        <span><span style={{ color: 'var(--accent-blue)' }}>■</span> mensili</span>
                        <span><span style={{ color: 'var(--accent-purple)' }}>■</span> altre ricorrenze (passa sopra per i dettagli)</span>
                    </div>
                </div>
            </div>

            {/* List */}
            <div className="glass-panel" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ padding: '1.25rem 1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', borderBottom: '1px solid var(--glass-border)' }}>
                    <h3 style={{ margin: 0 }}>Spese ricorrenti ({visible.length})</h3>
                    {templates.some(t => t.ended) && (
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem' }}>
                            <input type="checkbox" checked={showEnded} onChange={e => setShowEnded(e.target.checked)} /> Mostra terminate
                        </label>
                    )}
                </div>
                <div className="table-wrap">
                    <table className="data-table">
                        <thead>
                            <tr>
                                {th('name', 'Nome')}
                                {th('category', 'Categoria')}
                                {th('schedule_text', 'Ricorrenza')}
                                {th('effective_amount', 'A scadenza', 'num')}
                                {th('monthly_amount', 'Al mese', 'num')}
                                {th('yearly_amount', "All'anno", 'num')}
                                {th('next_due', 'Prossima')}
                                <th></th>
                            </tr>
                        </thead>
                        <tbody>
                            {sorted.map(t => (
                                <tr key={t.id} style={{ opacity: t.ended ? 0.5 : 1 }}>
                                    <td>
                                        <div style={{ fontWeight: 600 }}>{t.name}</div>
                                        {t.is_average && (
                                            <div className="muted" style={{ fontSize: '0.75rem' }} title={t.average_sources.join('\n')}>
                                                <span className="chip blue" style={{ fontSize: '0.65rem' }}>media</span>{' '}
                                                {t.average?.count ? `${t.average.count} mov. in ${t.average.months} mesi` : 'nessun movimento'} · {t.average_sources.length} {t.average_sources.length === 1 ? 'spesa' : 'spese'}
                                            </div>
                                        )}
                                        {t.note && <div className="muted" style={{ fontSize: '0.75rem' }}>{t.note}</div>}
                                    </td>
                                    <td>{t.category}{t.subcategory ? <span className="muted"> › {t.subcategory}</span> : null}</td>
                                    <td>
                                        <span className={t.is_monthly ? '' : 'chip blue'}>{t.schedule_text}</span>
                                        <div className="muted" style={{ fontSize: '0.72rem' }}>
                                            giorno {t.day_of_month || 1}{t.start_month && !t.is_monthly ? '' : t.start_month ? ` · dal ${monthLabel(t.start_month)}` : ''}{t.end_month ? ` · fino a ${monthLabel(t.end_month)}` : ''}
                                        </div>
                                    </td>
                                    <td className="num">
                                        <strong>{eur(t.effective_amount)}</strong>
                                        {!t.is_average && (t.min_amount || t.max_amount) ? <div className="muted" style={{ fontSize: '0.72rem' }}>{t.min_amount ? eur(t.min_amount) : '?'} – {t.max_amount ? eur(t.max_amount) : '?'}</div> : null}
                                        {t.is_average && t.average?.count ? <div className="muted" style={{ fontSize: '0.72rem' }}>{eur(t.average.min)} – {eur(t.average.max)}</div> : null}
                                    </td>
                                    <td className="num">{eur(t.monthly_amount)}</td>
                                    <td className="num">{eur(t.yearly_amount)}</td>
                                    <td style={{ whiteSpace: 'nowrap' }}>{t.ended ? <span className="chip">terminata</span> : monthLabel(t.next_due)}</td>
                                    <td style={{ whiteSpace: 'nowrap' }}>
                                        <button className="btn-icon" title="Modifica" onClick={() => setEditing(t)}><Edit2 size={15} /></button>
                                        <button className="btn-icon" title="Elimina" onClick={() => remove(t)} style={{ color: 'var(--accent-red)' }}><Trash2 size={15} /></button>
                                    </td>
                                </tr>
                            ))}
                            {sorted.length > 0 && (
                                <tr style={{ fontWeight: 700 }}>
                                    <td colSpan={4}>Totale (attive)</td>
                                    <td className="num">{eur(totals.monthly)}</td>
                                    <td className="num">{eur(totals.yearly)}</td>
                                    <td colSpan={2}></td>
                                </tr>
                            )}
                            {sorted.length === 0 && <tr><td colSpan={8} className="muted">Nessuna spesa ricorrente</td></tr>}
                        </tbody>
                    </table>
                </div>
            </div>

            {editing && (
                <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setEditing(null)}>
                    <div className="modal glass-panel" style={{ maxWidth: '820px', width: '95%', maxHeight: '92vh', overflowY: 'auto', padding: '1.75rem', position: 'relative' }}>
                        <button onClick={() => setEditing(null)} className="btn-icon" style={{ position: 'absolute', top: '1rem', right: '1rem' }}><X size={20} /></button>
                        <h3 style={{ marginTop: 0 }}>Modifica: {editing.name}</h3>
                        <RecurringForm key={editing.id} initial={toForm(editing)} categories={categories} onSave={save} onCancel={() => setEditing(null)} submitLabel="Salva modifiche" />
                    </div>
                </div>
            )}
        </div>
    );
}
