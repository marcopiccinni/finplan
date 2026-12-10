import React, { useState } from 'react';
import { X, Plus } from 'lucide-react';

// Conditions of a rule: rows joined by E (and) / O (or); each row can have several values (any of them).
export const COND_LABELS = { contains: 'contiene', not_contains: 'non contiene', starts: 'inizia con', exact: 'uguale a', regex: 'regex' };

export const condsOf = (r) => {
    if (Array.isArray(r?._conds) && r._conds.length) return r._conds;
    if (Array.isArray(r?.conditions)) return r.conditions;
    return r?.pattern ? [{ op: 'or', match_type: r.match_type || 'contains', values: [r.pattern] }] : [];
};

// Readable one-line text (for selects and confirmations)
export const condsText = (r) => condsOf(r).map((c, i) =>
    `${i ? (c.op === 'and' ? ' E ' : ' O ') : ''}${COND_LABELS[c.match_type]} ${c.values.map(v => `"${v}"`).join(' o ')}`).join('');

// Inline rendering for lists: contiene ENI o Q8  E  non contiene ENIGMA
export function CondText({ rule }) {
    const conds = condsOf(rule);
    return (
        <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '0.3rem', alignItems: 'baseline' }}>
            {conds.map((c, i) => (
                <React.Fragment key={i}>
                    {i > 0 && <span className={`chip ${c.op === 'and' ? 'blue' : 'yellow'}`} style={{ fontSize: '0.65rem', padding: '0 6px' }}>{c.op === 'and' ? 'E' : 'O'}</span>}
                    <span className="muted">{COND_LABELS[c.match_type]}</span>
                    {c.values.map((v, j) => (
                        <React.Fragment key={j}>
                            {j > 0 && <span className="muted">o</span>}
                            <strong style={{ color: c.match_type === 'not_contains' ? 'var(--accent-red)' : 'var(--accent-purple)' }}>{v}</strong>
                        </React.Fragment>
                    ))}
                </React.Fragment>
            ))}
        </span>
    );
}

// Chips input: Enter (or comma, except for regex) adds a value
function ValuesInput({ values, onChange, splitComma, placeholder }) {
    const [text, setText] = useState('');
    const add = (raw) => {
        const parts = (splitComma ? raw.split(',') : [raw]).map(v => v.trim()).filter(Boolean);
        if (!parts.length) return;
        onChange([...values, ...parts.filter(p => !values.some(v => v.toUpperCase() === p.toUpperCase()))]);
        setText('');
    };
    return (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', alignItems: 'center', flex: 1, minWidth: '200px', padding: '0.3rem 0.5rem', background: 'var(--bg-card)', border: '1px solid var(--glass-border)', borderRadius: '8px' }}>
            {values.map((v, i) => (
                <span key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', background: 'rgba(129,140,248,0.15)', padding: '2px 8px', borderRadius: '6px', fontSize: '0.85rem' }}>
                    {v}
                    <X size={12} style={{ cursor: 'pointer', opacity: 0.7 }} onClick={() => onChange(values.filter((_, j) => j !== i))} />
                </span>
            ))}
            <input value={text}
                onChange={e => { const v = e.target.value; if (splitComma && v.includes(',')) add(v); else setText(v); }}
                onKeyDown={e => {
                    if (e.key === 'Enter') { e.preventDefault(); add(text); }
                    if (e.key === 'Backspace' && !text && values.length) onChange(values.slice(0, -1));
                }}
                onBlur={() => add(text)}
                placeholder={values.length ? 'altro valore…' : placeholder}
                style={{ border: 'none', background: 'transparent', padding: '0.35rem 0.25rem', flex: 1, minWidth: '120px' }} />
        </div>
    );
}

export function ConditionsEditor({ conditions, onChange, placeholder }) {
    const conds = conditions.length ? conditions : [{ op: 'or', match_type: 'contains', values: [] }];
    const update = (i, patch) => onChange(conds.map((c, j) => j === i ? { ...c, ...patch } : c));
    const remove = (i) => onChange(conds.filter((_, j) => j !== i).map((c, j) => j === 0 ? { ...c, op: 'or' } : c));
    const hasAnd = conds.some((c, i) => i > 0 && c.op === 'and');
    const hasOr = conds.some((c, i) => i > 0 && c.op === 'or');
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
            {conds.map((c, i) => (
                <div key={i} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    {i === 0
                        ? <span className="muted" style={{ width: '64px', fontSize: '0.85rem' }}>Se</span>
                        : <select value={c.op} onChange={e => update(i, { op: e.target.value })} style={{ width: '64px', padding: '0.5rem' }} title="E = devono valere entrambe · O = basta una">
                            <option value="and">E</option>
                            <option value="or">O</option>
                        </select>}
                    <select value={c.match_type} onChange={e => update(i, { match_type: e.target.value })} style={{ width: '140px' }}>
                        {Object.entries(COND_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    <ValuesInput values={c.values} onChange={values => update(i, { values })} splitComma={c.match_type !== 'regex'}
                        placeholder={i === 0 ? placeholder : 'testo…'} />
                    {conds.length > 1 && <button type="button" className="btn-icon" title="Rimuovi condizione" onClick={() => remove(i)}><X size={15} /></button>}
                </div>
            ))}
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange([...conds, { op: 'and', match_type: 'contains', values: [] }])}>
                    <Plus size={13} /> Aggiungi corrispondenza
                </button>
                <span className="muted" style={{ fontSize: '0.75rem' }}>
                    Più valori sulla stessa riga: ne basta uno (separali con virgola o Invio).
                    {hasAnd && hasOr && ' Le condizioni con E vengono raggruppate prima di quelle con O.'}
                </span>
            </div>
        </div>
    );
}
