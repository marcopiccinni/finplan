// Shared expenses (Splitwise-like) calculation engine. Pure functions, amounts handled in cents.

const toC = (v) => Math.round((Number(v) || 0) * 100);
const fromC = (c) => Math.round(c) / 100;

/**
 * Split one expense among people.
 * Order: 1) fixed amounts  2) percentages of what is left  3) the rest split by weight among the pool.
 * shares: [{ person_id, fixed_amount, percent, weight, in_pool }]
 * Returns { owed: { [person_id]: euros }, errors: [] }
 */
export const computeShares = (total, shares) => {
    const errors = [];
    const totalC = toC(total);
    const owedC = {};
    const add = (pid, c) => { owedC[pid] = (owedC[pid] || 0) + c; };

    if (!Array.isArray(shares) || shares.length === 0) {
        return { owed: {}, errors: ['Nessun partecipante alla spesa'] };
    }
    if (totalC <= 0) errors.push("L'importo deve essere maggiore di zero");

    // 1. Fixed / dedicated amounts
    let fixedSum = 0;
    for (const s of shares) {
        const f = toC(s.fixed_amount);
        if (f < 0) errors.push('Gli importi esatti non possono essere negativi');
        if (f) { add(s.person_id, f); fixedSum += f; }
    }
    if (fixedSum > totalC) errors.push(`Gli importi esatti (€ ${fromC(fixedSum).toFixed(2)}) superano il totale (€ ${fromC(totalC).toFixed(2)})`);
    const r1 = totalC - fixedSum;

    // 2. Percentages of the remainder
    const pctShares = shares.filter(s => Number(s.percent) > 0);
    const pctSum = pctShares.reduce((t, s) => t + Number(s.percent), 0);
    if (pctSum > 100.0001) errors.push(`Le percentuali sommano a ${pctSum}% (massimo 100%)`);
    let pctAssigned = 0;
    for (const s of pctShares) {
        const c = Math.round(r1 * Number(s.percent) / 100);
        add(s.person_id, c);
        pctAssigned += c;
    }
    let r2 = r1 - pctAssigned;

    // 3. Pool by weight (default weight 1 = equal parts)
    const pool = shares.filter(s => (s.in_pool === undefined || s.in_pool === null || Number(s.in_pool) === 1 || s.in_pool === true) && (s.weight === undefined || s.weight === null || s.weight === '' || Number(s.weight) > 0));
    if (r2 !== 0) {
        if (pool.length === 0) {
            if (pctShares.length > 0 && Math.abs(r2) <= pctShares.length && Math.abs(pctSum - 100) < 0.0001) {
                // Rounding leftovers of a 100% percentage split
                add(pctShares[pctShares.length - 1].person_id, r2);
                r2 = 0;
            } else if (r2 > 0) {
                errors.push(`Restano € ${fromC(r2).toFixed(2)} da dividere ma nessuno è nelle quote`);
            }
        } else {
            const weights = pool.map(s => (s.weight === undefined || s.weight === null || s.weight === '') ? 1 : Number(s.weight));
            const wSum = weights.reduce((a, b) => a + b, 0);
            // Largest remainder method so that cents always add up
            const raw = pool.map((s, i) => r2 * weights[i] / wSum);
            const floors = raw.map(Math.floor);
            let left = r2 - floors.reduce((a, b) => a + b, 0);
            const order = raw.map((v, i) => ({ i, frac: v - floors[i] })).sort((a, b) => b.frac - a.frac || a.i - b.i);
            for (let k = 0; k < order.length && left > 0; k++, left--) floors[order[k].i] += 1;
            pool.forEach((s, i) => add(s.person_id, floors[i]));
        }
    }

    const owed = {};
    for (const [pid, c] of Object.entries(owedC)) owed[pid] = fromC(c);
    return { owed, errors };
};

