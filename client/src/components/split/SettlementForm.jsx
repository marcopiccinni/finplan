import React, { useEffect, useState } from 'react';
import { X, Save } from 'lucide-react';
import { api, eur, today } from './api';

/**
 * Record (or edit) a payment between two people. The amount can differ from what is due
 * (partial payment, or more than due: the credit flips).
 * props: initial { id?, event_id, from_person, to_person, amount, due? }, people, onClose, onSaved
 */
export default function SettlementForm({ initial, people, onClose, onSaved }) {
    const [s, setS] = useState({
        from_person: initial.from_person || '',
        to_person: initial.to_person || '',
        amount: initial.amount ?? '',
        date: initial.date || today(),
        method: initial.method || '',
        note: initial.note || ''
    });
    const [methods, setMethods] = useState([]);
    useEffect(() => {
        api('/api/settings').then(st => setMethods((st.split_payment_methods || '').split(',').map(x => x.trim()).filter(Boolean))).catch(() => { });
    }, []);

    const due = initial.due;
    const diff = due != null && s.amount !== '' ? Number(s.amount) - due : 0;

    const save = async () => {
        try {
            const body = { ...s, event_id: initial.event_id ?? null };
            if (initial.id) await api(`/api/split/settlements/${initial.id}`, 'PUT', body);
            else await api('/api/split/settlements', 'POST', body);
            onSaved();
        } catch (err) { alert(err.message); }
    };

    return (
        <div className="modal-backdrop" onClick={onClose}>
            <div className="glass-panel modal" style={{ maxWidth: '560px' }} onClick={e => e.stopPropagation()}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <h3 style={{ margin: 0 }}>{initial.id ? 'Modifica saldo' : 'Registra saldo'}</h3>
                    <button className="btn-icon" onClick={onClose}><X size={20} /></button>
                </div>
                <div className="grid-form">
                    <div>
                        <label className="field-label">Chi paga</label>
                        <select value={s.from_person} onChange={e => setS({ ...s, from_person: e.target.value })}>
                            <option value="">—</option>
                            {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className="field-label">A chi</label>
                        <select value={s.to_person} onChange={e => setS({ ...s, to_person: e.target.value })}>
                            <option value="">—</option>
                            {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className="field-label">Importo versato (€)</label>
                        <input type="number" step="0.01" min="0" value={s.amount} onChange={e => setS({ ...s, amount: e.target.value })} autoFocus />
                    </div>
                    <div>
                        <label className="field-label">Data</label>
                        <input type="date" value={s.date} onChange={e => setS({ ...s, date: e.target.value })} />
                    </div>
                    <div>
                        <label className="field-label">Come</label>
                        <select value={s.method} onChange={e => setS({ ...s, method: e.target.value })}>
                            <option value="">—</option>
                            {methods.map(m => <option key={m} value={m}>{m}</option>)}
                            {s.method && !methods.includes(s.method) && <option value={s.method}>{s.method}</option>}
                        </select>
                    </div>
                    <div>
                        <label className="field-label">Nota</label>
                        <input value={s.note} onChange={e => setS({ ...s, note: e.target.value })} />
                    </div>
                </div>
                {due != null && (
                    <p style={{ fontSize: '0.85rem', marginBottom: 0 }} className={Math.abs(diff) < 0.005 ? 'pos' : 'muted'}>
                        Dovuto: {eur(due)}.{' '}
                        {diff < -0.004 && <>Saldo parziale: restano {eur(-diff)}.</>}
                        {diff > 0.004 && <>Versati {eur(diff)} in più: il credito si inverte.</>}
                        {Math.abs(diff) < 0.005 && <>Saldo completo.</>}
                    </p>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.25rem' }}>
                    <button className="btn btn-secondary" onClick={onClose}>Annulla</button>
                    <button className="btn btn-primary" onClick={save} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><Save size={16} /> Salva</button>
                </div>
            </div>
        </div>
    );
}
