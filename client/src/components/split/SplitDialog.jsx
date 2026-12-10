import React, { useEffect, useState } from 'react';
import { X, Users } from 'lucide-react';
import { api, eur } from './api';

/**
 * "Dividi" from the movements list: attach one or more bank movements to an event or to some people.
 * Default split: equal parts among the event participants (or among me + chosen people). Editable afterwards.
 */
export default function SplitDialog({ transactions, onClose, onDone }) {
    const [events, setEvents] = useState([]);
    const [people, setPeople] = useState([]);
    const [showClosed, setShowClosed] = useState(false);
    const [target, setTarget] = useState('');
    const [chosen, setChosen] = useState([]);
    const [merge, setMerge] = useState(false);
    const [newEvent, setNewEvent] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        api(`/api/split/events?includeClosed=${showClosed ? 1 : 0}`).then(ev => setEvents(ev.filter(e => !e.pseudo))).catch(() => { });
    }, [showClosed]);
    useEffect(() => { api('/api/people').then(setPeople).catch(() => { }); }, []);

    const total = transactions.reduce((t, x) => t + (x.direction === 'OUT' ? x.amount : -x.amount), 0);
    const others = people.filter(p => !p.is_me);
    const me = people.find(p => p.is_me);
    const ev = events.find(e => String(e.id) === String(target));

    const submit = async () => {
        setBusy(true);
        try {
            let eventId = target;
            if (target === 'new') {
                if (!newEvent.trim()) throw new Error("Dai un nome all'evento");
                const res = await api('/api/split/events', 'POST', { name: newEvent.trim(), date: transactions[0]?.date, people: [me?.id, ...chosen].filter(Boolean) });
                eventId = res.id;
            }
            const body = { transaction_ids: transactions.map(t => t.id), event_id: eventId || 'none', merge };
            if (!eventId || eventId === 'none') {
                if (!chosen.length) throw new Error('Scegli con chi dividere');
                body.people = chosen;
            }
            const res = await api('/api/split/from-transactions', 'POST', body);
            onDone(eventId && eventId !== 'none' ? Number(eventId) : 'none', res.created);
        } catch (err) { alert(err.message); }
        finally { setBusy(false); }
    };

    const needPeople = !target || target === 'none' || target === 'new';

    return (
        <div className="modal-backdrop" onClick={onClose}>
            <div className="glass-panel modal" style={{ maxWidth: '600px' }} onClick={e => e.stopPropagation()}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}><Users size={20} /> Dividi {transactions.length > 1 ? `${transactions.length} movimenti` : 'movimento'}</h3>
                    <button className="btn-icon" onClick={onClose}><X size={20} /></button>
                </div>
                <div style={{ fontSize: '0.9rem', marginBottom: '1rem' }} className="muted">
                    {transactions.slice(0, 4).map(t => <div key={t.id}>{t.date} · {t.description} · {eur(t.amount)}</div>)}
                    {transactions.length > 4 && <div>… e altri {transactions.length - 4}</div>}
                    {transactions.length > 1 && <div style={{ marginTop: '0.3rem' }}>Totale {eur(total)}</div>}
                </div>

                <label className="field-label">Evento</label>
                <select value={target} onChange={e => setTarget(e.target.value)}>
                    <option value="">Nessun evento (solo persone)</option>
                    <option value="new">+ Nuovo evento…</option>
                    {events.map(e => <option key={e.id} value={e.id}>{e.name}{e.closed ? ' (concluso)' : ''}</option>)}
                </select>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', marginTop: '0.4rem' }} className="muted">
                    <input type="checkbox" checked={showClosed} onChange={e => setShowClosed(e.target.checked)} /> Mostra eventi conclusi
                </label>

                {target === 'new' && (
                    <div style={{ marginTop: '0.75rem' }}>
                        <label className="field-label">Nome nuovo evento</label>
                        <input value={newEvent} onChange={e => setNewEvent(e.target.value)} placeholder="Es. Weekend in montagna" />
                    </div>
                )}

                {ev && <p className="muted" style={{ fontSize: '0.85rem' }}>Divisa in parti uguali tra: {ev.participants.map(p => p.name).join(', ')}</p>}

                {needPeople && (
                    <div style={{ marginTop: '0.75rem' }}>
                        <label className="field-label">{target === 'new' ? 'Partecipanti (oltre a te)' : 'Con chi (oltre a te)'}</label>
                        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                            {others.map(p => (
                                <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.9rem' }}>
                                    <input type="checkbox" checked={chosen.includes(p.id)} onChange={e => setChosen(e.target.checked ? [...chosen, p.id] : chosen.filter(x => x !== p.id))} />
                                    {p.name}
                                </label>
                            ))}
                            {others.length === 0 && <span className="muted" style={{ fontSize: '0.85rem' }}>Nessuna persona: aggiungile in Spese Condivise → Persone.</span>}
                        </div>
                    </div>
                )}

                {transactions.length > 1 && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.9rem', marginTop: '1rem' }}>
                        <input type="checkbox" checked={merge} onChange={e => setMerge(e.target.checked)} /> Unisci in un'unica spesa
                    </label>
                )}

                <p className="muted" style={{ fontSize: '0.8rem' }}>Pagato da te, diviso in parti uguali. Potrai modificare importi, quote e pagatori dopo.</p>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                    <button className="btn btn-secondary" onClick={onClose}>Annulla</button>
                    <button className="btn btn-primary" disabled={busy} onClick={submit}>Crea spesa condivisa</button>
                </div>
            </div>
        </div>
    );
}
