import React, { useEffect, useState } from 'react';
import { Users, CalendarDays, PieChart, Plus, Archive, ArchiveRestore, Trash2, Edit2, Save, X, ArrowRight, ChevronRight, ChevronDown } from 'lucide-react';
import { api, eur, today, personName, signedClass } from './split/api';
import EventDetail from './split/EventDetail';
import SettlementForm from './split/SettlementForm';

function EventsTab({ people, me, openEvent }) {
    const [events, setEvents] = useState([]);
    const [showClosed, setShowClosed] = useState(false);
    const [creating, setCreating] = useState(null);

    const load = () => api(`/api/split/events?includeClosed=${showClosed ? 1 : 0}`).then(setEvents).catch(err => alert(err.message));
    useEffect(() => { load(); }, [showClosed]);

    const create = async () => {
        try {
            if (!creating.name.trim()) return alert('Nome obbligatorio');
            const { id } = await api('/api/split/events', 'POST', creating);
            setCreating(null);
            openEvent(id);
        } catch (err) { alert(err.message); }
    };

    return (
        <div className="glass-panel" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.9rem' }}>
                    <input type="checkbox" checked={showClosed} onChange={e => setShowClosed(e.target.checked)} /> Mostra eventi conclusi
                </label>
                <button className="btn btn-primary" onClick={() => setCreating({ name: '', date: today(), description: '', settle_mode: 'simplified', people: me ? [me.id] : [] })} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Plus size={16} /> Nuovo evento
                </button>
            </div>

            {creating && (
                <div style={{ padding: '1rem', marginBottom: '1rem', background: 'rgba(255,255,255,0.03)', borderRadius: '10px' }}>
                    <div className="grid-form">
                        <div><label className="field-label">Nome</label><input value={creating.name} onChange={e => setCreating({ ...creating, name: e.target.value })} placeholder="Es. Vacanza Sardegna" autoFocus /></div>
                        <div><label className="field-label">Data</label><input type="date" value={creating.date} onChange={e => setCreating({ ...creating, date: e.target.value })} /></div>
                        <div>
                            <label className="field-label">Calcolo debiti</label>
                            <select value={creating.settle_mode} onChange={e => setCreating({ ...creating, settle_mode: e.target.value })}>
                                <option value="simplified">Semplificato (meno trasferimenti)</option>
                                <option value="direct">Diretto (paghi chi ha anticipato)</option>
                            </select>
                        </div>
                        <div><label className="field-label">Descrizione</label><input value={creating.description} onChange={e => setCreating({ ...creating, description: e.target.value })} /></div>
                    </div>
                    <label className="field-label" style={{ marginTop: '0.75rem' }}>Partecipanti</label>
                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                        {people.map(p => (
                            <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.9rem' }}>
                                <input type="checkbox" checked={creating.people.includes(p.id)} onChange={e => setCreating({ ...creating, people: e.target.checked ? [...creating.people, p.id] : creating.people.filter(x => x !== p.id) })} />
                                {p.name}
                            </label>
                        ))}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.75rem' }}>
                        <button className="btn btn-secondary btn-sm" onClick={() => setCreating(null)}>Annulla</button>
                        <button className="btn btn-primary btn-sm" onClick={create}>Crea</button>
                    </div>
                </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', gap: '1rem' }}>
                {events.map(ev => (
                    <div key={ev.id} className="stat-card" onClick={() => openEvent(ev.id)} style={{ padding: '1.1rem', cursor: 'pointer', opacity: ev.closed ? 0.7 : 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'flex-start' }}>
                            <strong style={{ fontSize: '1.05rem' }}>{ev.name}</strong>
                            {ev.closed ? <span className="chip yellow">Concluso</span> : ev.pseudo ? <span className="chip">Senza evento</span> : null}
                        </div>
                        <div className="muted" style={{ fontSize: '0.8rem', margin: '0.3rem 0 0.8rem' }}>
                            {ev.date && <>{ev.date} · </>}{ev.expenses_count} spese{ev.participants.length > 0 && <> · {ev.participants.map(p => p.name).join(', ')}</>}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
                            <span>Totale <strong>{eur(ev.total)}</strong></span>
                            <span className={signedClass(ev.my_net)}>{ev.my_net > 0.004 ? 'Ricevi ' : ev.my_net < -0.004 ? 'Devi ' : 'In pari'}{Math.abs(ev.my_net) > 0.004 && <strong>{eur(Math.abs(ev.my_net))}</strong>}</span>
                        </div>
                        {ev.open > 0.004 && <div className="muted" style={{ fontSize: '0.78rem', marginTop: '0.3rem' }}>Da saldare nel gruppo: {eur(ev.open)}</div>}
                    </div>
                ))}
                {events.length === 0 && <p className="muted">Nessun evento{showClosed ? '' : ' aperto'}.</p>}
            </div>
        </div>
    );
}

function PeopleTab({ people, reload }) {
    const [all, setAll] = useState([]);
    const [name, setName] = useState('');
    const [editing, setEditing] = useState(null);

    const load = () => api('/api/people?includeArchived=1').then(setAll).catch(() => { });
    useEffect(() => { load(); }, [people]);

    const run = async (fn) => { try { await fn(); reload(); load(); } catch (err) { alert(err.message); } };

    return (
        <div className="glass-panel" style={{ padding: '1.5rem', maxWidth: '760px' }}>
            <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.25rem' }}>
                <input value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && name.trim() && run(async () => { await api('/api/people', 'POST', { name }); setName(''); })} placeholder="Nome nuova persona" />
                <button className="btn btn-primary" onClick={() => name.trim() && run(async () => { await api('/api/people', 'POST', { name }); setName(''); })}><Plus size={16} /></button>
            </div>
            <table className="data-table">
                <tbody>
                    {all.map(p => (
                        <tr key={p.id} style={{ opacity: p.archived ? 0.5 : 1 }}>
                            <td>
                                {editing?.id === p.id ? (
                                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                                        <input className="input-sm" value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} autoFocus onKeyDown={e => e.key === 'Enter' && run(async () => { await api(`/api/people/${p.id}`, 'PUT', { name: editing.name }); setEditing(null); })} />
                                        <button className="btn-icon" onClick={() => run(async () => { await api(`/api/people/${p.id}`, 'PUT', { name: editing.name }); setEditing(null); })}><Save size={14} /></button>
                                        <button className="btn-icon" onClick={() => setEditing(null)}><X size={14} /></button>
                                    </div>
                                ) : (
                                    <>{p.name} {p.is_me ? <span className="chip blue">tu</span> : null} {p.archived ? <span className="chip">archiviato</span> : null}</>
                                )}
                            </td>
                            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                <button className="btn-icon" title="Rinomina" onClick={() => setEditing({ id: p.id, name: p.name })}><Edit2 size={14} /></button>
                                {!p.is_me && (p.archived
                                    ? <button className="btn-icon" title="Ripristina" onClick={() => run(() => api(`/api/people/${p.id}`, 'PUT', { archived: false }))}><ArchiveRestore size={14} /></button>
                                    : <button className="btn-icon" title="Archivia (nasconde dalle selezioni)" onClick={() => run(() => api(`/api/people/${p.id}`, 'PUT', { archived: true }))}><Archive size={14} /></button>)}
                                {!p.is_me && !p.usage && <button className="btn-icon" style={{ color: 'var(--accent-red)' }} title="Elimina" onClick={() => window.confirm(`Eliminare ${p.name}?`) && run(() => api(`/api/people/${p.id}`, 'DELETE'))}><Trash2 size={14} /></button>}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <p className="muted" style={{ fontSize: '0.8rem' }}>"Io" sei tu ed è sempre presente: è il riferimento del riepilogo "Solo con me". Puoi rinominarlo.</p>
        </div>
    );
}

function SummaryTab({ people, me, openEvent }) {
    const [mode, setMode] = useState('simplified');
    const [includeClosed, setIncludeClosed] = useState(true);
    const [focus, setFocus] = useState('me'); // 'me' | person id | 'all'
    const [data, setData] = useState(null);
    const [expanded, setExpanded] = useState({});
    const [settlement, setSettlement] = useState(null);

    const load = () => {
        const q = new URLSearchParams({ mode, includeClosed: includeClosed ? '1' : '0' });
        if (focus !== 'me' && focus !== 'all') q.set('person', focus);
        api(`/api/split/summary?${q}`).then(setData).catch(err => alert(err.message));
    };
    useEffect(() => { load(); }, [mode, includeClosed, focus]);

    if (!data) return <div className="glass-panel" style={{ padding: '2rem' }}>Caricamento…</div>;
    const allPeople = data.people;
    const name = (id) => personName(allPeople, id);
    const focusId = data.focus_person;
    const totalIn = data.focus.filter(f => f.amount > 0).reduce((t, f) => t + f.amount, 0);
    const totalOut = data.focus.filter(f => f.amount < 0).reduce((t, f) => t - f.amount, 0);

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <div className="tabs">
                    <button className={`tab ${focus === 'me' ? 'active' : ''}`} onClick={() => setFocus('me')}>Solo con me</button>
                    <button className={`tab ${focus === 'all' ? 'active' : ''}`} onClick={() => setFocus('all')}>Tutti</button>
                </div>
                <select value={focus === 'me' || focus === 'all' ? '' : focus} onChange={e => setFocus(e.target.value || 'me')} style={{ maxWidth: '200px' }}>
                    <option value="">Dal punto di vista di…</option>
                    {people.filter(p => !p.is_me).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <div className="tabs">
                    <button className={`tab ${mode === 'simplified' ? 'active' : ''}`} onClick={() => setMode('simplified')}>Semplificata</button>
                    <button className={`tab ${mode === 'direct' ? 'active' : ''}`} onClick={() => setMode('direct')}>Diretta</button>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.9rem' }}>
                    <input type="checkbox" checked={includeClosed} onChange={e => setIncludeClosed(e.target.checked)} /> Includi eventi conclusi
                </label>
            </div>

            {focus !== 'all' ? (
                <div className="glass-panel" style={{ padding: '1.5rem' }}>
                    <h3 style={{ marginTop: 0 }}>Posizione di {name(focusId)} con ciascuno</h3>
                    <div style={{ display: 'flex', gap: '2rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
                        <div><div className="muted" style={{ fontSize: '0.8rem' }}>Deve ricevere</div><div className="pos" style={{ fontSize: '1.3rem', fontWeight: 700 }}>{eur(totalIn)}</div></div>
                        <div><div className="muted" style={{ fontSize: '0.8rem' }}>Deve dare</div><div className="neg" style={{ fontSize: '1.3rem', fontWeight: 700 }}>{eur(totalOut)}</div></div>
                        <div><div className="muted" style={{ fontSize: '0.8rem' }}>Netto</div><div className={signedClass(totalIn - totalOut)} style={{ fontSize: '1.3rem', fontWeight: 700 }}>{eur(totalIn - totalOut)}</div></div>
                    </div>
                    <div className="table-wrap">
                        <table className="data-table">
                            <thead><tr><th>Persona</th><th className="num">Importo</th><th></th></tr></thead>
                            <tbody>
                                {data.focus.map(f => (
                                    <React.Fragment key={f.person_id}>
                                        <tr>
                                            <td>
                                                <button className="btn-icon" onClick={() => setExpanded({ ...expanded, [f.person_id]: !expanded[f.person_id] })}>
                                                    {expanded[f.person_id] ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                                </button>
                                                {f.amount > 0 ? <><strong>{name(f.person_id)}</strong> deve a {name(focusId)}</> : f.amount < 0 ? <>{name(focusId)} deve a <strong>{name(f.person_id)}</strong></> : <>{name(f.person_id)} · in pari</>}
                                            </td>
                                            <td className={`num ${signedClass(f.amount)}`}><strong>{eur(Math.abs(f.amount))}</strong></td>
                                            <td style={{ textAlign: 'right' }}>
                                                {Math.abs(f.amount) > 0.004 && (
                                                    <button className="btn btn-secondary btn-sm" onClick={() => setSettlement({
                                                        event_id: null,
                                                        from_person: f.amount > 0 ? f.person_id : focusId,
                                                        to_person: f.amount > 0 ? focusId : f.person_id,
                                                        amount: Math.abs(f.amount), due: Math.abs(f.amount)
                                                    })}>Salda</button>
                                                )}
                                            </td>
                                        </tr>
                                        {expanded[f.person_id] && f.events.map((e, i) => (
                                            <tr key={i} style={{ fontSize: '0.85rem' }}>
                                                <td style={{ paddingLeft: '2.5rem' }}>
                                                    {e.event_id ? <a style={{ cursor: 'pointer', color: 'var(--accent-blue)' }} onClick={() => openEvent(e.event_id)}>{e.name}</a> : <a style={{ cursor: 'pointer', color: 'var(--accent-blue)' }} onClick={() => openEvent('none')}>{e.name}</a>}
                                                </td>
                                                <td className={`num ${signedClass(e.amount)}`}>{e.amount > 0 ? '+' : ''}{eur(e.amount)}</td>
                                                <td></td>
                                            </tr>
                                        ))}
                                    </React.Fragment>
                                ))}
                                {data.focus.length === 0 && <tr><td colSpan={3} className="muted">Nessun debito o credito.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                    <p className="muted" style={{ fontSize: '0.78rem', marginBottom: 0 }}>
                        Somma, evento per evento, dei trasferimenti che coinvolgono {name(focusId)} nella modalità scelta. Un "Salda" da qui registra un saldo generale (senza evento).
                    </p>
                </div>
            ) : (
                <>
                    <div className="glass-panel" style={{ padding: '1.5rem' }}>
                        <h3 style={{ marginTop: 0 }}>Trasferimenti complessivi</h3>
                        {data.overall.transfers.length === 0 && <p className="muted">Tutti in pari.</p>}
                        {data.overall.transfers.map((t, i) => (
                            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.5rem 0', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                                <strong>{name(t.from)}</strong> <ArrowRight size={14} className="muted" /> <strong>{name(t.to)}</strong>
                                <span style={{ marginLeft: 'auto', fontWeight: 700 }}>{eur(t.amount)}</span>
                                <button className="btn btn-secondary btn-sm" onClick={() => setSettlement({ event_id: null, from_person: t.from, to_person: t.to, amount: t.amount, due: t.amount })}>Salda</button>
                            </div>
                        ))}
                        <p className="muted" style={{ fontSize: '0.78rem', marginBottom: 0 }}>Calcolati su tutte le spese e i saldi insieme{mode === 'simplified' ? ', con il minor numero di trasferimenti' : ''}.</p>
                    </div>
                    <div className="glass-panel" style={{ padding: '1.5rem' }}>
                        <h3 style={{ marginTop: 0 }}>Riepilogo per persona</h3>
                        <div className="table-wrap">
                            <table className="data-table">
                                <thead><tr><th>Persona</th><th className="num">Ha pagato</th><th className="num">Sua quota</th><th className="num">Saldi dati</th><th className="num">Saldi ricevuti</th><th className="num">Netto</th></tr></thead>
                                <tbody>
                                    {[...data.overall.balances].sort((a, b) => b.net - a.net).map(b => (
                                        <tr key={b.person_id}>
                                            <td>{name(b.person_id)}</td>
                                            <td className="num">{eur(b.paid)}</td>
                                            <td className="num">{eur(b.owed)}</td>
                                            <td className="num">{eur(b.sent)}</td>
                                            <td className="num">{eur(b.received)}</td>
                                            <td className={`num ${signedClass(b.net)}`}><strong>{eur(b.net)}</strong></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                    <div className="glass-panel" style={{ padding: '1.5rem' }}>
                        <h3 style={{ marginTop: 0 }}>Per evento</h3>
                        <div className="table-wrap">
                            <table className="data-table">
                                <thead><tr><th>Evento</th><th className="num">Totale</th><th className="num">Da saldare</th><th>Trasferimenti</th></tr></thead>
                                <tbody>
                                    {data.byEvent.map(g => (
                                        <tr key={g.id ?? 'none'}>
                                            <td><a style={{ cursor: 'pointer', color: 'var(--accent-blue)' }} onClick={() => openEvent(g.id ?? 'none')}>{g.name}</a> {g.closed ? <span className="chip yellow">Concluso</span> : null}</td>
                                            <td className="num">{eur(g.total)}</td>
                                            <td className={`num ${g.open > 0.004 ? 'neg' : 'pos'}`}>{eur(g.open)}</td>
                                            <td style={{ fontSize: '0.82rem' }}>{g.transfers.map((t, i) => <div key={i}>{name(t.from)} → {name(t.to)} {eur(t.amount)}</div>)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            )}

            {settlement && (
                <SettlementForm initial={settlement} people={allPeople.filter(p => !p.archived)} onClose={() => setSettlement(null)} onSaved={() => { setSettlement(null); load(); }} />
            )}
        </div>
    );
}

export default function SharedExpenses({ openEventId, clearOpenEvent }) {
    const [tab, setTab] = useState('events');
    const [eventId, setEventId] = useState(openEventId || null);
    const [people, setPeople] = useState([]);
    const [allPeople, setAllPeople] = useState([]);
    const [version, setVersion] = useState(0);

    const loadPeople = () => Promise.all([api('/api/people'), api('/api/people?includeArchived=1')])
        .then(([active, all]) => { setPeople(active); setAllPeople(all); }).catch(() => { });
    useEffect(() => { loadPeople(); }, []);
    useEffect(() => {
        if (openEventId) { setEventId(openEventId); setTab('events'); clearOpenEvent && clearOpenEvent(); }
    }, [openEventId]);

    const me = allPeople.find(p => p.is_me);
    const openEvent = (id) => { setEventId(id); setTab('events'); };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', paddingBottom: '4rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.6rem' }}><Users size={26} style={{ color: 'var(--accent-green)' }} /> Spese Condivise</h2>
                <div className="tabs">
                    <button className={`tab ${tab === 'events' ? 'active' : ''}`} onClick={() => { setTab('events'); setEventId(null); }}><CalendarDays size={15} /> Eventi</button>
                    <button className={`tab ${tab === 'summary' ? 'active' : ''}`} onClick={() => setTab('summary')}><PieChart size={15} /> Riepilogo</button>
                    <button className={`tab ${tab === 'people' ? 'active' : ''}`} onClick={() => setTab('people')}><Users size={15} /> Persone</button>
                </div>
            </div>

            {tab === 'events' && (eventId
                ? <EventDetail key={`${eventId}-${version}`} eventId={eventId} allPeople={allPeople} me={me} onBack={() => setEventId(null)} onChanged={loadPeople} />
                : <EventsTab people={people} me={me} openEvent={openEvent} />)}
            {tab === 'summary' && <SummaryTab people={people} me={me} openEvent={openEvent} />}
            {tab === 'people' && <PeopleTab people={people} reload={() => { loadPeople(); setVersion(v => v + 1); }} />}
        </div>
    );
}
