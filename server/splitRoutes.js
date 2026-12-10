// REST API for shared expenses (people, events, expenses, settlements, summaries).
import { computeShares, validatePayers, computeBalances, computeTransfers } from './split.js';

const httpError = (status, message) => Object.assign(new Error(message), { status });
const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const numOrNull = (v) => (v === '' || v === null || v === undefined || isNaN(Number(v))) ? null : Number(v);

export default function registerSplitRoutes(app, db) {
    const wrap = (fn) => (req, res) => {
        try {
            const out = fn(req, res);
            if (out !== undefined) res.json(out);
        } catch (err) {
            if (!err.status) console.error('[split]', err);
            res.status(err.status || 500).json({ error: err.message });
        }
    };

    const getMe = () => db.prepare('SELECT * FROM people WHERE is_me = 1 ORDER BY id LIMIT 1').get();

    // ---------- loading helpers ----------
    const loadExpenses = (where = '1=1', params = []) => {
        const expenses = db.prepare(`
            SELECT e.*, ev.name AS event_name, t.description AS transaction_name, t.date AS transaction_date, t.amount AS transaction_amount
            FROM split_expenses e
            LEFT JOIN split_events ev ON ev.id = e.event_id
            LEFT JOIN transactions t ON t.id = e.transaction_id
            WHERE ${where}
            ORDER BY e.date DESC, e.id DESC
        `).all(...params);
        if (!expenses.length) return [];
        const ids = expenses.map(e => e.id);
        const ph = ids.map(() => '?').join(',');
        const payers = db.prepare(`SELECT * FROM split_payers WHERE expense_id IN (${ph})`).all(...ids);
        const shares = db.prepare(`SELECT * FROM split_shares WHERE expense_id IN (${ph})`).all(...ids);
        return expenses.map(e => {
            const ePayers = payers.filter(p => p.expense_id === e.id);
            const eShares = shares.filter(s => s.expense_id === e.id);
            const { owed, errors } = computeShares(e.total, eShares);
            return { ...e, payers: ePayers, shares: eShares, owed, errors };
        });
    };

    const loadSettlements = (where = '1=1', params = []) => db.prepare(`
        SELECT s.*, ev.name AS event_name FROM split_settlements s
        LEFT JOIN split_events ev ON ev.id = s.event_id
        WHERE ${where} ORDER BY s.date DESC, s.id DESC
    `).all(...params);

    const eventScope = (eventId) => eventId === 'none'
        ? { exp: 'e.event_id IS NULL', set: 's.event_id IS NULL', params: [] }
        : { exp: 'e.event_id = ?', set: 's.event_id = ?', params: [Number(eventId)] };

    const summarize = (expenses, settlements, mode) => {
        const balances = computeBalances(expenses, settlements);
        const transfers = computeTransfers(mode, expenses, settlements);
        const total = round2(expenses.reduce((t, e) => t + e.total, 0));
        const open = round2(balances.reduce((t, b) => t + Math.max(0, b.net), 0));
        return { total, open, balances, transfers };
    };

    // ---------- people ----------
    app.get('/api/people', wrap((req) => {
        const all = req.query.includeArchived === '1';
        return db.prepare(`SELECT p.*,
                (SELECT COUNT(*) FROM split_shares s WHERE s.person_id = p.id) + (SELECT COUNT(*) FROM split_payers s WHERE s.person_id = p.id)
                + (SELECT COUNT(*) FROM split_settlements s WHERE s.from_person = p.id OR s.to_person = p.id)
                + (SELECT COUNT(*) FROM split_event_people s WHERE s.person_id = p.id) AS usage
            FROM people p ${all ? '' : 'WHERE p.archived = 0'} ORDER BY p.is_me DESC, p.name COLLATE NOCASE`).all();
    }));

    app.post('/api/people', wrap((req) => {
        const name = (req.body.name || '').trim();
        if (!name) throw httpError(400, 'Nome obbligatorio');
        if (db.prepare('SELECT 1 FROM people WHERE name = ? COLLATE NOCASE AND archived = 0').get(name)) throw httpError(400, `"${name}" esiste già`);
        const info = db.prepare('INSERT INTO people (name, note) VALUES (?, ?)').run(name, req.body.note || null);
        return { id: info.lastInsertRowid };
    }));

    app.put('/api/people/:id', wrap((req) => {
        const p = db.prepare('SELECT * FROM people WHERE id = ?').get(req.params.id);
        if (!p) throw httpError(404, 'Persona non trovata');
        const { name, archived, note } = req.body;
        if (name !== undefined) {
            if (!name.trim()) throw httpError(400, 'Nome obbligatorio');
            db.prepare('UPDATE people SET name = ? WHERE id = ?').run(name.trim(), p.id);
        }
        if (archived !== undefined) {
            if (p.is_me && archived) throw httpError(400, 'Non puoi archiviare te stesso');
            db.prepare('UPDATE people SET archived = ? WHERE id = ?').run(archived ? 1 : 0, p.id);
        }
        if (note !== undefined) db.prepare('UPDATE people SET note = ? WHERE id = ?').run(note || null, p.id);
        return { success: true };
    }));

    app.delete('/api/people/:id', wrap((req) => {
        const p = db.prepare('SELECT * FROM people WHERE id = ?').get(req.params.id);
        if (!p) return { success: true };
        if (p.is_me) throw httpError(400, 'Non puoi eliminare te stesso');
        try {
            db.prepare('DELETE FROM people WHERE id = ?').run(p.id);
        } catch (err) {
            if (err.message.includes('FOREIGN KEY')) throw httpError(400, `${p.name} compare in spese o eventi: archivialo invece di eliminarlo`);
            throw err;
        }
        return { success: true };
    }));

    // ---------- events ----------
    const setEventPeople = (eventId, people) => {
        if (!Array.isArray(people)) return;
        db.prepare('DELETE FROM split_event_people WHERE event_id = ?').run(eventId);
        const ins = db.prepare('INSERT OR IGNORE INTO split_event_people (event_id, person_id) VALUES (?, ?)');
        for (const pid of people) ins.run(eventId, Number(pid));
    };

    app.get('/api/split/events', wrap((req) => {
        const includeClosed = req.query.includeClosed === '1';
        const me = getMe();
        const events = db.prepare(`SELECT * FROM split_events ${includeClosed ? '' : 'WHERE closed = 0'} ORDER BY closed ASC, COALESCE(date, created_at) DESC, id DESC`).all();
        const participants = db.prepare('SELECT ep.event_id, p.* FROM split_event_people ep JOIN people p ON p.id = ep.person_id').all();
        const result = events.map(ev => {
            const expenses = loadExpenses('e.event_id = ?', [ev.id]);
            const settlements = loadSettlements('s.event_id = ?', [ev.id]);
            const sum = summarize(expenses, settlements, ev.settle_mode);
            const myBal = sum.balances.find(b => b.person_id === me?.id);
            return {
                ...ev,
                participants: participants.filter(p => p.event_id === ev.id).map(({ event_id, ...p }) => p),
                expenses_count: expenses.length,
                total: sum.total,
                open: sum.open,
                my_net: myBal ? myBal.net : 0,
                my_share: myBal ? myBal.owed : 0,
                has_errors: expenses.some(e => e.errors.length)
            };
        });
        // Pseudo event for expenses without an event
        const loose = loadExpenses('e.event_id IS NULL');
        const looseSet = loadSettlements('s.event_id IS NULL');
        if (loose.length || looseSet.length) {
            const sum = summarize(loose, looseSet, req.query.mode === 'simplified' ? 'simplified' : 'direct');
            const myBal = sum.balances.find(b => b.person_id === me?.id);
            result.push({ id: 'none', name: 'Spese senza evento', pseudo: true, settle_mode: 'direct', closed: 0, participants: [], expenses_count: loose.length, total: sum.total, open: sum.open, my_net: myBal ? myBal.net : 0, my_share: myBal ? myBal.owed : 0 });
        }
        return result;
    }));

    app.post('/api/split/events', wrap((req) => {
        const { name, date, description, settle_mode, people } = req.body;
        if (!name || !name.trim()) throw httpError(400, 'Nome evento obbligatorio');
        const me = getMe();
        const id = db.transaction(() => {
            const info = db.prepare('INSERT INTO split_events (name, date, description, settle_mode) VALUES (?, ?, ?, ?)')
                .run(name.trim(), date || null, description || null, settle_mode === 'direct' ? 'direct' : 'simplified');
            setEventPeople(info.lastInsertRowid, Array.isArray(people) && people.length ? people : (me ? [me.id] : []));
            return info.lastInsertRowid;
        })();
        return { id };
    }));

    app.put('/api/split/events/:id', wrap((req) => {
        const ev = db.prepare('SELECT * FROM split_events WHERE id = ?').get(req.params.id);
        if (!ev) throw httpError(404, 'Evento non trovato');
        const { name, date, description, settle_mode, closed, people } = req.body;
        db.transaction(() => {
            if (name !== undefined) db.prepare('UPDATE split_events SET name = ? WHERE id = ?').run(name.trim() || ev.name, ev.id);
            if (date !== undefined) db.prepare('UPDATE split_events SET date = ? WHERE id = ?').run(date || null, ev.id);
            if (description !== undefined) db.prepare('UPDATE split_events SET description = ? WHERE id = ?').run(description || null, ev.id);
            if (settle_mode !== undefined) db.prepare('UPDATE split_events SET settle_mode = ? WHERE id = ?').run(settle_mode === 'direct' ? 'direct' : 'simplified', ev.id);
            if (closed !== undefined) db.prepare('UPDATE split_events SET closed = ? WHERE id = ?').run(closed ? 1 : 0, ev.id);
            if (people !== undefined) {
                // People that already appear in expenses/settlements of the event stay participants
                const used = db.prepare(`
                    SELECT person_id FROM split_shares WHERE expense_id IN (SELECT id FROM split_expenses WHERE event_id = ?)
                    UNION SELECT person_id FROM split_payers WHERE expense_id IN (SELECT id FROM split_expenses WHERE event_id = ?)
                    UNION SELECT from_person FROM split_settlements WHERE event_id = ?
                    UNION SELECT to_person FROM split_settlements WHERE event_id = ?`).all(ev.id, ev.id, ev.id, ev.id).map(r => r.person_id);
                setEventPeople(ev.id, [...new Set([...people.map(Number), ...used])]);
            }
        })();
        return { success: true };
    }));

    app.delete('/api/split/events/:id', wrap((req) => {
        db.prepare('DELETE FROM split_events WHERE id = ?').run(req.params.id);
        return { success: true };
    }));

    app.get('/api/split/events/:id', wrap((req) => {
        const isNone = req.params.id === 'none';
        const ev = isNone
            ? { id: 'none', name: 'Spese senza evento', pseudo: true, settle_mode: 'direct', closed: 0 }
            : db.prepare('SELECT * FROM split_events WHERE id = ?').get(req.params.id);
        if (!ev) throw httpError(404, 'Evento non trovato');
        const mode = ['direct', 'simplified'].includes(req.query.mode) ? req.query.mode : ev.settle_mode;
        const scope = eventScope(req.params.id);
        const expenses = loadExpenses(scope.exp, scope.params);
        const settlements = loadSettlements(scope.set, scope.params);
        let participants;
        if (isNone) {
            const ids = new Set([...expenses.flatMap(e => [...e.payers, ...e.shares].map(x => x.person_id)), ...settlements.flatMap(s => [s.from_person, s.to_person])]);
            participants = ids.size ? db.prepare(`SELECT * FROM people WHERE id IN (${[...ids].map(() => '?').join(',')})`).all(...ids) : [];
        } else {
            participants = db.prepare('SELECT p.* FROM split_event_people ep JOIN people p ON p.id = ep.person_id WHERE ep.event_id = ? ORDER BY p.is_me DESC, p.name COLLATE NOCASE').all(ev.id);
        }
        return { event: ev, mode, participants, expenses, settlements, summary: summarize(expenses, settlements, mode) };
    }));

    // ---------- expenses ----------
    const normalizeShares = (shares) => (shares || []).map(s => ({
        person_id: Number(s.person_id),
        fixed_amount: numOrNull(s.fixed_amount),
        percent: numOrNull(s.percent),
        weight: numOrNull(s.weight),
        in_pool: s.in_pool === false || s.in_pool === 0 || s.in_pool === '0' ? 0 : 1
    })).filter(s => s.person_id);

    const normalizePayers = (payers) => {
        const map = new Map();
        for (const p of payers || []) {
            const pid = Number(p.person_id);
            const amt = Number(p.amount) || 0;
            if (pid && amt) map.set(pid, round2((map.get(pid) || 0) + amt));
        }
        return [...map.entries()].map(([person_id, amount]) => ({ person_id, amount }));
    };

    const defaultShares = (eventId) => {
        if (!eventId || eventId === 'none') return [];
        return db.prepare('SELECT person_id FROM split_event_people WHERE event_id = ?').all(eventId).map(r => ({ person_id: r.person_id, in_pool: 1 }));
    };

    const prepareExpense = (body, existing = {}) => {
        const total = round2(body.total ?? existing.total);
        const eventId = body.event_id === undefined ? existing.event_id : (body.event_id === 'none' || body.event_id === '' || body.event_id === null ? null : Number(body.event_id));
        let shares = body.shares !== undefined ? normalizeShares(body.shares) : null;
        if (shares && !shares.length) shares = null;
        if (!shares && !existing.id) shares = defaultShares(eventId); // default: equal parts among event participants
        const me = getMe();
        let payers = body.payers !== undefined ? normalizePayers(body.payers) : null;
        if (!payers && !existing.id) payers = me ? [{ person_id: me.id, amount: total }] : [];
        const errors = [];
        if (shares) errors.push(...computeShares(total, shares).errors);
        if (payers) errors.push(...validatePayers(total, payers));
        if (errors.length) throw httpError(400, errors.join('. '));
        return { total, eventId, shares, payers };
    };

    const ensureParticipants = (eventId, personIds) => {
        if (!eventId) return;
        const ins = db.prepare('INSERT OR IGNORE INTO split_event_people (event_id, person_id) VALUES (?, ?)');
        for (const pid of personIds) ins.run(eventId, pid);
    };

    const writeExpenseParts = (id, eventId, shares, payers) => {
        if (shares) {
            db.prepare('DELETE FROM split_shares WHERE expense_id = ?').run(id);
            const ins = db.prepare('INSERT INTO split_shares (expense_id, person_id, fixed_amount, percent, weight, in_pool) VALUES (?, ?, ?, ?, ?, ?)');
            for (const s of shares) ins.run(id, s.person_id, s.fixed_amount, s.percent, s.weight, s.in_pool);
            ensureParticipants(eventId, shares.map(s => s.person_id));
        }
        if (payers) {
            db.prepare('DELETE FROM split_payers WHERE expense_id = ?').run(id);
            const ins = db.prepare('INSERT INTO split_payers (expense_id, person_id, amount) VALUES (?, ?, ?)');
            for (const p of payers) ins.run(id, p.person_id, p.amount);
            ensureParticipants(eventId, payers.map(p => p.person_id));
        }
    };

    app.post('/api/split/expenses/preview', wrap((req) => {
        const total = round2(req.body.total);
        const shares = normalizeShares(req.body.shares);
        const payers = normalizePayers(req.body.payers);
        const r = computeShares(total, shares);
        return { owed: r.owed, errors: [...r.errors, ...(req.body.payers ? validatePayers(total, payers) : [])] };
    }));

    app.post('/api/split/expenses', wrap((req) => {
        const { date, description, note, transaction_id } = req.body;
        if (!description || !description.trim()) throw httpError(400, 'Descrizione obbligatoria');
        const { total, eventId, shares, payers } = prepareExpense(req.body);
        if (!shares || !shares.length) throw httpError(400, 'Indica tra chi dividere la spesa');
        const id = db.transaction(() => {
            const info = db.prepare('INSERT INTO split_expenses (event_id, date, description, total, note, transaction_id) VALUES (?, ?, ?, ?, ?, ?)')
                .run(eventId, date || new Date().toISOString().slice(0, 10), description.trim(), total, note || null, transaction_id || null);
            writeExpenseParts(info.lastInsertRowid, eventId, shares, payers);
            return info.lastInsertRowid;
        })();
        return { id };
    }));

    app.put('/api/split/expenses/:id', wrap((req) => {
        const existing = db.prepare('SELECT * FROM split_expenses WHERE id = ?').get(req.params.id);
        if (!existing) throw httpError(404, 'Spesa non trovata');
        const body = { ...req.body };
        // Changing the total without new shares/payers: re-validate against stored ones
        const storedShares = db.prepare('SELECT * FROM split_shares WHERE expense_id = ?').all(existing.id);
        const storedPayers = db.prepare('SELECT * FROM split_payers WHERE expense_id = ?').all(existing.id);
        if (body.shares === undefined) body.shares = storedShares;
        if (body.payers === undefined) {
            // single payer: follow the new total automatically
            body.payers = storedPayers.length === 1 && body.total !== undefined
                ? [{ person_id: storedPayers[0].person_id, amount: body.total }]
                : storedPayers;
        }
        const { total, eventId, shares, payers } = prepareExpense(body, existing);
        db.transaction(() => {
            db.prepare('UPDATE split_expenses SET event_id = ?, date = ?, description = ?, total = ?, note = ?, transaction_id = ? WHERE id = ?').run(
                eventId,
                req.body.date ?? existing.date,
                (req.body.description ?? existing.description).trim(),
                total,
                req.body.note !== undefined ? (req.body.note || null) : existing.note,
                req.body.transaction_id !== undefined ? (req.body.transaction_id || null) : existing.transaction_id,
                existing.id
            );
            writeExpenseParts(existing.id, eventId, shares, payers);
        })();
        return { success: true };
    }));

    app.delete('/api/split/expenses/:id', wrap((req) => {
        db.prepare('DELETE FROM split_expenses WHERE id = ?').run(req.params.id);
        return { success: true };
    }));

    /**
     * Create shared expenses from bank movements.
     * body: { transaction_ids, event_id (id | 'none'), people (when no event), merge (one expense for all) }
     */
    app.post('/api/split/from-transactions', wrap((req) => {
        const { transaction_ids, event_id, people, merge } = req.body;
        if (!Array.isArray(transaction_ids) || !transaction_ids.length) throw httpError(400, 'Nessun movimento selezionato');
        const txs = db.prepare(`SELECT * FROM transactions WHERE id IN (${transaction_ids.map(() => '?').join(',')}) ORDER BY date`).all(...transaction_ids);
        const eventId = event_id && event_id !== 'none' ? Number(event_id) : null;
        const me = getMe();
        let shares;
        if (Array.isArray(people) && people.length) {
            const ids = new Set(people.map(Number));
            if (me) ids.add(me.id);
            shares = [...ids].map(pid => ({ person_id: pid, in_pool: 1 }));
        } else {
            shares = defaultShares(eventId);
        }
        if (!shares.length) throw httpError(400, "Scegli un evento con partecipanti o almeno una persona");
        const groups = merge ? [txs] : txs.map(t => [t]);
        const created = db.transaction(() => groups.map(group => {
            // Incoming movements (e.g. a refund) count as negative only if mixed; keep totals positive per expense
            const total = round2(group.reduce((s, t) => s + (t.direction === 'OUT' ? t.amount : -t.amount), 0));
            const abs = Math.abs(total);
            const description = group.length === 1 ? (group[0].description || group[0].raw_description || 'Spesa') : `${group[0].description || 'Spesa'} + altri ${group.length - 1}`;
            const info = db.prepare('INSERT INTO split_expenses (event_id, date, description, total, transaction_id) VALUES (?, ?, ?, ?, ?)')
                .run(eventId, group[0].date, description, abs, group.length === 1 ? group[0].id : null);
            writeExpenseParts(info.lastInsertRowid, eventId, shares, me ? [{ person_id: me.id, amount: abs }] : []);
            return info.lastInsertRowid;
        }))();
        return { created };
    }));

    // ---------- settlements ----------
    const prepareSettlement = (body, existing = {}) => {
        const s = {
            event_id: body.event_id === undefined ? existing.event_id : (body.event_id === 'none' || body.event_id === '' || body.event_id === null ? null : Number(body.event_id)),
            from_person: Number(body.from_person ?? existing.from_person),
            to_person: Number(body.to_person ?? existing.to_person),
            amount: round2(body.amount ?? existing.amount),
            date: body.date ?? existing.date ?? new Date().toISOString().slice(0, 10),
            method: body.method !== undefined ? (body.method || null) : existing.method,
            note: body.note !== undefined ? (body.note || null) : existing.note,
            transaction_id: body.transaction_id !== undefined ? (body.transaction_id || null) : existing.transaction_id
        };
        if (!s.from_person || !s.to_person) throw httpError(400, 'Indica chi paga e chi riceve');
        if (s.from_person === s.to_person) throw httpError(400, 'Chi paga e chi riceve devono essere diversi');
        if (!(s.amount > 0)) throw httpError(400, "L'importo deve essere maggiore di zero");
        return s;
    };

    app.post('/api/split/settlements', wrap((req) => {
        const s = prepareSettlement(req.body);
        const info = db.prepare('INSERT INTO split_settlements (event_id, from_person, to_person, amount, date, method, note, transaction_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            .run(s.event_id, s.from_person, s.to_person, s.amount, s.date, s.method, s.note, s.transaction_id);
        ensureParticipants(s.event_id, [s.from_person, s.to_person]);
        return { id: info.lastInsertRowid };
    }));

    app.put('/api/split/settlements/:id', wrap((req) => {
        const existing = db.prepare('SELECT * FROM split_settlements WHERE id = ?').get(req.params.id);
        if (!existing) throw httpError(404, 'Saldo non trovato');
        const s = prepareSettlement(req.body, existing);
        db.prepare('UPDATE split_settlements SET event_id = ?, from_person = ?, to_person = ?, amount = ?, date = ?, method = ?, note = ?, transaction_id = ? WHERE id = ?')
            .run(s.event_id, s.from_person, s.to_person, s.amount, s.date, s.method, s.note, s.transaction_id, existing.id);
        return { success: true };
    }));

    app.delete('/api/split/settlements/:id', wrap((req) => {
        db.prepare('DELETE FROM split_settlements WHERE id = ?').run(req.params.id);
        return { success: true };
    }));

    // ---------- global summary ----------
    /**
     * GET /api/split/summary?mode=simplified|direct&includeClosed=1&person=<id>
     * - balances/transfers over everything in scope
     * - focus: pairwise position of `person` (default: me) with every other person, with per-event breakdown
     */
    app.get('/api/split/summary', wrap((req) => {
        const mode = req.query.mode === 'direct' ? 'direct' : 'simplified';
        const includeClosed = req.query.includeClosed !== '0';
        const me = getMe();
        const focusId = req.query.person ? Number(req.query.person) : me?.id;

        const evWhere = includeClosed ? '1=1' : 'closed = 0';
        const events = db.prepare(`SELECT * FROM split_events WHERE ${evWhere}`).all();
        const evIds = events.map(e => e.id);
        const inEv = (alias) => evIds.length ? `(${alias}.event_id IN (${evIds.map(() => '?').join(',')}) OR ${alias}.event_id IS NULL)` : `${alias}.event_id IS NULL`;
        const expenses = loadExpenses(inEv('e'), evIds);
        const settlements = loadSettlements(inEv('s'), evIds);

        const overall = summarize(expenses, settlements, mode);

        // Per event (each with its own calculation in the requested mode)
        const groups = [...events.map(ev => ({ id: ev.id, name: ev.name, closed: ev.closed })), { id: null, name: 'Spese / saldi senza evento', closed: 0 }];
        const byEvent = groups.map(g => {
            const ex = expenses.filter(e => (e.event_id ?? null) === g.id);
            const st = settlements.filter(s => (s.event_id ?? null) === g.id);
            if (!ex.length && !st.length) return null;
            return { ...g, ...summarize(ex, st, mode) };
        }).filter(Boolean);

        // Focus person: what each other person owes them (positive) or they owe (negative)
        const focus = {};
        const addFocus = (other, eventId, eventName, amount) => {
            focus[other] = focus[other] || { person_id: other, amount: 0, events: [] };
            focus[other].amount = round2(focus[other].amount + amount);
            focus[other].events.push({ event_id: eventId, name: eventName, amount: round2(amount) });
        };
        for (const g of byEvent) {
            for (const t of g.transfers) {
                if (t.to === focusId) addFocus(t.from, g.id, g.name, t.amount);
                else if (t.from === focusId) addFocus(t.to, g.id, g.name, -t.amount);
            }
        }
        // Global settlements (no event) are already part of the "no event" group above.
        return {
            mode, includeClosed, focus_person: focusId,
            people: db.prepare('SELECT * FROM people').all(),
            overall,
            byEvent,
            focus: Object.values(focus).filter(f => Math.abs(f.amount) >= 0.01 || f.events.length).sort((a, b) => b.amount - a.amount)
        };
    }));

    // Expense ids linked to movements (badge in the movements list)
    return {
        linkedExpenses: () => db.prepare('SELECT e.transaction_id, e.id, ev.name AS event_name FROM split_expenses e LEFT JOIN split_events ev ON ev.id = e.event_id WHERE e.transaction_id IS NOT NULL').all()
    };
}
