// Recurring expenses: flexible schedule (every N months/years, or specific months) and
// amounts that can be the average of real movements. Everything is standardized per month and per year.

const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const currentMonth = () => ym(new Date());
const monthIndex = (s) => parseInt(s.slice(0, 4)) * 12 + parseInt(s.slice(5, 7)) - 1;
const fromIndex = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
const isYm = (s) => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

export const parseMonths = (m) => [...new Set((Array.isArray(m) ? m : String(m || '').split(','))
    .map(x => parseInt(x)).filter(x => x >= 1 && x <= 12))].sort((a, b) => a - b);
export const parseSources = (s) => {
    let v = s;
    if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = v.split('\n'); } }
    return Array.isArray(v) ? [...new Set(v.map(x => String(x || '').trim()).filter(Boolean))] : [];
};

/** Normalize the schedule fields coming from the client (also accepts the old frequency/month_of_year). */
export const normalizeSchedule = (b, current = {}) => {
    const out = {};
    let mode = b.schedule_mode ?? current.schedule_mode ?? 'interval';
    let interval = b.interval_months ?? current.interval_months ?? 1;
    let start = b.start_month !== undefined ? b.start_month : current.start_month;
    // Legacy: frequency monthly/yearly + month_of_year
    if (b.schedule_mode === undefined && b.interval_months === undefined && b.frequency !== undefined) {
        mode = 'interval';
        interval = b.frequency === 'yearly' ? 12 : 1;
        if (b.frequency === 'yearly') {
            const m = Math.min(12, Math.max(1, parseInt(b.month_of_year) || new Date().getMonth() + 1));
            start = `${new Date().getFullYear()}-${String(m).padStart(2, '0')}`;
        }
    }
    out.schedule_mode = mode === 'months' ? 'months' : 'interval';
    out.interval_months = Math.min(240, Math.max(1, parseInt(interval) || 1));
    out.months = out.schedule_mode === 'months' ? parseMonths(b.months ?? current.months).join(',') || null : null;
    if (out.schedule_mode === 'months' && !out.months) throw new Error('Scegli almeno un mese');
    out.start_month = isYm(start) ? start : null;
    if (out.schedule_mode === 'interval' && out.interval_months > 1 && !out.start_month) out.start_month = currentMonth();
    const end = b.end_month !== undefined ? b.end_month : current.end_month;
    out.end_month = isYm(end) ? end : null;
    if (out.start_month && out.end_month && out.end_month < out.start_month) throw new Error('La fine è prima dell\'inizio');
    // Keep legacy columns coherent for older code / exports
    out.frequency = out.schedule_mode === 'interval' && out.interval_months === 1 ? 'monthly' : 'yearly';
    out.month_of_year = out.start_month ? parseInt(out.start_month.slice(5, 7)) : null;
    return out;
};

/** Is the template due in month 'YYYY-MM'? */
export const isDue = (r, monthStr) => {
    if (r.start_month && monthStr < r.start_month) return false;
    if (r.end_month && monthStr > r.end_month) return false;
    if (r.schedule_mode === 'months') return parseMonths(r.months).includes(parseInt(monthStr.slice(5, 7)));
    const n = r.interval_months || 1;
    if (n === 1) return true;
    const anchor = r.start_month || monthStr;
    return (monthIndex(monthStr) - monthIndex(anchor)) % n === 0 && monthIndex(monthStr) >= monthIndex(anchor);
};

export const occurrencesPerYear = (r) => r.schedule_mode === 'months' ? parseMonths(r.months).length : 12 / (r.interval_months || 1);
export const isMonthly = (r) => r.schedule_mode !== 'months' && (r.interval_months || 1) === 1;

/** Next due months from 'from' (inclusive), up to count, scanning at most 20 years. */
export const nextDueMonths = (r, from = currentMonth(), count = 1, horizon = 240) => {
    const out = [];
    const start = monthIndex(from);
    for (let i = start; i < start + horizon && out.length < count; i++) {
        const m = fromIndex(i);
        if (r.end_month && m > r.end_month) break;
        if (isDue(r, m)) out.push(m);
    }
    return out;
};