export const validatePayers = (total, payers) => {
    const errors = [];
    if (!Array.isArray(payers) || payers.length === 0) return ['Indica chi ha pagato'];
    const sum = payers.reduce((t, p) => t + toC(p.amount), 0);
    if (payers.some(p => toC(p.amount) < 0)) errors.push('Gli importi pagati non possono essere negativi');
    if (sum !== toC(total)) errors.push(`I pagamenti (€ ${fromC(sum).toFixed(2)}) non corrispondono al totale (€ ${fromC(toC(total)).toFixed(2)})`);
    return errors;
};

/**
 * Per-person totals. expenses: [{ total, payers:[{person_id, amount}], owed:{pid: euros} }]
 * settlements: [{ from_person, to_person, amount }]
 * net > 0 → the person must receive money; net < 0 → the person must pay.
 */
export const computeBalances = (expenses, settlements) => {
    const b = {};
    const get = (pid) => (b[pid] = b[pid] || { person_id: Number(pid), paid: 0, owed: 0, sent: 0, received: 0, net: 0 });
    for (const e of expenses) {
        for (const p of e.payers) get(p.person_id).paid += toC(p.amount);
        for (const [pid, eur] of Object.entries(e.owed || {})) get(pid).owed += toC(eur);
    }
    for (const s of settlements) {
        get(s.from_person).sent += toC(s.amount);
        get(s.to_person).received += toC(s.amount);
    }
    return Object.values(b).map(x => ({
        person_id: x.person_id,
        paid: fromC(x.paid), owed: fromC(x.owed), sent: fromC(x.sent), received: fromC(x.received),
        net: fromC(x.paid - x.owed + x.sent - x.received)
    }));
};

/** Simplified: fewest transfers, greedy largest creditor ↔ largest debtor. */
export const simplifyTransfers = (balances) => {
    const cred = balances.filter(b => toC(b.net) > 0).map(b => ({ id: b.person_id, c: toC(b.net) })).sort((a, b) => b.c - a.c);
    const debt = balances.filter(b => toC(b.net) < 0).map(b => ({ id: b.person_id, c: -toC(b.net) })).sort((a, b) => b.c - a.c);
    const out = [];
    let i = 0, j = 0;
    while (i < debt.length && j < cred.length) {
        const x = Math.min(debt[i].c, cred[j].c);
        if (x > 0) out.push({ from: debt[i].id, to: cred[j].id, amount: fromC(x) });
        debt[i].c -= x; cred[j].c -= x;
        if (debt[i].c === 0) i++;
        if (cred[j].c === 0) j++;
    }
    return out;
};

/**
 * Direct: who owes whom expense by expense (each debtor owes each payer in proportion to what they paid),
 * netted per pair and reduced by recorded settlements.
 */
export const directTransfers = (expenses, settlements) => {
    const d = {}; // d[a][b] cents a owes b
    const addD = (a, b, c) => {
        if (String(a) === String(b) || !c) return;
        d[a] = d[a] || {};
        d[a][b] = (d[a][b] || 0) + c;
    };
    for (const e of expenses) {
        const totalC = toC(e.total);
        if (!totalC) continue;
        for (const [pid, eur] of Object.entries(e.owed || {})) {
            const owedC = toC(eur);
            for (const p of e.payers) addD(pid, p.person_id, owedC * toC(p.amount) / totalC);
        }
    }
    for (const s of settlements) addD(s.to_person, s.from_person, toC(s.amount)); // paying back reduces the debt
    const ids = new Set([...Object.keys(d), ...Object.values(d).flatMap(o => Object.keys(o))]);
    const out = [];
    const seen = new Set();
    for (const a of ids) for (const b of ids) {
        if (a === b) continue;
        const key = [a, b].sort().join('-');
        if (seen.has(key)) continue;
        seen.add(key);
        const net = Math.round((d[a]?.[b] || 0) - (d[b]?.[a] || 0));
        if (net > 0) out.push({ from: Number(a), to: Number(b), amount: fromC(net) });
        else if (net < 0) out.push({ from: Number(b), to: Number(a), amount: fromC(-net) });
    }
    return out.sort((x, y) => y.amount - x.amount);
};

export const computeTransfers = (mode, expenses, settlements) => mode === 'direct'
    ? directTransfers(expenses, settlements)
    : simplifyTransfers(computeBalances(expenses, settlements));
