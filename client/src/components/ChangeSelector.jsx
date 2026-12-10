import React, { useState, useMemo, useEffect } from 'react';
import { RefreshCcw } from 'lucide-react';

// Preview of rule changes with per-row selection: apply only the chosen ones, optionally
// protect the others (marked as manual, so they are not proposed again).
const fmt = (x) => x ? [x.type, x.subcategory, x.description, x.note].filter(Boolean).join(' · ') : '';

// Short label of what changes, used to group/toggle similar rows at once
export const changeKind = (c) => {
    const b = c.before, a = c.after;
    if (a.type !== b.type) return `${b.type} → ${a.type}`;
    if ((a.subcategory || null) !== (b.subcategory || null)) return `${a.type}: sottocat. ${b.subcategory || '—'} → ${a.subcategory || '—'}`;
    if (a.description !== b.description) return 'Solo nome';
    return 'Solo nota';
};

export default function ChangeSelector({ rows, allIds, rules = [], busy, onApply, extraColumn }) {
    const ids = allIds || rows.map(r => r.id);
    const [excluded, setExcluded] = useState(new Set());
    const [protect, setProtect] = useState(false);
    useEffect(() => { setExcluded(new Set()); }, [ids.join(',')]);

    const ruleLabel = (id) => { const r = rules.find(x => x.id === id); return r ? `${r.parent_id ? '↳ ' : ''}${r.pattern}` : ''; };
    const groups = useMemo(() => {
        const m = new Map();
        rows.forEach(r => { const k = changeKind(r); m.set(k, [...(m.get(k) || []), r.id]); });
        return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
    }, [rows]);

    const toggle = (id) => setExcluded(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
    const setMany = (list, include) => setExcluded(s => { const n = new Set(s); list.forEach(id => include ? n.delete(id) : n.add(id)); return n; });
    const selected = ids.filter(id => !excluded.has(id));
    const allOn = excluded.size === 0;

    const apply = () => {
        const prot = protect ? ids.filter(id => excluded.has(id)) : [];
        const msg = `Aggiornare ${selected.length} movimenti` + (prot.length ? ` e lasciare com'erano (protetti) gli altri ${prot.length}?` : '?');
        if (!window.confirm(msg)) return;
        onApply(selected, prot);
    };

    return (
        <div>
            {groups.length > 1 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.6rem', alignItems: 'center' }}>
                    <span className="muted" style={{ fontSize: '0.8rem' }}>Per tipo di modifica:</span>
                    {groups.map(([k, list]) => {
                        const on = list.filter(id => !excluded.has(id)).length;
                        return (
                            <button key={k} className={`chip ${on === list.length ? 'green' : on === 0 ? '' : 'yellow'}`}
                                style={{ cursor: 'pointer', border: 'none', opacity: on === 0 ? 0.55 : 1 }}
                                onClick={() => setMany(list, on < list.length)} title="Clic per includere/escludere tutto il gruppo">
                                {k} ({on}/{list.length})
                            </button>
                        );
                    })}
                </div>
            )}
            <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
                <button className="btn btn-primary btn-sm" disabled={busy || selected.length === 0} onClick={apply}>
                    <RefreshCcw size={13} /> Applica ai {selected.length} selezionati
                </button>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }} title="I movimenti esclusi vengono segnati come modificati a mano: le regole non li cambieranno più (salvo 'Sovrascrivi modifiche manuali')">
                    <input type="checkbox" checked={protect} onChange={e => setProtect(e.target.checked)} />
                    Lascia così gli esclusi ({ids.length - selected.length}) anche in futuro
                </label>
                {allIds && allIds.length > rows.length && <span className="muted" style={{ fontSize: '0.78rem' }}>Mostrati {rows.length} di {allIds.length}: quelli non mostrati sono inclusi.</span>}
            </div>
            <div className="table-wrap" style={{ maxHeight: '420px', overflowY: 'auto' }}>
                <table className="data-table" style={{ fontSize: '0.82rem' }}>
                    <thead>
                        <tr>
                            <th style={{ width: '1%' }}><input type="checkbox" checked={allOn} ref={el => el && (el.indeterminate = !allOn && selected.length > 0)} onChange={() => setMany(ids, !allOn)} title="Seleziona tutti / nessuno" /></th>
                            <th>Data</th><th className="num">Importo</th><th>Descrizione bancaria</th><th>Adesso</th><th>Dopo</th>
                            {extraColumn ? <th>{extraColumn.title}</th> : <th>Regola</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map(c => {
                            const on = !excluded.has(c.id);
                            return (
                                <tr key={c.id} style={{ opacity: on ? 1 : 0.45, cursor: 'pointer' }} onClick={(e) => { if (e.target.tagName !== 'INPUT' && !e.target.closest('.no-row-toggle')) toggle(c.id); }}>
                                    <td><input type="checkbox" checked={on} onChange={() => toggle(c.id)} /></td>
                                    <td className="muted" style={{ whiteSpace: 'nowrap' }}>{c.date}</td>
                                    <td className={`num ${c.direction === 'IN' ? 'pos' : 'neg'}`}>€ {Number(c.amount).toFixed(2)}</td>
                                    <td className="muted" title={c.raw_description} style={{ maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.raw_description || '—'}</td>
                                    <td className="muted">{fmt(c.before)}</td>
                                    <td style={{ color: on ? 'var(--accent-yellow, #facc15)' : undefined, textDecoration: on ? 'none' : 'line-through' }}>{fmt(c.after)}</td>
                                    <td className="no-row-toggle" style={{ whiteSpace: 'nowrap' }}>{extraColumn ? extraColumn.render(c) : <span className="muted">{ruleLabel(c.rule_id)}</span>}</td>
                                </tr>
                            );
                        })}
                        {rows.length === 0 && <tr><td colSpan={7} className="muted">Nessuna modifica</td></tr>}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
