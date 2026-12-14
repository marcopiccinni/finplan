import React, { useState, useEffect, useRef } from 'react';
import { Search, X, Sigma, CalendarRange } from 'lucide-react';

export const MONTHS_SHORT = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
export const MONTHS_LONG = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
export const eur = (n) => `€ ${Number(n || 0).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const monthLabel = (ym) => ym ? `${MONTHS_SHORT[parseInt(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}` : '—';
const thisMonth = () => new Date().toISOString().slice(0, 7);

export const emptyRecurring = () => ({
    name: '', category: '', subcategory: '', note: '', amount: '', min_amount: '', max_amount: '', day_of_month: 1,
    schedule_mode: 'interval', interval_months: 1, months: [], start_month: '', end_month: '',
    is_average: false, average_sources: [], average_window: 12
});

// Template from the API → form state
export const toForm = (t) => ({
    ...emptyRecurring(), ...t,
    subcategory: t.subcategory || '', note: t.note || '',
    min_amount: t.min_amount ?? '', max_amount: t.max_amount ?? '',
    months: t.months_list || [], start_month: t.start_month || '', end_month: t.end_month || '',
    is_average: !!t.is_average, average_sources: t.average_sources || []
});

// Pick real movement names, filtered while typing
function NamePicker({ value, onChange }) {
    const [q, setQ] = useState('');
    const [options, setOptions] = useState([]);
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);
    const box = useRef(null);

    useEffect(() => {
        const t = setTimeout(() => {
            fetch(`/api/transactions/names?direction=OUT&limit=40&q=${encodeURIComponent(q)}`).then(r => r.json())
                .then(list => { setOptions(Array.isArray(list) ? list : []); setActive(0); }).catch(() => setOptions([]));
        }, 200);
        return () => clearTimeout(t);
    }, [q]);
    useEffect(() => {
        const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, []);

    const available = options.filter(o => !value.some(v => v.toLowerCase() === o.name.toLowerCase()));
    const add = (name) => { onChange([...value, name]); setQ(''); setActive(0); };

    return (
        <div ref={box} style={{ position: 'relative' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', alignItems: 'center', padding: '0.3rem 0.5rem', background: 'var(--bg-card)', border: '1px solid var(--glass-border)', borderRadius: '8px' }}>
                {value.map(v => (
                    <span key={v} style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', background: 'rgba(129,140,248,0.15)', padding: '2px 8px', borderRadius: '6px', fontSize: '0.85rem' }}>
                        {v}<X size={12} style={{ cursor: 'pointer', opacity: 0.7 }} onClick={() => onChange(value.filter(x => x !== v))} />
                    </span>
                ))}
                <Search size={14} style={{ opacity: 0.5 }} />
                <input value={q} onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
                    onKeyDown={e => {
                        if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(a + 1, available.length - 1)); }
                        if (e.key === 'ArrowUp') { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
                        if (e.key === 'Enter') { e.preventDefault(); if (available[active]) add(available[active].name); }
                        if (e.key === 'Backspace' && !q && value.length) onChange(value.slice(0, -1));
                        if (e.key === 'Escape') setOpen(false);
                    }}
                    placeholder={value.length ? 'aggiungi un\'altra spesa…' : 'Cerca tra i nomi dei movimenti…'}
                    style={{ border: 'none', background: 'transparent', padding: '0.35rem 0.25rem', flex: 1, minWidth: '160px' }} />
            </div>
            {open && available.length > 0 && (
                <div style={{ position: 'absolute', zIndex: 20, left: 0, right: 0, top: 'calc(100% + 4px)', maxHeight: '260px', overflowY: 'auto', background: '#1e293b', border: '1px solid var(--glass-border)', borderRadius: '8px', boxShadow: '0 8px 24px rgba(0,0,0,0.4)' }}>
                    {available.map((o, i) => (
                        <div key={o.name} onMouseDown={e => { e.preventDefault(); add(o.name); }} onMouseEnter={() => setActive(i)}
                            style={{ padding: '0.45rem 0.75rem', cursor: 'pointer', display: 'flex', gap: '0.75rem', alignItems: 'baseline', background: i === active ? 'rgba(129,140,248,0.18)' : 'transparent' }}>
                            <span style={{ flex: 1 }}>{o.name}</span>
                            <span className="muted" style={{ fontSize: '0.75rem', whiteSpace: 'nowrap' }}>{o.category} · {o.count}× · {eur(o.total)} · ult. {o.last_date}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

// Schedule: every N months, every N years, or specific months of the year
function ScheduleEditor({ value, onChange }) {
    const set = (patch) => onChange({ ...value, ...patch });
    const n = parseInt(value.interval_months) || 1;
    const kind = value.schedule_mode === 'months' ? 'months' : (n >= 12 && n % 12 === 0 ? 'years' : 'monthsN');
    const startMonthNum = value.start_month ? parseInt(value.start_month.slice(5, 7)) : new Date().getMonth() + 1;
    const startYear = value.start_month ? parseInt(value.start_month.slice(0, 4)) : new Date().getFullYear();
    const presets = [[1, 'Mensile'], [2, 'Bimestrale'], [3, 'Trimestrale'], [4, 'Quadrimestrale'], [6, 'Semestrale']];

    const setKind = (k) => {
        if (k === 'months') set({ schedule_mode: 'months', months: value.months?.length ? value.months : [startMonthNum] });
        else if (k === 'years') set({ schedule_mode: 'interval', interval_months: 12, start_month: value.start_month || thisMonth() });
        else set({ schedule_mode: 'interval', interval_months: 1 });
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div className="tabs" style={{ alignSelf: 'flex-start' }}>
                <button type="button" className={`tab ${kind === 'monthsN' ? 'active' : ''}`} onClick={() => setKind('monthsN')}>Ogni N mesi</button>
                <button type="button" className={`tab ${kind === 'years' ? 'active' : ''}`} onClick={() => setKind('years')}>Ogni N anni</button>
                <button type="button" className={`tab ${kind === 'months' ? 'active' : ''}`} onClick={() => setKind('months')}>Mesi specifici</button>
            </div>

            {kind === 'monthsN' && (
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <div>
                        <label className="field-label">Ogni quanti mesi</label>
                        <input type="number" min="1" max="120" value={n} onChange={e => set({ interval_months: Math.max(1, parseInt(e.target.value) || 1), start_month: value.start_month || thisMonth() })} style={{ width: '90px' }} />
                    </div>
                    <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', paddingBottom: '0.4rem' }}>
                        {presets.map(([v, l]) => (
                            <button type="button" key={v} className={`chip ${n === v ? 'blue' : ''}`} style={{ cursor: 'pointer', border: 'none' }}
                                onClick={() => set({ interval_months: v, start_month: v > 1 ? (value.start_month || thisMonth()) : value.start_month })}>{l}</button>
                        ))}
                    </div>
                    {n > 1 && (
                        <div>
                            <label className="field-label">Prima scadenza</label>
                            <input type="month" value={value.start_month || thisMonth()} onChange={e => set({ start_month: e.target.value })} style={{ width: '170px' }} />
                        </div>
                    )}
                </div>
            )}

            {kind === 'years' && (
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                    <div>
                        <label className="field-label">Ogni quanti anni</label>
                        <input type="number" min="1" max="20" value={n / 12} onChange={e => set({ interval_months: 12 * Math.max(1, parseInt(e.target.value) || 1) })} style={{ width: '90px' }} />
                    </div>
                    <div>
                        <label className="field-label">Mese di fatturazione</label>
                        <select value={startMonthNum} onChange={e => set({ start_month: `${startYear}-${String(e.target.value).padStart(2, '0')}` })} style={{ width: '150px' }}>
                            {MONTHS_LONG.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                        </select>
                    </div>
                    <div>
                        <label className="field-label">{n > 12 ? 'Anno della prossima' : 'A partire dal'}</label>
                        <input type="number" min="2000" max="2100" value={startYear} onChange={e => set({ start_month: `${parseInt(e.target.value) || startYear}-${String(startMonthNum).padStart(2, '0')}` })} style={{ width: '100px' }} />
                    </div>
                </div>
            )}

            {kind === 'months' && (
                <div>
                    <label className="field-label">In quali mesi (ogni anno)</label>
                    <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                        {MONTHS_SHORT.map((m, i) => {
                            const on = (value.months || []).includes(i + 1);
                            return (
                                <button type="button" key={m} className={`chip ${on ? 'blue' : ''}`} style={{ cursor: 'pointer', border: 'none', minWidth: '44px', opacity: on ? 1 : 0.6 }}
                                    onClick={() => set({ months: on ? value.months.filter(x => x !== i + 1) : [...(value.months || []), i + 1].sort((a, b) => a - b) })}>{m}</button>
                            );
                        })}
                    </div>
                </div>
            )}

            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div>
                    <label className="field-label">Giorno</label>
                    <input type="number" min="1" max="31" value={value.day_of_month || ''} onChange={e => set({ day_of_month: e.target.value })} style={{ width: '80px' }} />
                </div>
                {(kind === 'months' || n === 1) && (
                    <div>
                        <label className="field-label">Dal (facoltativo)</label>
                        <input type="month" value={value.start_month || ''} onChange={e => set({ start_month: e.target.value })} style={{ width: '170px' }} />
                    </div>
                )}
                <div>
                    <label className="field-label">Fino a (facoltativo)</label>
                    <input type="month" value={value.end_month || ''} onChange={e => set({ end_month: e.target.value })} style={{ width: '170px' }} />
                </div>
            </div>
        </div>
    );
}

export default function RecurringForm({ initial, categories, onSave, onCancel, submitLabel = 'Salva' }) {
    const [f, setF] = useState(() => ({ ...emptyRecurring(), ...initial }));
    const [preview, setPreview] = useState(null);
    const [previewErr, setPreviewErr] = useState(null);
    const [hint, setHint] = useState(null);
    const [saving, setSaving] = useState(false);
    const set = (patch) => setF(prev => ({ ...prev, ...patch }));
    const subs = categories.find(c => c.name === f.category)?.subcategories || [];

    // Live computed values (average, monthly/yearly, next dues)
    useEffect(() => {
        const t = setTimeout(() => {
            fetch('/api/recurring/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) })
                .then(async r => { const d = await r.json(); if (r.ok) { setPreview(d); setPreviewErr(null); } else { setPreview(null); setPreviewErr(d.error); } })
                .catch(() => setPreview(null));
        }, 300);
        return () => clearTimeout(t);
    }, [JSON.stringify(f)]);

    const detect = async () => {
        const names = f.is_average && f.average_sources.length ? f.average_sources : [f.name];
        if (!names[0]) return setHint('Scrivi prima il nome o scegli le spese reali');
        const d = await fetch(`/api/recurring/detect?name=${encodeURIComponent(names.join('|'))}`).then(r => r.json()).catch(() => null);
        if (!d || !d.found) return setHint('Nessun movimento trovato');
        set({
            schedule_mode: 'interval', interval_months: d.interval_months, start_month: d.start_month || f.start_month,
            day_of_month: d.day_of_month,
            amount: f.amount || d.amount,
            min_amount: f.min_amount || (d.min_amount !== d.max_amount ? d.min_amount : ''),
            max_amount: f.max_amount || (d.min_amount !== d.max_amount ? d.max_amount : '')
        });
        setHint(`${d.found} movimenti, ultimo il ${d.last_date}: ogni ${d.interval_months} ${d.interval_months === 1 ? 'mese' : 'mesi'}, giorno ${d.day_of_month}, circa ${eur(d.amount)}`);
    };

    const submit = async (e) => {
        e.preventDefault();
        setSaving(true);
        try { await onSave(f); } finally { setSaving(false); }
    };

    const avg = preview?.average;
    return (
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div className="grid-form">
                <div style={{ gridColumn: 'span 2' }}>
                    <label className="field-label">Nome</label>
                    <input value={f.name} onChange={e => set({ name: e.target.value })} placeholder="Es: Affitto, Bolletta luce…" required />
                </div>
                <div>
                    <label className="field-label">Categoria</label>
                    <select value={f.category} onChange={e => set({ category: e.target.value, subcategory: '' })} required>
                        <option value="">Seleziona…</option>
                        {categories.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                    </select>
                </div>
                <div>
                    <label className="field-label">Sottocategoria</label>
                    <select value={f.subcategory} onChange={e => set({ subcategory: e.target.value })} disabled={!subs.length}>
                        <option value="">(nessuna)</option>
                        {subs.map(s => <option key={s.id} value={s.name}>{s.name}</option>)}
                    </select>
                </div>
            </div>

            {/* Amount: fixed or average of real movements */}
            <div style={{ padding: '1rem', background: 'rgba(0,0,0,0.18)', borderRadius: '10px', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: 500 }}>
                    <input type="checkbox" checked={f.is_average} onChange={e => set({ is_average: e.target.checked })} />
                    <Sigma size={16} /> L'importo è una media (calcolata dalle spese reali)
                </label>
                {f.is_average ? (
                    <>
                        <div>
                            <label className="field-label">Spese reali su cui calcolare la media</label>
                            <NamePicker value={f.average_sources} onChange={v => set({ average_sources: v, name: f.name || v[0] || '' })} />
                        </div>
                        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                            <div>
                                <label className="field-label">Periodo della media</label>
                                <select value={f.average_window} onChange={e => set({ average_window: parseInt(e.target.value) })} style={{ width: '170px' }}>
                                    <option value={3}>Ultimi 3 mesi</option>
                                    <option value={6}>Ultimi 6 mesi</option>
                                    <option value={12}>Ultimi 12 mesi</option>
                                    <option value={24}>Ultimi 24 mesi</option>
                                    <option value={36}>Ultimi 36 mesi</option>
                                    <option value={0}>Tutto lo storico</option>
                                </select>
                            </div>
                            {avg && (
                                <div style={{ fontSize: '0.85rem' }}>
                                    {avg.count > 0 ? <>
                                        <strong style={{ fontSize: '1.1rem' }}>{eur(avg.perOccurrence)}</strong> a scadenza
                                        <span className="muted"> · {avg.count} movimenti per {eur(avg.total)} dal {avg.from} ({avg.months} mesi) · min {eur(avg.min)} / max {eur(avg.max)}</span>
                                    </> : <span className="muted">Nessun movimento nel periodo scelto</span>}
                                </div>
                            )}
                        </div>
                    </>
                ) : (
                    <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                        <div>
                            <label className="field-label">Importo per scadenza (€)</label>
                            <input type="number" step="0.01" min="0.01" value={f.amount} onChange={e => set({ amount: e.target.value })} required style={{ width: '160px' }} />
                        </div>
                        <div>
                            <label className="field-label">Min (facoltativo)</label>
                            <input type="number" step="0.01" value={f.min_amount} onChange={e => set({ min_amount: e.target.value })} style={{ width: '120px' }} />
                        </div>
                        <div>
                            <label className="field-label">Max (facoltativo)</label>
                            <input type="number" step="0.01" value={f.max_amount} onChange={e => set({ max_amount: e.target.value })} style={{ width: '120px' }} />
                        </div>
                    </div>
                )}
            </div>

            {/* Schedule */}
            <div style={{ padding: '1rem', background: 'rgba(0,0,0,0.18)', borderRadius: '10px', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <strong style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}><CalendarRange size={16} /> Ricorrenza</strong>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={detect}><Search size={13} /> Rileva dai movimenti</button>
                    {hint && <span className="muted" style={{ fontSize: '0.8rem' }}>{hint}</span>}
                </div>
                <ScheduleEditor value={f} onChange={setF} />
            </div>

            <div>
                <label className="field-label">Nota (facoltativa)</label>
                <input value={f.note} onChange={e => set({ note: e.target.value })} />
            </div>

            {/* Standardized values */}
            <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap', alignItems: 'center', padding: '0.75rem 1rem', borderRadius: '10px', background: 'rgba(129,140,248,0.08)' }}>
                {preview ? <>
                    <span><span className="muted">Ricorrenza:</span> <strong>{preview.schedule_text}</strong> ({preview.occurrences_per_year.toLocaleString('it-IT')} volte l'anno)</span>
                    <span><span className="muted">Al mese:</span> <strong>{eur(preview.monthly_amount)}</strong></span>
                    <span><span className="muted">All'anno:</span> <strong>{eur(preview.yearly_amount)}</strong></span>
                    <span><span className="muted">Prossime:</span> {preview.due_next_12.slice(0, 6).map(monthLabel).join(', ') || '—'}</span>
                </> : <span className="muted">{previewErr || 'Compila i campi per vedere i valori mensili e annui'}</span>}
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                {onCancel && <button type="button" className="btn btn-secondary" onClick={onCancel}>Annulla</button>}
                <button type="submit" className="btn btn-primary" disabled={saving}>{submitLabel}</button>
            </div>
        </form>
    );
}
