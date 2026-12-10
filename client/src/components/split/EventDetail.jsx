import React, { useEffect, useState } from 'react';
import { ArrowLeft, Plus, Edit2, Trash2, CheckCircle2, RotateCcw, ArrowRight, Coins, Link2, Users, Save, X, AlertTriangle } from 'lucide-react';
import { api, eur, personName, signedClass } from './api';
import ExpenseEditor from './ExpenseEditor';
import SettlementForm from './SettlementForm';

export default function EventDetail({ eventId, allPeople, me, onBack, onChanged }) {
    const [data, setData] = useState(null);
    const [mode, setMode] = useState(null);
    const [editingExpense, setEditingExpense] = useState(null); // {} new | expense
    const [settlement, setSettlement] = useState(null);
    const [editingInfo, setEditingInfo] = useState(null);

    const load = async () => {
        try {
            const d = await api(`/api/split/events/${eventId}${mode ? `?mode=${mode}` : ''}`);
            setData(d);
            if (!mode) setMode(d.mode);
        } catch (err) { alert(err.message); onBack(); }
    };
    useEffect(() => { load(); }, [eventId, mode]);

    if (!data) return <div className="glass-panel" style={{ padding: '2rem' }}>Caricamento…</div>;
    const { event, participants, expenses, settlements, summary } = data;
    const pseudo = !!event.pseudo;
    const name = (id) => personName(allPeople, id);
    const refresh = () => { load(); onChanged && onChanged(); };

    const setEvent = async (patch) => {
        try { await api(`/api/split/events/${event.id}`, 'PUT', patch); refresh(); } catch (err) { alert(err.message); }
    };

    const toggleClosed = () => {
        if (!event.closed && summary.open > 0.004 && !window.confirm(`Ci sono ancora ${eur(summary.open)} da saldare. Segnare comunque l'evento come concluso? Verrà nascosto dalle liste ma resterà nei riepiloghi.`)) return;
        setEvent({ closed: !event.closed });
    };

    const changeMode = (m) => {
        setMode(m);
        if (!pseudo) api(`/api/split/events/${event.id}`, 'PUT', { settle_mode: m }).catch(() => { });
    };

    const removeEvent = async () => {
        if (!window.confirm(`Eliminare l'evento "${event.name}" con tutte le sue spese e i saldi?`)) return;
        await api(`/api/split/events/${event.id}`, 'DELETE');
        onChanged && onChanged();
        onBack();
    };

    const removeExpense = async (e) => {
        if (!window.confirm(`Eliminare la spesa "${e.description}"?`)) return;
        await api(`/api/split/expenses/${e.id}`, 'DELETE');
        refresh();
    };

    const removeSettlement = async (s) => {
        if (!window.confirm('Eliminare questo saldo?')) return;
        await api(`/api/split/settlements/${s.id}`, 'DELETE');
        refresh();
    };

    const saveInfo = async () => {
        await setEvent({ name: editingInfo.name, date: editingInfo.date, description: editingInfo.description, people: editingInfo.people });
        setEditingInfo(null);
    };

    const peopleInEvent = pseudo ? allPeople.filter(p => !p.archived) : participants;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <div className="glass-panel" style={{ padding: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
                    <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                        <button className="btn-icon" onClick={onBack} title="Torna agli eventi"><ArrowLeft size={20} /></button>
                        <div>
                            <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                {event.name}
                                {event.closed ? <span className="chip yellow">Concluso</span> : null}
                            </h2>
                            <div className="muted" style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>
                                {event.date && <>{event.date} · </>}
                                {!pseudo && <>{participants.map(p => p.name).join(', ')}</>}
                                {event.description && <> · {event.description}</>}
                            </div>
                        </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        <div className="tabs">
                            <button className={`tab ${mode === 'simplified' ? 'active' : ''}`} onClick={() => changeMode('simplified')} title="Il minor numero di trasferimenti">Semplificata</button>
                            <button className={`tab ${mode === 'direct' ? 'active' : ''}`} onClick={() => changeMode('direct')} title="Ognuno paga direttamente chi ha anticipato">Diretta</button>
                        </div>
                        {!pseudo && <>
                            <button className="btn btn-secondary btn-sm" onClick={() => setEditingInfo({ name: event.name, date: event.date || '', description: event.description || '', people: participants.map(p => p.id) })}><Edit2 size={14} /> Modifica</button>
                            <button className="btn btn-secondary btn-sm" onClick={toggleClosed}>
                                {event.closed ? <><RotateCcw size={14} /> Riapri</> : <><CheckCircle2 size={14} /> Concludi</>}
                            </button>
                            <button className="btn-icon" style={{ color: 'var(--accent-red)' }} onClick={removeEvent} title="Elimina evento"><Trash2 size={16} /></button>
                        </>}
                    </div>
                </div>

                {editingInfo && (
                    <div style={{ marginTop: '1.25rem', padding: '1rem', background: 'rgba(255,255,255,0.03)', borderRadius: '10px' }}>
                        <div className="grid-form">
                            <div><label className="field-label">Nome</label><input value={editingInfo.name} onChange={e => setEditingInfo({ ...editingInfo, name: e.target.value })} /></div>
                            <div><label className="field-label">Data</label><input type="date" value={editingInfo.date} onChange={e => setEditingInfo({ ...editingInfo, date: e.target.value })} /></div>
                            <div style={{ gridColumn: 'span 2' }}><label className="field-label">Descrizione</label><input value={editingInfo.description} onChange={e => setEditingInfo({ ...editingInfo, description: e.target.value })} /></div>
                        </div>
                        <label className="field-label" style={{ marginTop: '0.75rem' }}>Partecipanti</label>
                        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                            {allPeople.filter(p => !p.archived || editingInfo.people.includes(p.id)).map(p => (
                                <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.9rem' }}>
                                    <input type="checkbox" checked={editingInfo.people.includes(p.id)} onChange={e => setEditingInfo({ ...editingInfo, people: e.target.checked ? [...editingInfo.people, p.id] : editingInfo.people.filter(x => x !== p.id) })} />
                                    {p.name}
                                </label>
                            ))}
                        </div>
                        <p className="muted" style={{ fontSize: '0.78rem' }}>Chi compare già in una spesa o in un saldo resta tra i partecipanti.</p>
                        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                            <button className="btn btn-secondary btn-sm" onClick={() => setEditingInfo(null)}><X size={14} /> Annulla</button>
                            <button className="btn btn-primary btn-sm" onClick={saveInfo}><Save size={14} /> Salva</button>
                        </div>
                    </div>
                )}

                <div style={{ display: 'flex', gap: '2rem', marginTop: '1.25rem', flexWrap: 'wrap' }}>
                    <div><div className="muted" style={{ fontSize: '0.8rem' }}>Totale spese</div><div style={{ fontSize: '1.3rem', fontWeight: 700 }}>{eur(summary.total)}</div></div>
                    <div><div className="muted" style={{ fontSize: '0.8rem' }}>Ancora da saldare</div><div style={{ fontSize: '1.3rem', fontWeight: 700 }} className={summary.open > 0.004 ? 'neg' : 'pos'}>{eur(summary.open)}</div></div>
                    {me && summary.balances.find(b => b.person_id === me.id) && (() => {
                        const b = summary.balances.find(x => x.person_id === me.id);
                        return <div><div className="muted" style={{ fontSize: '0.8rem' }}>{b.net >= 0 ? 'Devi ricevere' : 'Devi dare'}</div><div style={{ fontSize: '1.3rem', fontWeight: 700 }} className={signedClass(b.net)}>{eur(Math.abs(b.net))}</div></div>;
                    })()}
                </div>
                {event.closed && summary.open > 0.004 ? (
                    <p style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem', color: '#facc15', marginBottom: 0 }}>
                        <AlertTriangle size={14} /> Evento concluso con conti non a zero.
                    </p>
                ) : null}
            </div>

            {/* Who owes whom */}
            <div className="glass-panel" style={{ padding: '1.5rem' }}>
                <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}><Coins size={20} /> Chi deve a chi</h3>
                {summary.transfers.length === 0 && <p className="muted">Tutti in pari.</p>}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {summary.transfers.map((t, i) => (
                        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', padding: '0.6rem 0.8rem', background: 'rgba(255,255,255,0.03)', borderRadius: '10px' }}>
                            <strong className={t.from === me?.id ? 'neg' : ''}>{name(t.from)}</strong>
                            <ArrowRight size={16} className="muted" />
                            <strong className={t.to === me?.id ? 'pos' : ''}>{name(t.to)}</strong>
                            <span style={{ marginLeft: 'auto', fontWeight: 700 }}>{eur(t.amount)}</span>
                            <button className="btn btn-secondary btn-sm" onClick={() => setSettlement({ event_id: pseudo ? null : event.id, from_person: t.from, to_person: t.to, amount: t.amount, due: t.amount })}>Salda</button>
                        </div>
                    ))}
                </div>
                <button className="btn btn-secondary btn-sm" style={{ marginTop: '0.75rem' }} onClick={() => setSettlement({ event_id: pseudo ? null : event.id })}>+ Saldo libero</button>
            </div>

            {/* Expenses */}
            <div className="glass-panel" style={{ padding: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <h3 style={{ margin: 0 }}>Spese ({expenses.length})</h3>
                    <button className="btn btn-primary btn-sm" onClick={() => setEditingExpense({})}><Plus size={14} /> Spesa</button>
                </div>
                <div className="table-wrap">
                    <table className="data-table">
                        <thead><tr><th>Data</th><th>Descrizione</th><th>Pagato da</th><th>Divisa tra</th><th className="num">Totale</th><th></th></tr></thead>
                        <tbody>
                            {expenses.map(e => (
                                <tr key={e.id}>
                                    <td className="muted" style={{ whiteSpace: 'nowrap' }}>{e.date}</td>
                                    <td>
                                        {e.description}
                                        {e.transaction_id && <Link2 size={12} className="muted" style={{ marginLeft: 6 }} title="Collegata a un movimento" />}
                                        {e.note && <div className="muted" style={{ fontSize: '0.78rem' }}>{e.note}</div>}
                                        {e.errors.length > 0 && <div className="neg" style={{ fontSize: '0.78rem' }}>{e.errors.join('. ')}</div>}
                                    </td>
                                    <td>{e.payers.map(p => e.payers.length > 1 ? `${name(p.person_id)} ${eur(p.amount)}` : name(p.person_id)).join(', ')}</td>
                                    <td style={{ fontSize: '0.82rem' }}>
                                        {Object.entries(e.owed).map(([pid, v]) => <span key={pid} style={{ marginRight: '0.6rem', whiteSpace: 'nowrap' }}>{name(pid)} <span className="muted">{eur(v)}</span></span>)}
                                    </td>
                                    <td className="num"><strong>{eur(e.total)}</strong></td>
                                    <td style={{ whiteSpace: 'nowrap' }}>
                                        <button className="btn-icon" onClick={() => setEditingExpense(e)} title="Modifica"><Edit2 size={14} /></button>
                                        <button className="btn-icon" style={{ color: 'var(--accent-red)' }} onClick={() => removeExpense(e)} title="Elimina"><Trash2 size={14} /></button>
                                    </td>
                                </tr>
                            ))}
                            {expenses.length === 0 && <tr><td colSpan={6} className="muted">Nessuna spesa. Aggiungine una o usa "Dividi" da Entrate/Uscite.</td></tr>}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Per person */}
            <div className="glass-panel" style={{ padding: '1.5rem' }}>
                <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}><Users size={20} /> Riepilogo per persona</h3>
                <div className="table-wrap">
                    <table className="data-table">
                        <thead><tr><th>Persona</th><th className="num">Ha pagato</th><th className="num">Sua quota</th><th className="num">Saldi dati</th><th className="num">Saldi ricevuti</th><th className="num">Netto</th></tr></thead>
                        <tbody>
                            {summary.balances.sort((a, b) => b.net - a.net).map(b => (
                                <tr key={b.person_id}>
                                    <td>{name(b.person_id)}</td>
                                    <td className="num">{eur(b.paid)}</td>
                                    <td className="num">{eur(b.owed)}</td>
                                    <td className="num">{eur(b.sent)}</td>
                                    <td className="num">{eur(b.received)}</td>
                                    <td className={`num ${signedClass(b.net)}`}><strong>{b.net > 0.004 ? '+' : ''}{eur(b.net)}</strong></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <p className="muted" style={{ fontSize: '0.78rem', marginBottom: 0 }}>Netto positivo = deve ricevere; negativo = deve dare.</p>
            </div>

            {/* Settlements */}
            <div className="glass-panel" style={{ padding: '1.5rem' }}>
                <h3 style={{ marginTop: 0 }}>Saldi registrati ({settlements.length})</h3>
                <div className="table-wrap">
                    <table className="data-table">
                        <thead><tr><th>Data</th><th>Da</th><th>A</th><th>Come</th><th>Nota</th><th className="num">Importo</th><th></th></tr></thead>
                        <tbody>
                            {settlements.map(s => (
                                <tr key={s.id}>
                                    <td className="muted">{s.date}</td>
                                    <td>{name(s.from_person)}</td>
                                    <td>{name(s.to_person)}</td>
                                    <td>{s.method || <span className="muted">—</span>}</td>
                                    <td>{s.note || <span className="muted">—</span>}</td>
                                    <td className="num">{eur(s.amount)}</td>
                                    <td style={{ whiteSpace: 'nowrap' }}>
                                        <button className="btn-icon" onClick={() => setSettlement(s)}><Edit2 size={14} /></button>
                                        <button className="btn-icon" style={{ color: 'var(--accent-red)' }} onClick={() => removeSettlement(s)}><Trash2 size={14} /></button>
                                    </td>
                                </tr>
                            ))}
                            {settlements.length === 0 && <tr><td colSpan={7} className="muted">Nessun saldo registrato.</td></tr>}
                        </tbody>
                    </table>
                </div>
            </div>

            {editingExpense && (
                <ExpenseEditor
                    expense={editingExpense.id ? editingExpense : null}
                    eventId={pseudo ? 'none' : event.id}
                    participants={pseudo ? (me ? [me] : []) : participants}
                    allPeople={allPeople}
                    me={me}
                    onClose={() => setEditingExpense(null)}
                    onSaved={() => { setEditingExpense(null); refresh(); }}
                />
            )}
            {settlement && (
                <SettlementForm
                    initial={settlement}
                    people={peopleInEvent.length ? peopleInEvent : allPeople}
                    onClose={() => setSettlement(null)}
                    onSaved={() => { setSettlement(null); refresh(); }}
                />
            )}
        </div>
    );
}