const MONTHS_IT = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const MONTHS_LONG = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
export const describeSchedule = (r) => {
    if (r.schedule_mode === 'months') return `Ogni anno a ${parseMonths(r.months).map(m => MONTHS_IT[m - 1]).join(', ')}`;
    const n = r.interval_months || 1;
    const named = { 1: 'Mensile', 2: 'Bimestrale', 3: 'Trimestrale', 4: 'Quadrimestrale', 6: 'Semestrale', 12: 'Annuale' };
    const base = named[n] || (n % 12 === 0 ? `Ogni ${n / 12} anni` : `Ogni ${n} mesi`);
    if (n === 1) return base;
    const m = r.start_month ? parseInt(r.start_month.slice(5, 7)) : null;
    return n % 12 === 0 && m ? `${base} · ${MONTHS_LONG[m - 1]}` : base;
};

/**
 * Average of the real movements named in average_sources over the last `window` months (0 = all history).
 * Per occurrence = total / expected occurrences in the period actually covered (from the first movement found).
 */
export const computeAverage = (db, r) => {
    const sources = parseSources(r.average_sources);
    if (!sources.length) return null;
    const window = parseInt(r.average_window) || 0;
    const now = new Date();
    const endIdx = monthIndex(ym(now));
    const fromM = window > 0 ? fromIndex(endIdx - window + 1) : '0000-01';
    const rows = db.prepare(`
        SELECT date, amount FROM transactions
        WHERE direction = 'OUT' AND date >= ? AND description COLLATE NOCASE IN (${sources.map(() => '?').join(',')})
        ORDER BY date
    `).all(`${fromM}-01`, ...sources);
    if (!rows.length) return { sources, window, count: 0, total: 0, months: 0, perOccurrence: 0, from: null, to: null };
    const total = rows.reduce((t, x) => t + x.amount, 0);
    const firstIdx = monthIndex(rows[0].date.slice(0, 7));
    const months = Math.max(1, endIdx - firstIdx + 1);
    const expected = Math.max(1, months * occurrencesPerYear(r) / 12);
    const amounts = rows.map(x => x.amount);
    return {
        sources, window, count: rows.length, total: Math.round(total * 100) / 100, months,
        perOccurrence: Math.round(total / expected * 100) / 100,
        min: Math.min(...amounts), max: Math.max(...amounts),
        from: rows[0].date, to: rows[rows.length - 1].date
    };
};

/** Template with computed values: effective amount per occurrence, monthly and yearly standardized amounts, next dues. */
export const enrich = (db, r) => {
    const avg = r.is_average ? computeAverage(db, r) : null;
    const amount = r.is_average ? (avg ? avg.perOccurrence : 0) : Number(r.amount) || 0;
    const perYear = occurrencesPerYear(r);
    const next = nextDueMonths(r, currentMonth(), 12, 240);
    const now = monthIndex(currentMonth());
    const next12 = [];
    for (let i = 0; i < 12; i++) { const m = fromIndex(now + i); if (isDue(r, m)) next12.push(m); }
    return {
        ...r,
        average_sources: parseSources(r.average_sources),
        months_list: parseMonths(r.months),
        effective_amount: amount,
        average: avg,
        occurrences_per_year: Math.round(perYear * 1000) / 1000,
        monthly_amount: Math.round(amount * perYear / 12 * 100) / 100,
        yearly_amount: Math.round(amount * perYear * 100) / 100,
        is_monthly: isMonthly(r),
        schedule_text: describeSchedule(r),
        next_due: next[0] || null,
        due_next_12: next12,
        ended: !!(r.end_month && r.end_month < currentMonth())
    };
};

export const loadRecurring = (db) => db.prepare('SELECT * FROM recurring_expenses').all().map(r => enrich(db, r));

/** Names a template matches in the movements (its own name + average sources). */
export const matchNames = (r) => [...new Set([r.name, ...parseSources(r.average_sources)].filter(Boolean).map(s => s.toUpperCase()))];
