import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { api } from './RulesManager';
import ChangeSelector from './ChangeSelector';

// Detail of one rule: movements it matches, who classifies them now and what re-applying would change
const fmt = (x) => x ? [x.type, x.subcategory, x.description, x.note].filter(Boolean) : [];
const eur = (n) => `€ ${Number(n).toFixed(2)}`;

export default function RuleMovements({ ruleId, onClose, onGoToRule, onApplied }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);
    const [filter, setFilter] = useState('changes'); // all | changes | lost
    const [includeManual, setIncludeManual] = useState(false);
    const [busy, setBusy] = useState(false);

    const load = () => {
        setError(null);
        api(`/api/rules/${ruleId}/movements`).then(d => {
            setData(d);
            setFilter(f => f === 'changes' && d.changes + d.manualChanges === 0 ? 'all' : f);
        }).catch(e => setError(e.message));
    };
    useEffect(load, [ruleId]);

    if (error) return <div className="muted" style={{ padding: '0.75rem' }}>{error}</div>;
    if (!data) return <div className="muted" style={{ padding: '0.75rem' }}>Caricamento…</div>;

    const items = data.items.filter(i =>
        filter === 'all' ? true :
        filter === 'changes' ? i.changed && (includeManual || !i.manual) :
        !i.wins);
    const toApply = data.items.filter(i => i.changed && (includeManual || !i.manual));

    const apply = async (ids, protectIds) => {
        setBusy(true);
        try {
            const res = await api('/api/rules/apply', 'POST', { ids, protectIds, overwriteManual: includeManual, dryRun: false });
            alert(`Aggiornati ${res.changed} movimenti` + (res.protected ? `, ${res.protected} lasciati così` : '') + '.');
            load();
            onApplied && onApplied();
        } catch (e) { alert(e.message); }
        finally { setBusy(false); }
    };

    const statusCell = (i) => (
        <>
            {i.wins
                ? <span className="chip green">questa regola</span>
                : i.winner
                    ? <span className="chip yellow" style={{ cursor: 'pointer' }} onClick={() => onGoToRule(i.winner.id)} title="Vai alla regola">
                        {i.winner.parent_id ? '↳ ' : ''}«{i.winner.pattern}»{i.winner.category_name ? ` → ${i.winner.category_name}` : ''}
                    </span>
                    : <span className="chip">nessuna (regola disattivata)</span>}
            {i.manual && <span className="chip blue" style={{ marginLeft: '0.3rem' }} title="Modificato a mano">manuale</span>}
        </>
    );

    const tab = (id, label) => (
        <button className={`tab ${filter === id ? 'active' : ''}`} onClick={() => setFilter(id)}>{label}</button>
    );

    return (
        <div style={{ margin: '0.25rem 0 0.75rem 1.75rem', padding: '0.9rem', background: 'rgba(0,0,0,0.22)', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.06)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
                <strong>Movimenti di «{data.rule.pattern}»</strong>
                <span className="muted" style={{ fontSize: '0.8rem' }}>
                    {data.total} corrispondono · {data.wins} classificati da questa regola · {data.changes} cambierebbero
                    {data.manualChanges > 0 && ` (+${data.manualChanges} modificati a mano)`}
                    {data.total > data.items.length && ` · mostrati i ${data.items.length} più recenti`}
                </span>
                <button className="btn-icon" onClick={onClose} style={{ marginLeft: 'auto' }} title="Chiudi"><X size={16} /></button>
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
                <div className="tabs">
                    {tab('changes', `Cambierebbero (${data.changes + (includeManual ? data.manualChanges : 0)})`)}
                    {tab('lost', `Presi da altre regole (${data.total - data.wins})`)}
                    {tab('all', `Tutti (${data.total})`)}
                </div>
                {data.manualChanges > 0 && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.82rem' }}>
                        <input type="checkbox" checked={includeManual} onChange={e => setIncludeManual(e.target.checked)} /> includi modificati a mano
                    </label>
                )}

            </div>
            {filter === 'changes' ? (
                <ChangeSelector rows={toApply} busy={busy} onApply={apply} extraColumn={{ title: 'Classificato da', render: statusCell }} />
            ) : (
            <div className="table-wrap" style={{ maxHeight: '360px', overflowY: 'auto' }}>
                <table className="data-table" style={{ fontSize: '0.82rem' }}>
                    <thead><tr><th>Data</th><th className="num">Importo</th><th>Descrizione bancaria</th><th>Adesso</th><th>Dopo</th><th>Stato</th></tr></thead>
                    <tbody>
                        {items.map(i => {
                            const now = fmt(i.before), after = fmt(i.after);
                            return (
                                <tr key={i.id}>
                                    <td className="muted" style={{ whiteSpace: 'nowrap' }}>{i.date}</td>
                                    <td className={`num ${i.direction === 'IN' ? 'pos' : 'neg'}`}>{eur(i.amount)}</td>
                                    <td className="muted" title={i.raw_description} style={{ maxWidth: '260px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.raw_description || '—'}</td>
                                    <td>{now.join(' · ')}</td>
                                    <td>{i.changed
                                        ? <span style={{ color: 'var(--accent-yellow, #facc15)' }}>{after.join(' · ')}</span>
                                        : <span className="muted">invariato</span>}</td>
                                    <td style={{ whiteSpace: 'nowrap' }}>
                                        {i.wins
                                            ? <span className="chip green">questa regola</span>
                                            : i.winner
                                                ? <span className="chip yellow" style={{ cursor: 'pointer' }} onClick={() => onGoToRule(i.winner.id)} title="Vai alla regola">
                                                    {i.winner.parent_id ? '↳ ' : ''}«{i.winner.pattern}»{i.winner.category_name ? ` → ${i.winner.category_name}` : ''}
                                                </span>
                                                : <span className="chip">nessuna (regola disattivata)</span>}
                                        {i.manual && <span className="chip blue" style={{ marginLeft: '0.3rem' }} title="Modificato a mano: non viene sovrascritto senza conferma">manuale</span>}
                                    </td>
                                </tr>
                            );
                        })}
                        {items.length === 0 && <tr><td colSpan={6} className="muted">Nessun movimento in questo elenco</td></tr>}
                    </tbody>
                </table>
            </div>
            )}
        </div>
    );
}
