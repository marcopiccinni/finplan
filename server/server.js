import express from 'express';
import cors from 'cors';
import bodyParser from 'body-parser';
import db from './db.js';
import registerSplitRoutes from './splitRoutes.js';
import { loadRecurring, enrich, isDue, normalizeSchedule, computeAverage, parseSources, matchNames } from './recurrence.js';
import { loadRules, classify, resolveRules, getDefaultCategory, ruleMatches, isValidRegex, defaultName, getConditions, summarizeConditions, MATCH_TYPES } from './rules.js';
import multer from 'multer';
import * as XLSX from 'xlsx';
import path from 'path';
import { fileURLToPath } from 'url';

const upload = multer({ storage: multer.memoryStorage() });
const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(bodyParser.json());

// --- HELPERS ---
const parseLocalFloat = (val) => {
    if (typeof val === 'number') return val;
    if (!val || val.toString().trim() === '' || val.toString().trim() === '-') return 0;
    let v = val.toString().replace(/\./g, '').replace(',', '.').replace(/[^-0-9\.]/g, '');
    const parsed = parseFloat(v);
    return isNaN(parsed) ? 0 : parsed;
};

// Rules cache (classification of bank descriptions)
let rulesCache = null;
const getRules = () => {
    if (!rulesCache) rulesCache = loadRules(db);
    return rulesCache;
};
const invalidateRules = () => { rulesCache = null; };
const classifyTx = (text, direction, amount) => classify(db, getRules(), { text, direction, amount });

// --- ROUTES ---

// 1. Transactions
app.get('/api/transactions', (req, res) => {
    const { month, sortBy, sortOrder, dateFrom, dateTo, type, name, description, amountMin, amountMax, direction, exact } = req.query;
    let query = `SELECT transactions.*,
        (SELECT se.id FROM split_expenses se WHERE se.transaction_id = transactions.id LIMIT 1) AS split_expense_id,
        (SELECT COALESCE(ev.name, 'Spesa condivisa') FROM split_expenses se LEFT JOIN split_events ev ON ev.id = se.event_id WHERE se.transaction_id = transactions.id LIMIT 1) AS split_event_name
        FROM transactions WHERE 1=1`;
    const params = [];

    if (month) {
        query += " AND strftime('%Y-%m', date) = ?";
        params.push(month);
    }
    if (direction) {
        query += " AND direction = ?";
        params.push(direction);
    }
    if (dateFrom) {
        query += " AND date >= ?";
        params.push(dateFrom);
    }
    if (dateTo) {
        query += " AND date <= ?";
        params.push(dateTo);
    }
    if (type && type !== 'Tutte') {
        query += " AND type = ?";
        params.push(type);
    }
    if (req.query.subcategory) {
        query += " AND subcategory = ?";
        params.push(req.query.subcategory);
    }
    if (req.query.note) {
        query += " AND note LIKE ?";
        params.push(`%${req.query.note.trim()}%`);
    }
    if (name) {
        if (exact === 'true') {
            query += " AND description = ? COLLATE NOCASE";
            params.push(name.trim());
        } else {
            query += " AND description LIKE ?";
            params.push(`%${name.trim()}%`);
        }
    }
    if (description) {
        query += " AND raw_description LIKE ?";
        params.push(`%${description.trim()}%`);
    }
    if (amountMin) {
        query += " AND amount >= ?";
        params.push(parseFloat(amountMin));
    }
    if (amountMax) {
        query += " AND amount <= ?";
        params.push(parseFloat(amountMax));
    }

    // Sorting logic
    const allowedSortFields = ['date', 'amount', 'type', 'subcategory', 'note', 'description', 'direction', 'raw_description', 'value_date', 'accounting_date'];
    const sortField = allowedSortFields.includes(sortBy) ? sortBy : 'date';
    const order = (sortOrder === 'ASC' || sortOrder === 'DESC') ? sortOrder : 'DESC';

    const sortExpr = (sortField === 'value_date' || sortField === 'accounting_date')
        ? `COALESCE(${sortField}, date)`
        : sortField;
    query += ` ORDER BY ${sortExpr} ${order}, id DESC`;

    try {
        const stmt = db.prepare(query);
        res.json(stmt.all(...params));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/transactions', (req, res) => {
    try {
        const { date, amount, direction, type, subcategory, note, description, raw_description, recurring } = req.body;
        const raw = raw_description || description || '';
        const auto = classifyTx(raw, direction, parseFloat(amount));
        const info = db.prepare(`
            INSERT INTO transactions (date, amount, direction, type, subcategory, description, note, raw_description, recurring, rule_id, manual)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
            date, amount, direction,
            type || auto.category,
            subcategory !== undefined ? (subcategory || null) : (type ? null : auto.subcategory),
            description || auto.name,
            note !== undefined ? (note || null) : auto.note,
            raw, recurring ? 1 : 0,
            type ? null : auto.rule_id,
            type ? 1 : 0
        );
        res.json({ id: info.lastInsertRowid });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/transactions/:id', (req, res) => {
    const stmt = db.prepare('DELETE FROM transactions WHERE id = ?');
    stmt.run(req.params.id);
    res.json({ success: true });
});

// Fields editable by the user. Editing classification fields marks the row as manual,
// so re-applying rules will not overwrite it unless explicitly requested.
const EDITABLE_TX_FIELDS = ['type', 'subcategory', 'description', 'note', 'amount', 'date'];
const CLASSIFICATION_FIELDS = ['type', 'subcategory', 'description', 'note'];

const buildTxUpdate = (body) => {
    const updates = [];
    const params = [];
    for (const f of EDITABLE_TX_FIELDS) {
        if (body[f] === undefined) continue;
        let v = body[f];
        if (f === 'amount') v = parseFloat(v);
        if ((f === 'subcategory' || f === 'note') && (v === '' || v === null)) v = null;
        updates.push(`${f} = ?`);
        params.push(v);
    }
    if (CLASSIFICATION_FIELDS.some(f => body[f] !== undefined)) updates.push('manual = 1');
    if (body.type !== undefined && body.subcategory === undefined) {
        // Changing category drops a subcategory that does not belong to it
        updates.push(`subcategory = CASE WHEN EXISTS (SELECT 1 FROM subcategories s JOIN categories c ON c.id = s.category_id WHERE s.name = transactions.subcategory AND c.name = ? AND c.direction = transactions.direction) THEN subcategory ELSE NULL END`);
        params.push(body.type);
    }
    return { updates, params };
};

app.put('/api/transactions/:id', (req, res) => {
    try {
        const { updates, params } = buildTxUpdate(req.body);
        if (!updates.length) return res.json({ success: true });
        db.prepare(`UPDATE transactions SET ${updates.join(', ')} WHERE id = ?`).run(...params, req.params.id);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/transactions/batch/update', (req, res) => {
    const { ids, updates: body } = req.body;
    if (!ids || !ids.length || !body) return res.status(400).json({ error: 'Invalid batch update request' });
    try {
        const { updates, params } = buildTxUpdate(body);
        if (!updates.length) return res.json({ success: true });
        const placeholders = ids.map(() => '?').join(',');
        db.prepare(`UPDATE transactions SET ${updates.join(', ')} WHERE id IN (${placeholders})`).run(...params, ...ids);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/transactions/batch/month', (req, res) => {
    const { month } = req.query;
    if (!month) return res.status(400).json({ error: 'Month is required' });
    const stmt = db.prepare("DELETE FROM transactions WHERE strftime('%Y-%m', date) = ?");
    const info = stmt.run(month);
    res.json({ success: true, deleted: info.changes });
});

app.post('/api/reset', (req, res) => {
    try {
        db.exec("DELETE FROM transactions");
        db.exec("DELETE FROM sqlite_sequence WHERE name='transactions'");
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 2. Estimated Expenses
app.get('/api/estimated', (req, res) => {
    try {
        const stmt = db.prepare('SELECT * FROM estimated_expenses ORDER BY date ASC');
        res.json(stmt.all());
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/estimated', (req, res) => {
    try {
        const { date, amount, direction, category, subcategory, note, description } = req.body;
        const stmt = db.prepare(`
            INSERT INTO estimated_expenses (date, amount, direction, category, subcategory, note, description)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `);
        const err = validateEstimate({ date, amount, direction });
        if (err) return res.status(400).json({ error: err });
        const info = stmt.run(date, parseFloat(amount), direction, category || getDefaultCategory(db, direction), subcategory || null, note || null, description || null);
        res.json({ id: info.lastInsertRowid });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

const validateEstimate = (e, partial = false) => {
    if ((!partial || e.date !== undefined) && !/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) return 'Data non valida';
    if ((!partial || e.amount !== undefined) && !(parseFloat(e.amount) > 0)) return "L'importo deve essere maggiore di zero";
    if ((!partial || e.direction !== undefined) && !['IN', 'OUT'].includes(e.direction)) return 'Tipo non valido';
    return null;
};

// Edit an estimate: only whitelisted fields; changing type or category resets what no longer fits
app.put('/api/estimated/:id', (req, res) => {
    try {
        const current = db.prepare('SELECT * FROM estimated_expenses WHERE id = ?').get(req.params.id);
        if (!current) return res.status(404).json({ error: 'Stima non trovata' });
        const allowed = ['date', 'amount', 'direction', 'category', 'subcategory', 'note', 'description'];
        const upd = {};
        for (const k of allowed) if (req.body[k] !== undefined) upd[k] = req.body[k] === '' ? null : req.body[k];
        const err = validateEstimate(upd, true);
        if (err) return res.status(400).json({ error: err });
        if (upd.amount !== undefined) upd.amount = parseFloat(upd.amount);
        const next = { ...current, ...upd };
        // Category must exist for the direction, otherwise use the default one
        const catOk = next.category && db.prepare('SELECT 1 FROM categories WHERE name = ? AND direction = ?').get(next.category, next.direction);
        if (!catOk) { upd.category = getDefaultCategory(db, next.direction); upd.subcategory = null; }
        else if (upd.category !== undefined && upd.category !== current.category && upd.subcategory === undefined) upd.subcategory = null;
        const keys = Object.keys(upd);
        if (keys.length) db.prepare(`UPDATE estimated_expenses SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map(k => upd[k]), req.params.id);
        res.json(db.prepare('SELECT * FROM estimated_expenses WHERE id = ?').get(req.params.id));
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/estimated/:id', (req, res) => {
    try {
        const stmt = db.prepare('DELETE FROM estimated_expenses WHERE id = ?');
        stmt.run(req.params.id);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});


// 1.5 Settings
app.get('/api/settings', (req, res) => {
    const rows = db.prepare('SELECT * FROM settings').all();
    const settings = rows.reduce((acc, row) => ({ ...acc, [row.key]: row.value }), {});
    res.json(settings);
});

app.post('/api/settings', (req, res) => {
    const { key, value } = req.body;
    const stmt = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
    stmt.run(key, value.toString());
    res.json({ success: true });
});

// 1.6 Savings / Goals
app.get('/api/savings', (req, res) => {
    res.json(db.prepare('SELECT * FROM savings_goals').all());
});

app.post('/api/savings', (req, res) => {
    const { name, target_amount, deadline, monthly_contribution } = req.body;
    const stmt = db.prepare('INSERT INTO savings_goals (name, target_amount, current_amount, deadline, monthly_contribution) VALUES (?, ?, 0, ?, ?)');
    const info = stmt.run(name, target_amount, deadline, monthly_contribution || 0);
    res.json({ id: info.lastInsertRowid });
});

app.put('/api/savings/:id', (req, res) => {
    const { name, target_amount, current_amount, deadline, monthly_contribution } = req.body;
    const fields = [];
    const params = [];

    if (name !== undefined) { fields.push('name = ?'); params.push(name); }
    if (target_amount !== undefined) { fields.push('target_amount = ?'); params.push(target_amount); }
    if (current_amount !== undefined) { fields.push('current_amount = ?'); params.push(current_amount); }
    if (deadline !== undefined) { fields.push('deadline = ?'); params.push(deadline); }
    if (monthly_contribution !== undefined) { fields.push('monthly_contribution = ?'); params.push(monthly_contribution); }

    if (fields.length > 0) {
        params.push(req.params.id);
        const stmt = db.prepare(`UPDATE savings_goals SET ${fields.join(', ')} WHERE id = ?`);
        stmt.run(...params);
    }
    res.json({ success: true });
});

app.delete('/api/savings/:id', (req, res) => {
    db.prepare('DELETE FROM savings_goals WHERE id = ?').run(req.params.id);
    res.json({ success: true });
});

// 1.7 Recurring Expenses: flexible schedule, fixed or average amount (see recurrence.js)
const isRecurringDue = (r, monthStr) => isDue(r, monthStr);

// Distinct movement names (for the "average of real expenses" picker), filtered while typing
app.get('/api/transactions/names', (req, res) => {
    try {
        const q = (req.query.q || '').trim();
        const direction = req.query.direction === 'IN' ? 'IN' : 'OUT';
        const rows = db.prepare(`
            SELECT description AS name, COUNT(*) AS count, ROUND(SUM(amount), 2) AS total, MAX(date) AS last_date, type AS category
            FROM transactions
            WHERE direction = ? AND description IS NOT NULL AND description <> '' ${q ? 'AND (description LIKE ? OR raw_description LIKE ?)' : ''}
            GROUP BY description COLLATE NOCASE
            ORDER BY last_date DESC
            LIMIT ?
        `).all(direction, ...(q ? [`%${q}%`, `%${q}%`] : []), Math.min(200, parseInt(req.query.limit) || 40));
        res.json(rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

/**
 * Guess schedule, day and amount of a recurring expense from past movements.
 * GET /api/recurring/detect?name=...  (several names separated by "|"; matches the movement name or the bank description)
 */
app.get('/api/recurring/detect', (req, res) => {
    try {
        const names = (req.query.name || '').split('|').map(s => s.trim()).filter(Boolean);
        if (!names.length) return res.json({ found: 0 });
        const rows = db.prepare(`
            SELECT date, amount FROM transactions
            WHERE direction = 'OUT' AND (${names.map(() => '(description = ? COLLATE NOCASE OR raw_description LIKE ?)').join(' OR ')})
            ORDER BY date DESC LIMIT 120
        `).all(...names.flatMap(n => [n, `%${n}%`]));
        if (!rows.length) return res.json({ found: 0 });

        const last = rows[0];
        const months = [...new Set(rows.map(r => r.date.slice(0, 7)))].sort();
        const idx = (m) => parseInt(m.slice(0, 4)) * 12 + parseInt(m.slice(5, 7));
        const gaps = months.slice(1).map((m, i) => idx(m) - idx(months[i]));
        const median = (arr) => { const a = [...arr].sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };
        // Interval: median gap between months with a movement, snapped to a usual value
        const usual = [1, 2, 3, 4, 6, 12, 24, 36];
        const g = gaps.length ? median(gaps) : 12;
        const interval = usual.reduce((best, u) => Math.abs(u - g) < Math.abs(best - g) ? u : best, 1);
        const lastMonth = last.date.slice(0, 7);
        const sample = rows.slice(0, Math.max(1, Math.min(rows.length, Math.round(12 / interval))));
        const amounts = sample.map(r => r.amount);
        res.json({
            found: rows.length,
            interval_months: interval,
            frequency: interval === 1 ? 'monthly' : 'yearly',
            start_month: interval === 1 ? null : lastMonth,
            month_of_year: parseInt(lastMonth.slice(5, 7)),
            day_of_month: median(sample.map(r => parseInt(r.date.slice(8, 10)))),
            amount: Math.round(amounts.reduce((t, a) => t + a, 0) / amounts.length * 100) / 100,
            min_amount: Math.min(...amounts),
            max_amount: Math.max(...amounts),
            last_date: last.date,
            months: months.slice(-24).reverse()
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Validate and build the columns of a template from the request body
const buildRecurring = (b, current = {}) => {
    const out = normalizeSchedule(b, current);
    const pick = (k) => b[k] !== undefined ? b[k] : current[k];
    out.name = (pick('name') || '').toString().trim();
    if (!out.name) throw new Error('Il nome è obbligatorio');
    out.category = pick('category') || getDefaultCategory(db, 'OUT');
    out.subcategory = pick('subcategory') || null;
    out.note = pick('note') || null;
    out.description = pick('description') || '';
    out.is_average = pick('is_average') ? 1 : 0;
    out.average_sources = JSON.stringify(parseSources(pick('average_sources')));
    out.average_window = Math.max(0, parseInt(pick('average_window') ?? 12) || 0);
    if (out.is_average && !parseSources(out.average_sources).length) throw new Error('Scegli almeno una spesa reale su cui calcolare la media');
    const amount = parseFloat(pick('amount'));
    if (out.is_average) {
        // Keep the current average in "amount" too (used if the movements disappear)
        const avg = computeAverage(db, { ...out });
        out.amount = avg && avg.count ? avg.perOccurrence : (amount > 0 ? amount : 0);
    } else {
        if (!(amount > 0)) throw new Error("L'importo deve essere maggiore di zero");
        out.amount = amount;
    }
    const num = (k) => { const v = pick(k); return v === '' || v === null || v === undefined ? null : parseFloat(v); };
    out.min_amount = num('min_amount');
    out.max_amount = num('max_amount');
    out.day_of_month = Math.min(31, Math.max(1, parseInt(pick('day_of_month')) || 1));
    return out;
};

app.get('/api/recurring', (req, res) => {
    try {
        res.json(loadRecurring(db).sort((a, b) =>
            (a.is_monthly === b.is_monthly ? 0 : a.is_monthly ? -1 : 1) || (a.next_due || '9999').localeCompare(b.next_due || '9999') || a.name.localeCompare(b.name)));
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Computed values of an unsaved template (live preview in the form)
app.post('/api/recurring/preview', (req, res) => {
    try {
        const b = { ...req.body };
        if (!b.name) b.name = '-';
        if (!b.is_average && !(parseFloat(b.amount) > 0)) b.amount = 0.01;
        const cols = buildRecurring(b);
        res.json(enrich(db, cols));
    } catch (err) { res.status(400).json({ error: err.message }); }
});

app.post('/api/recurring', (req, res) => {
    try {
        const cols = buildRecurring(req.body);
        const keys = Object.keys(cols);
        const info = db.prepare(`INSERT INTO recurring_expenses (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...keys.map(k => cols[k]));
        res.json({ id: info.lastInsertRowid });
    } catch (err) { res.status(400).json({ error: err.message }); }
});

app.put('/api/recurring/:id', (req, res) => {
    try {
        const current = db.prepare('SELECT * FROM recurring_expenses WHERE id = ?').get(req.params.id);
        if (!current) return res.status(404).json({ error: 'Spesa ricorrente non trovata' });
        const cols = buildRecurring(req.body, current);
        const keys = Object.keys(cols);
        db.prepare(`UPDATE recurring_expenses SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map(k => cols[k]), req.params.id);
        res.json({ success: true });
    } catch (err) { res.status(400).json({ error: err.message }); }
});

app.delete('/api/recurring/:id', (req, res) => {
    db.prepare('DELETE FROM recurring_expenses WHERE id = ?').run(req.params.id);
    res.json({ success: true });
});


// 2. Summary
app.get('/api/summary', (req, res) => {
    try {
        const { month, year, historyLimit } = req.query;

        // Default to current month/year if not provided
        const now = new Date();
        const currentYearStr = now.getFullYear().toString();
        const currentMonthStr = now.toISOString().slice(0, 7);
        const limit = parseInt(historyLimit) || 12;

        // 1. Prepare Statements
        const incomeStmt = db.prepare("SELECT SUM(amount) as total FROM transactions WHERE direction = 'IN' AND strftime('%Y-%m', date) = ?");
        const expenseStmt = db.prepare("SELECT SUM(amount) as total FROM transactions WHERE direction = 'OUT' AND strftime('%Y-%m', date) = ?");
        const annualIncomeStmt = db.prepare("SELECT SUM(amount) as total FROM transactions WHERE direction = 'IN' AND strftime('%Y', date) = ?");
        const annualExpenseStmt = db.prepare("SELECT SUM(amount) as total FROM transactions WHERE direction = 'OUT' AND strftime('%Y', date) = ?");
        const incomeDistStmt = db.prepare(`
            SELECT type, SUM(amount) as value 
            FROM transactions 
            WHERE direction = 'IN' AND strftime('%Y-%m', date) = ? 
            GROUP BY type 
            ORDER BY value DESC
        `);
        const expenseDistStmt = db.prepare(`
            SELECT type, SUM(amount) as value 
            FROM transactions 
            WHERE direction = 'OUT' AND strftime('%Y-%m', date) = ? 
            GROUP BY type 
            ORDER BY value DESC
        `);

        // 2. Logic to Find Best Default Month
        let filterMonth = month || currentMonthStr;

        // If no explicit month, check if current month has data
        if (!month) {
            const currentData = (incomeStmt.get(currentMonthStr).total || 0) + (expenseStmt.get(currentMonthStr).total || 0);
            if (currentData === 0) {
                const lastMonth = db.prepare("SELECT strftime('%Y-%m', date) as last_month FROM transactions ORDER BY date DESC LIMIT 1").get();
                if (lastMonth) filterMonth = lastMonth.last_month;
            }
        }
        const filterYear = year || filterMonth.split('-')[0];

        // 3. Fetch Data with Final Filter
        const monthlyIncome = incomeStmt.get(filterMonth).total || 0;
        const monthlyExpenses = expenseStmt.get(filterMonth).total || 0;
        const yearlyIncome = annualIncomeStmt.get(filterYear).total || 0;
        const yearlyExpenses = annualExpenseStmt.get(filterYear).total || 0;
        const incomeDistribution = incomeDistStmt.all(filterMonth);
        const expenseDistribution = expenseDistStmt.all(filterMonth);

        // 4. Fetch History
        const { startDate, endDate } = req.query;
        let historyQuery = `
            SELECT strftime('%Y-%m', date) as month, 
                   SUM(CASE WHEN direction = 'IN' THEN amount ELSE 0 END) as income, 
                   SUM(CASE WHEN direction = 'OUT' THEN amount ELSE 0 END) as expenses
            FROM transactions 
            WHERE 1=1
        `;
        const historyParams = [];

        if (startDate) {
            historyQuery += " AND date >= ?";
            historyParams.push(startDate);
        }
        if (endDate) {
            historyQuery += " AND date <= ?";
            historyParams.push(endDate);
        }

        historyQuery += " GROUP BY month ORDER BY month DESC";

        if (!startDate && !endDate) {
            historyQuery += " LIMIT ?";
            historyParams.push(limit);
        }

        const historyRaw = db.prepare(historyQuery).all(...historyParams).reverse();

        // 5. Available Years
        const availableYearsStmt = db.prepare("SELECT DISTINCT strftime('%Y', date) as year FROM transactions ORDER BY year DESC");
        const availableYears = availableYearsStmt.all().map(r => r.year);

        // 5.5 Recurring Expenses Summary for selected month
        // Recurring templates with computed amounts (fixed or average of real movements)
        const allRecurring = loadRecurring(db).map(r => ({ ...r, amount: r.effective_amount }));
        const dueThisMonth = allRecurring.filter(r => isRecurringDue(r, filterMonth));
        // A template counts as recorded if a movement this month has its name or one of its average sources
        const namesThisMonth = new Set(db.prepare("SELECT UPPER(description) AS d FROM transactions WHERE direction = 'OUT' AND strftime('%Y-%m', date) = ?").all(filterMonth).map(t => t.d));
        const isRecorded = (r) => matchNames(r).some(n => namesThisMonth.has(n));
        const recordedRecurringCount = dueThisMonth.filter(isRecorded).length;

        const recurringStats = {
            totalTemplates: dueThisMonth.length,
            recordedThisMonth: recordedRecurringCount,
            totalExpectedAmount: dueThisMonth.reduce((acc, r) => acc + r.amount, 0),
            // Non-monthly templates due this month (quarterly, yearly, specific months…)
            yearlyDueThisMonth: dueThisMonth.filter(r => !r.is_monthly).map(r => ({ name: r.name, amount: r.amount, schedule: r.schedule_text })),
            monthlyEquivalent: allRecurring.filter(r => !r.ended).reduce((acc, r) => acc + r.monthly_amount, 0),
            yearlyEquivalent: allRecurring.filter(r => !r.ended).reduce((acc, r) => acc + r.yearly_amount, 0)
        };
        // Salary categories and "large expense" threshold are configurable (Options page)
        const salaryFilter = "direction = 'IN' AND type IN (SELECT name FROM categories WHERE direction = 'IN' AND role = 'salary')";
        const largeThreshold = parseFloat(db.prepare("SELECT value FROM settings WHERE key = 'large_expense_threshold'").get()?.value) || Infinity;
        const stipendioTotal = db.prepare(`SELECT SUM(amount) as total FROM transactions WHERE ${salaryFilter}`).get().total || 0;
        const normalExpensesTotal = db.prepare("SELECT SUM(amount) as total FROM transactions WHERE direction = 'OUT' AND amount < ?").get(largeThreshold).total || 0;

        // Calculate months based on first SALARY date, not first transaction
        const firstSalaryDate = db.prepare(`SELECT MIN(date) as d FROM transactions WHERE ${salaryFilter}`).get()?.d;
        const firstExpenseDate = db.prepare("SELECT MIN(date) as d FROM transactions WHERE direction = 'OUT'").get()?.d;

        const incomeMonths = firstSalaryDate
            ? Math.max(1, (new Date().getFullYear() - new Date(firstSalaryDate).getFullYear()) * 12 + (new Date().getMonth() - new Date(firstSalaryDate).getMonth()) + 1)
            : 1;
        const expenseMonths = firstExpenseDate
            ? Math.max(1, (new Date().getFullYear() - new Date(firstExpenseDate).getFullYear()) * 12 + (new Date().getMonth() - new Date(firstExpenseDate).getMonth()) + 1)
            : 1;

        const avgIncome = stipendioTotal / incomeMonths;
        // Yearly recurring expenses are projected in their billing month: take their monthly share out of
        // the historical average (only those below the threshold are in it) so they are not counted twice
        const yearlyShareInAvg = allRecurring
            .filter(r => !r.is_monthly && !r.ended && r.amount < largeThreshold)
            .reduce((acc, r) => acc + r.monthly_amount, 0);
        const avgNormalExpense = Math.max(0, normalExpensesTotal / expenseMonths - yearlyShareInAvg);

        let balance = 0;
        if (historyRaw.length > 0) {
            const firstMonth = historyRaw[0].month;
            const startBalanceStmt = db.prepare("SELECT SUM(CASE WHEN direction = 'IN' THEN amount ELSE -amount END) as total FROM transactions WHERE strftime('%Y-%m', date) < ?");
            balance = startBalanceStmt.get(firstMonth).total || 0;
        }

        const history = historyRaw.map(h => {
            balance += (h.income - h.expenses);
            return { ...h, balance, projectedBalance: balance, isFuture: false };
        });

        // 6.2 Advanced Projection factoring in Savings Goals
        const activeGoals = db.prepare("SELECT id, name, target_amount, current_amount, monthly_contribution FROM savings_goals").all();
        let projectedGoals = activeGoals.map(g => ({ ...g, tempBalance: g.current_amount }));

        let runningProjectedBalance = balance - activeGoals.reduce((acc, g) => acc + g.current_amount, 0); // Start from Real Availability
        const futureMonths = [];
        const estimatesStmt = db.prepare("SELECT SUM(CASE WHEN direction = 'IN' THEN amount ELSE -amount END) as total FROM estimated_expenses WHERE strftime('%Y-%m', date) = ?");

        for (let i = 0; i <= 12; i++) {
            const futureDate = new Date(now.getFullYear(), now.getMonth() + i, 1);
            const monthStr = futureDate.toISOString().slice(0, 7);
            const manualEstimateDelta = estimatesStmt.get(monthStr).total || 0;

            // Calculate monthly contribution for this month
            let monthlySavingsAllocation = 0;
            projectedGoals.forEach(g => {
                if (g.tempBalance < g.target_amount && g.monthly_contribution > 0) {
                    const canSave = Math.min(g.monthly_contribution, g.target_amount - g.tempBalance);
                    g.tempBalance += canSave;
                    monthlySavingsAllocation += canSave;
                }
            });

            // Calculate missing recurring expenses for this future month
            let missingRecurringAmount = 0;
            if (i > 0) {
                missingRecurringAmount = allRecurring.filter(r => isRecurringDue(r, monthStr)).reduce((acc, r) => acc + r.amount, 0);
            } else {
                // For current month, subtract recurring that were NOT yet recorded
                missingRecurringAmount = allRecurring
                    .filter(r => isRecurringDue(r, filterMonth) && !isRecorded(r))
                    .reduce((acc, r) => acc + r.amount, 0);
            }

            if (i === 0) {
                const histIdx = history.findIndex(h => h.month === monthStr);
                if (histIdx !== -1) {
                    history[histIdx].projectedBalance = runningProjectedBalance + manualEstimateDelta - missingRecurringAmount; // Factoring in REAL availability
                    runningProjectedBalance = history[histIdx].projectedBalance;
                } else {
                    runningProjectedBalance += manualEstimateDelta - missingRecurringAmount;
                }
                continue;
            }

            const yearlyDue = allRecurring.filter(r => !r.is_monthly && isRecurringDue(r, monthStr)).reduce((acc, r) => acc + r.amount, 0);
            runningProjectedBalance += (avgIncome - avgNormalExpense) - yearlyDue + manualEstimateDelta - monthlySavingsAllocation;
            futureMonths.push({
                month: monthStr + " (Stima)",
                income: avgIncome,
                expenses: avgNormalExpense + yearlyDue,
                yearlyRecurring: yearlyDue,
                estimatesDelta: manualEstimateDelta,
                balance: null,
                projectedBalance: runningProjectedBalance,
                isFuture: true
            });
        }

        // 7. Previous Month for Comparison
        const prevDate = new Date(filterMonth + '-01');
        prevDate.setMonth(prevDate.getMonth() - 1);
        const prevMonthStr = prevDate.toISOString().slice(0, 7);
        const prevIncome = incomeStmt.get(prevMonthStr).total || 0;
        const prevExpenses = expenseStmt.get(prevMonthStr).total || 0;

        // 8. Top Expense Categories
        const topCategoriesStmt = db.prepare(`
        SELECT type as name, SUM(amount) as value 
        FROM transactions 
        WHERE direction = 'OUT' AND strftime('%Y-%m', date) = ? 
        GROUP BY type 
        ORDER BY value DESC 
        LIMIT 7
    `);
        const topCategories = topCategoriesStmt.all(filterMonth).map(cat => {
            const prevCatVal = db.prepare("SELECT SUM(amount) as total FROM transactions WHERE direction = 'OUT' AND type = ? AND strftime('%Y-%m', date) = ?").get(cat.name, prevMonthStr).total || 0;
            const change = prevCatVal > 0 ? ((cat.value - prevCatVal) / prevCatVal) * 100 : 0;
            return { ...cat, change };
        });

        const totalBalance = db.prepare("SELECT SUM(CASE WHEN direction = 'IN' THEN amount ELSE -amount END) as total FROM transactions").get().total || 0;

        res.json({
            currentMonth: {
                income: monthlyIncome,
                expenses: monthlyExpenses,
                incomeDistribution,
                expenseDistribution,
                filterMonth,
                prevMonth: { income: prevIncome, expenses: prevExpenses },
                topCategories,
                savingsGoal: parseFloat(db.prepare("SELECT value FROM settings WHERE key = 'savings_goal'").get()?.value || 500),
                recurringStats
            },
            currentYear: { income: yearlyIncome, expenses: yearlyExpenses },
            totalBalance,
            availableYears,
            history: [...history, ...futureMonths]
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/stats/pivot', (req, res) => {
    const { direction, groupBy } = req.query; // direction: 'IN'/'OUT', groupBy: 'type'/'description'
    const groupField = groupBy === 'description' ? 'description' : 'type';
    const directionVal = direction === 'IN' ? 'IN' : 'OUT';

    const query = `
        SELECT 
            strftime('%Y', date) as year,
            strftime('%m', date) as month,
            type as category,
            COALESCE(subcategory, '') as subcategory,
            COALESCE(description, '') as name,
            SUM(amount) as total
        FROM transactions
        WHERE direction = ?
        GROUP BY 1, 2, 3, 4, 5
        ORDER BY 1 DESC, 3 ASC, 4 ASC, 5 ASC
    `;

    try {
        const rows = db.prepare(query).all(directionVal);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});




// --- CATEGORIES, SUBCATEGORIES & RULES API ---

const dirLabel = (d) => d === 'IN' ? 'Entrate' : 'Uscite';

app.get('/api/categories', (req, res) => {
    try {
        const categories = db.prepare('SELECT * FROM categories ORDER BY direction DESC, name ASC').all();
        const subs = db.prepare('SELECT * FROM subcategories ORDER BY name ASC').all();
        const rules = loadRules(db, { onlyEnabled: false });
        // Movement counts per category / subcategory (category names can repeat across directions)
        const counts = db.prepare('SELECT direction, type, subcategory, COUNT(*) AS n FROM transactions GROUP BY direction, type, subcategory').all();
        const countFor = (cat, sub) => counts
            .filter(c => c.direction === cat.direction && c.type === cat.name && (sub === undefined || c.subcategory === sub))
            .reduce((t, c) => t + c.n, 0);
        res.json(categories.map(cat => ({
            ...cat,
            subcategories: subs.filter(s => s.category_id === cat.id).map(s => ({ ...s, tx_count: countFor(cat, s.name) })),
            rules_count: rules.filter(r => r.category_id === cat.id).length,
            tx_count: countFor(cat)
        })));
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/categories', (req, res) => {
    const { name, direction } = req.body;
    try {
        if (!name || !name.trim()) return res.status(400).json({ error: 'Nome obbligatorio' });
        const existing = db.prepare('SELECT id FROM categories WHERE name = ? AND direction = ?').get(name.trim(), direction);
        if (existing) return res.status(400).json({ error: `La categoria "${name}" esiste già per le ${dirLabel(direction)}` });
        const info = db.prepare('INSERT INTO categories (name, direction) VALUES (?, ?)').run(name.trim(), direction);
        invalidateRules();
        res.json({ id: info.lastInsertRowid });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/categories/:id', (req, res) => {
    const { name, is_default, role } = req.body;
    try {
        const cat = db.prepare('SELECT * FROM categories WHERE id = ?').get(req.params.id);
        if (!cat) return res.status(404).json({ error: 'Category not found' });
        const direction = cat.direction;

        const tx = db.transaction(() => {
            if (name !== undefined && name.trim() && name.trim() !== cat.name) {
                const newName = name.trim();
                const existing = db.prepare('SELECT id FROM categories WHERE name = ? AND direction = ? AND id != ?').get(newName, direction, req.params.id);
                if (existing) throw Object.assign(new Error(`La categoria "${newName}" esiste già per le ${dirLabel(direction)}`), { status: 400 });
                db.prepare('UPDATE categories SET name = ? WHERE id = ?').run(newName, req.params.id);
                // Cascade rename (categories are stored by name on movements)
                db.prepare('UPDATE transactions SET type = ? WHERE type = ? AND direction = ?').run(newName, cat.name, direction);
                if (direction === 'OUT') db.prepare('UPDATE recurring_expenses SET category = ? WHERE category = ?').run(newName, cat.name);
                db.prepare('UPDATE estimated_expenses SET category = ? WHERE category = ? AND direction = ?').run(newName, cat.name, direction);
            }
            if (is_default) {
                db.prepare('UPDATE categories SET is_default = 0 WHERE direction = ?').run(direction);
                db.prepare('UPDATE categories SET is_default = 1 WHERE id = ?').run(req.params.id);
            }
            if (role !== undefined) db.prepare('UPDATE categories SET role = ? WHERE id = ?').run(role || null, req.params.id);
        });
        tx();
        invalidateRules();
        res.json({ success: true });
    } catch (err) {
        res.status(err.status || 500).json({ error: err.message });
    }
});

app.delete('/api/categories/:id', (req, res) => {
    try {
        const cat = db.prepare('SELECT * FROM categories WHERE id = ?').get(req.params.id);
        if (!cat) return res.json({ success: true });
        if (cat.is_default) {
            return res.status(400).json({ error: `"${cat.name}" è la categoria predefinita delle ${dirLabel(cat.direction)}: scegline un'altra come predefinita prima di eliminarla` });
        }
        const fallback = getDefaultCategory(db, cat.direction);
        const deleteTx = db.transaction(() => {
            db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);
            // Orphans go to the default category of the same direction
            db.prepare('UPDATE transactions SET type = ?, subcategory = NULL WHERE type = ? AND direction = ?').run(fallback, cat.name, cat.direction);
            if (cat.direction === 'OUT') db.prepare('UPDATE recurring_expenses SET category = ?, subcategory = NULL WHERE category = ?').run(fallback, cat.name);
            db.prepare('UPDATE estimated_expenses SET category = ?, subcategory = NULL WHERE category = ? AND direction = ?').run(fallback, cat.name, cat.direction);
        });
        deleteTx();
        invalidateRules();
        res.json({ success: true, movedTo: fallback });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Subcategories (optional, per category)
app.post('/api/categories/:id/subcategories', (req, res) => {
    try {
        const name = (req.body.name || '').trim();
        if (!name) return res.status(400).json({ error: 'Nome obbligatorio' });
        const info = db.prepare('INSERT INTO subcategories (category_id, name) VALUES (?, ?)').run(req.params.id, name);
        invalidateRules();
        res.json({ id: info.lastInsertRowid });
    } catch (err) {
        if (err.message.includes('UNIQUE')) return res.status(400).json({ error: 'Sottocategoria già esistente' });
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/subcategories/:id', (req, res) => {
    try {
        const name = (req.body.name || '').trim();
        if (!name) return res.status(400).json({ error: 'Nome obbligatorio' });
        const sub = db.prepare('SELECT s.*, c.name AS category_name, c.direction FROM subcategories s JOIN categories c ON c.id = s.category_id WHERE s.id = ?').get(req.params.id);
        if (!sub) return res.status(404).json({ error: 'Not found' });
        db.transaction(() => {
            db.prepare('UPDATE subcategories SET name = ? WHERE id = ?').run(name, sub.id);
            db.prepare('UPDATE transactions SET subcategory = ? WHERE subcategory = ? AND type = ? AND direction = ?').run(name, sub.name, sub.category_name, sub.direction);
            if (sub.direction === 'OUT') db.prepare('UPDATE recurring_expenses SET subcategory = ? WHERE subcategory = ? AND category = ?').run(name, sub.name, sub.category_name);
            db.prepare('UPDATE estimated_expenses SET subcategory = ? WHERE subcategory = ? AND category = ? AND direction = ?').run(name, sub.name, sub.category_name, sub.direction);
        })();
        invalidateRules();
        res.json({ success: true });
    } catch (err) {
        if (err.message.includes('UNIQUE')) return res.status(400).json({ error: 'Sottocategoria già esistente' });
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/subcategories/:id', (req, res) => {
    try {
        const sub = db.prepare('SELECT s.*, c.name AS category_name, c.direction FROM subcategories s JOIN categories c ON c.id = s.category_id WHERE s.id = ?').get(req.params.id);
        if (!sub) return res.json({ success: true });
        db.transaction(() => {
            db.prepare('DELETE FROM subcategories WHERE id = ?').run(sub.id);
            db.prepare('UPDATE transactions SET subcategory = NULL WHERE subcategory = ? AND type = ? AND direction = ?').run(sub.name, sub.category_name, sub.direction);
            if (sub.direction === 'OUT') db.prepare('UPDATE recurring_expenses SET subcategory = NULL WHERE subcategory = ? AND category = ?').run(sub.name, sub.category_name);
            db.prepare('UPDATE estimated_expenses SET subcategory = NULL WHERE subcategory = ? AND category = ? AND direction = ?').run(sub.name, sub.category_name, sub.direction);
        })();
        invalidateRules();
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Rules
const RULE_FIELDS = ['parent_id', 'pattern', 'match_type', 'direction', 'amount_min', 'amount_max', 'category_id', 'subcategory_id', 'name', 'note', 'priority', 'enabled'];
const normalizeRule = (body) => {
    const r = {};
    for (const f of RULE_FIELDS) {
        if (body[f] === undefined) continue;
        let v = body[f];
        if (v === '') v = null;
        if (['amount_min', 'amount_max'].includes(f) && v !== null) v = parseFloat(v);
        if (['category_id', 'subcategory_id', 'priority', 'parent_id'].includes(f) && v !== null) v = parseInt(v);
        if (f === 'enabled') v = v ? 1 : 0;
        r[f] = v;
    }
    // Multiple conditions: stored as JSON; pattern/match_type keep a readable summary for lists and search
    if (body.conditions !== undefined) {
        const conds = getConditions({ conditions: Array.isArray(body.conditions) ? body.conditions : null });
        r._condsInput = Array.isArray(body.conditions) ? body.conditions : [];
        if (conds.length <= 1 && conds[0] && conds[0].values.length === 1 && conds[0].match_type !== 'not_contains') {
            // A single simple condition stays in the legacy columns
            r.conditions = null;
            r.pattern = conds[0].values[0];
            r.match_type = conds[0].match_type;
        } else {
            r.conditions = conds.length ? JSON.stringify(conds) : null;
            r.pattern = conds.length ? summarizeConditions(conds) : '';
            r.match_type = conds.find(c => c.match_type !== 'not_contains')?.match_type === 'regex' ? 'regex' : 'contains';
        }
        r._conds = conds;
    }
    return r;
};
// Columns to write (helper fields starting with _ are not columns)
const ruleColumns = (r) => Object.keys(r).filter(k => !k.startsWith('_'));
const validateRule = (r, partial = false) => {
    if (r._conds) {
        if (!r._conds.length) return 'Aggiungi almeno una condizione con un testo da cercare';
        if (r._condsInput.some(c => !MATCH_TYPES.includes(c.match_type))) return 'Tipo di condizione non valido';
        for (const c of r._conds) {
            if (c.match_type === 'regex') { const bad = c.values.find(v => !isValidRegex(v)); if (bad) return `Espressione regolare non valida: ${bad}`; }
        }
        if (!r._conds.some(c => c.match_type !== 'not_contains')) return 'Serve almeno una condizione positiva (contiene, inizia con, uguale a, regex)';
    } else if (!partial || r.pattern !== undefined) {
        if (!r.pattern || !r.pattern.toString().trim()) return 'Il testo da cercare è obbligatorio';
    }
    if (!r._conds && r.match_type === 'regex' && r.pattern && !isValidRegex(r.pattern)) return 'Espressione regolare non valida';
    if (!partial && !r.category_id && !r.subcategory_id && !r.name && !r.note) return 'La regola deve assegnare almeno categoria, sottocategoria, nome o nota';
    return null;
};

// Sub-rules: only one level, and they inherit the direction of the main rule
const checkParent = (r, selfId = null) => {
    if (r.parent_id === undefined || r.parent_id === null) return null;
    if (selfId && Number(r.parent_id) === Number(selfId)) return 'Una regola non può essere sottoregola di se stessa';
    const parent = db.prepare('SELECT * FROM rules WHERE id = ?').get(r.parent_id);
    if (!parent) return 'Regola principale non trovata';
    if (parent.parent_id) return 'Le sottoregole non possono avere a loro volta sottoregole';
    if (selfId && db.prepare('SELECT 1 FROM rules WHERE parent_id = ?').get(selfId)) return 'Questa regola ha già delle sottoregole: non può diventare una sottoregola';
    const parentDir = parent.direction || db.prepare('SELECT direction FROM categories WHERE id = ?').get(parent.category_id)?.direction || null;
    r.direction = parentDir;
    return null;
};

app.get('/api/rules', (req, res) => {
    try { res.json(loadRules(db, { onlyEnabled: false })); }
    catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/rules', (req, res) => {
    try {
        const r = normalizeRule(req.body);
        const error = validateRule(r) || checkParent(r);
        if (error) return res.status(400).json({ error });
        if (r.priority === undefined || r.priority === null) r.priority = 100;
        const keys = ruleColumns(r);
        const info = db.prepare(`INSERT INTO rules (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...keys.map(k => r[k]));
        invalidateRules();
        res.json({ id: info.lastInsertRowid });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/rules/:id', (req, res) => {
    try {
        const r = normalizeRule(req.body);
        const error = validateRule(r, true) || checkParent(r, req.params.id);
        if (error) return res.status(400).json({ error });
        const keys = ruleColumns(r);
        if (keys.length) db.prepare(`UPDATE rules SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map(k => r[k]), req.params.id);
        invalidateRules();
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/rules/:id', (req, res) => {
    try {
        db.prepare('DELETE FROM rules WHERE id = ?').run(req.params.id); // sub-rules are deleted too (cascade)
        db.prepare('UPDATE transactions SET rule_id = NULL WHERE rule_id IS NOT NULL AND rule_id NOT IN (SELECT id FROM rules)').run();
        invalidateRules();
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Try a description against the rules (live test in the Options page)
app.post('/api/rules/test', (req, res) => {
    try {
        const { text, direction, amount } = req.body;
        const result = classifyTx(text || '', direction || 'OUT', parseFloat(amount) || 0);
        const rule = result.rule_id ? getRules().find(r => r.id === result.rule_id) : null;
        // Every rule that matches (disabled ones too), in evaluation order, to explain the result:
        // main rules first, each followed by its matching sub-rules
        const tx = { text: text || '', direction: direction || 'OUT', amount: parseFloat(amount) || 0 };
        const all = loadRules(db, { onlyEnabled: false });
        const matches = [];
        for (const m of all.filter(r => !r.parent_id && ruleMatches(r, tx))) {
            matches.push(m);
            matches.push(...all.filter(r => r.parent_id === m.id && ruleMatches(r, tx)));
        }
        res.json({ ...result, rule, matches });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Per-rule statistics over all movements: how many it matches, how many it actually classifies (wins)
// and, for the others, which rule wins instead. Used to spot conflicts between rules.
app.get('/api/rules/stats', (req, res) => {
    try {
        const all = loadRules(db, { onlyEnabled: false });
        const enabled = loadRules(db, { onlyEnabled: true });
        const byId = new Map(all.map(r => [r.id, r]));
        const stats = {};
        for (const r of all) stats[r.id] = { matched: 0, won: 0, lost: {} };
        const rows = db.prepare('SELECT direction, amount, description, raw_description FROM transactions').all();
        for (const t of rows) {
            const tx = { text: t.raw_description || t.description, direction: t.direction, amount: t.amount };
            const win = resolveRules(enabled, tx);
            const mainMatch = new Map();
            for (const r of all) {
                let m;
                if (!r.parent_id) { m = ruleMatches(r, tx); mainMatch.set(r.id, m); }
                else {
                    if (!mainMatch.has(r.parent_id)) mainMatch.set(r.parent_id, byId.get(r.parent_id) ? ruleMatches(byId.get(r.parent_id), tx) : false);
                    m = mainMatch.get(r.parent_id) && ruleMatches(r, tx);
                }
                if (!m) continue;
                const st = stats[r.id];
                st.matched++;
                let winner = null;
                if (!r.parent_id) {
                    if (win && win.main.id === r.id) { st.won++; continue; }
                    winner = win ? win.main.id : null;
                } else {
                    if (win && win.sub && win.sub.id === r.id) { st.won++; continue; }
                    winner = win ? (win.main.id === r.parent_id ? (win.sub ? win.sub.id : null) : win.main.id) : null;
                }
                const key = winner ?? 'none';
                st.lost[key] = (st.lost[key] || 0) + 1;
            }
        }
        const out = {};
        for (const [id, st] of Object.entries(stats)) {
            out[id] = {
                matched: st.matched,
                won: st.won,
                lostTo: Object.entries(st.lost).map(([wid, count]) => {
                    const w = wid === 'none' ? null : byId.get(Number(wid));
                    return { rule_id: w ? w.id : null, pattern: w ? w.pattern : null, category_name: w ? w.category_name : null, parent_id: w ? w.parent_id : null, count };
                }).sort((a, b) => b.count - a.count)
            };
        }
        res.json({ total: rows.length, rules: out });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Count movements matched by a (possibly unsaved) rule
app.post('/api/rules/preview-match', (req, res) => {
    try {
        const r = normalizeRule(req.body);
        if (!r.pattern && !(r._conds && r._conds.length)) return res.json({ count: 0, sample: [] });
        if (r.category_id) {
            const c = db.prepare('SELECT direction FROM categories WHERE id = ?').get(r.category_id);
            r.category_direction = c?.direction;
        }
        // A sub-rule only applies to movements matched by its main rule
        const parent = r.parent_id ? loadRules(db, { onlyEnabled: false }).find(x => x.id === r.parent_id) : null;
        if (parent) r.inherited_direction = parent.direction || parent.category_direction;
        const rows = db.prepare('SELECT id, date, amount, direction, type, description, raw_description FROM transactions').all();
        const matched = rows.filter(t => {
            const tx = { text: t.raw_description || t.description, direction: t.direction, amount: t.amount };
            return (!parent || ruleMatches(parent, tx)) && ruleMatches(r, tx);
        });
        res.json({ count: matched.length, sample: matched.slice(0, 10) });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

/**
 * Re-apply rules to existing movements.
 * body: { scope: 'all' | 'unmatched' | 'period', dateFrom, dateTo, overwriteManual, dryRun, fields: ['category','subcategory','name','note'] }
 */
// What re-applying the rules would do to one movement (only fields the matching rules define)
const ALL_APPLY_FIELDS = ['category', 'subcategory', 'name', 'note'];
const computeApply = (t, rules, fields = ALL_APPLY_FIELDS) => {
    const text = t.raw_description || t.description;
    const r = resolveRules(rules, { text, direction: t.direction, amount: t.amount });
    if (!r) return null;
    const f = r.fields;
    const next = {
        type: fields.includes('category') && f.category ? f.category : t.type,
        subcategory: fields.includes('subcategory') && f.subcategory !== undefined ? (f.subcategory || null) : t.subcategory,
        description: fields.includes('name') && f.name ? f.name : t.description,
        note: fields.includes('note') && f.note ? f.note : t.note
    };
    const changed = next.type !== t.type || (next.subcategory || null) !== (t.subcategory || null) || next.description !== t.description || (next.note || null) !== (t.note || null);
    return { next, changed, rule_id: r.rule_id, main_id: r.main.id, sub_id: r.sub ? r.sub.id : null };
};

// Movements matched by one rule: who classifies them now and what re-applying would change
app.get('/api/rules/:id/movements', (req, res) => {
    try {
        const all = loadRules(db, { onlyEnabled: false });
        const rule = all.find(r => r.id === Number(req.params.id));
        if (!rule) return res.status(404).json({ error: 'Regola non trovata' });
        const parent = rule.parent_id ? all.find(r => r.id === rule.parent_id) : null;
        const enabled = getRules();
        const byId = new Map(all.map(r => [r.id, r]));
        const rows = db.prepare('SELECT * FROM transactions ORDER BY date DESC').all();
        const items = [];
        for (const t of rows) {
            const tx = { text: t.raw_description || t.description, direction: t.direction, amount: t.amount };
            if (parent && !ruleMatches(parent, tx)) continue;
            if (!ruleMatches(rule, tx)) continue;
            const c = computeApply(t, enabled);
            const winnerId = c ? (rule.parent_id ? (c.main_id === rule.parent_id ? c.sub_id : c.main_id) : c.main_id) : null;
            const wins = winnerId === rule.id;
            const w = winnerId ? byId.get(winnerId) : null;
            items.push({
                id: t.id, date: t.date, amount: t.amount, direction: t.direction, raw_description: t.raw_description,
                manual: !!t.manual,
                before: { type: t.type, subcategory: t.subcategory, description: t.description, note: t.note },
                after: c ? c.next : null,
                changed: c ? c.changed : false,
                wins,
                winner: wins || !w ? null : { id: w.id, pattern: w.pattern, category_name: w.category_name || (w.parent_id ? byId.get(w.parent_id)?.category_name : null), parent_id: w.parent_id }
            });
        }
        res.json({
            rule: { id: rule.id, pattern: rule.pattern, enabled: !!rule.enabled },
            total: items.length,
            wins: items.filter(i => i.wins).length,
            changes: items.filter(i => i.changed && !i.manual).length,
            manualChanges: items.filter(i => i.changed && i.manual).length,
            items: items.slice(0, 500)
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/rules/apply', (req, res) => {
    try {
        const { scope = 'all', dateFrom, dateTo, overwriteManual = false, dryRun = true, category } = req.body;
        // Optional: only these movement ids (e.g. from the per-rule detail)
        const onlyIds = Array.isArray(req.body.ids) && req.body.ids.length ? new Set(req.body.ids.map(Number)) : null;
        // Optional: only movements that are in, or would move into, one category ({ name, direction })
        const fields = Array.isArray(req.body.fields) && req.body.fields.length ? req.body.fields : ['category', 'subcategory', 'name', 'note'];
        let q = 'SELECT * FROM transactions WHERE 1=1';
        const params = [];
        if (!overwriteManual) q += ' AND COALESCE(manual, 0) = 0';
        if (scope === 'unmatched') q += ' AND rule_id IS NULL';
        if (scope === 'period') {
            if (dateFrom) { q += ' AND date >= ?'; params.push(dateFrom); }
            if (dateTo) { q += ' AND date <= ?'; params.push(dateTo); }
        }
        const rows = db.prepare(q).all(...params).filter(t => !onlyIds || onlyIds.has(t.id));
        const rules = getRules();
        const changes = [];
        for (const t of rows) {
            const text = t.raw_description || t.description;
            const c = classify(db, rules, { text, direction: t.direction, amount: t.amount });
            if (!c.rule_id) continue; // only movements matched by a rule are touched
            // Only what the main rule / sub-rule explicitly define is overwritten; the rest stays as it is
            const f = resolveRules(rules, { text, direction: t.direction, amount: t.amount }).fields;
            const next = {
                type: fields.includes('category') && f.category ? f.category : t.type,
                subcategory: fields.includes('subcategory') && f.subcategory !== undefined ? (f.subcategory || null) : t.subcategory,
                description: fields.includes('name') && f.name ? f.name : t.description,
                note: fields.includes('note') && f.note ? f.note : t.note
            };
            if (category && category.name && !(t.direction === category.direction && (t.type === category.name || next.type === category.name))) continue;
            const changed = next.type !== t.type || (next.subcategory || null) !== (t.subcategory || null) || next.description !== t.description || (next.note || null) !== (t.note || null);
            if (changed || t.rule_id !== c.rule_id) {
                changes.push({ id: t.id, date: t.date, amount: t.amount, direction: t.direction, raw_description: t.raw_description, before: { type: t.type, subcategory: t.subcategory, description: t.description, note: t.note }, after: next, rule_id: c.rule_id, changed });
            }
        }
        // Movements the user chose to leave as they are: marked as manual so rules won't propose them again
        const protectIds = Array.isArray(req.body.protectIds) ? req.body.protectIds.map(Number).filter(Boolean) : [];
        if (!dryRun) {
            const upd = db.prepare('UPDATE transactions SET type = ?, subcategory = ?, description = ?, note = ?, rule_id = ?, manual = 0 WHERE id = ?');
            const prot = db.prepare('UPDATE transactions SET manual = 1 WHERE id = ?');
            db.transaction(() => {
                for (const ch of changes) upd.run(ch.after.type, ch.after.subcategory || null, ch.after.description, ch.after.note || null, ch.rule_id, ch.id);
                for (const id of protectIds) prot.run(id);
            })();
        }
        const changedList = changes.filter(c => c.changed);
        res.json({
            examined: rows.length,
            changed: changedList.length,
            changeIds: changedList.map(c => c.id),
            changes: changedList.slice(0, 1000),
            protected: dryRun ? 0 : protectIds.length,
            applied: !dryRun
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});


// --- IMPORT HELPERS ---

const parseExcelDate = (val) => {
    if (!val) return null;
    if (typeof val === 'number') {
        return new Date(Math.round((val - 25569) * 86400 * 1000)).toISOString().split('T')[0];
    }
    const s = val.toString().trim().toLowerCase();
    if (!s || s === '-') return null;

    // Handle DD/MM/YYYY
    if (s.includes('/')) {
        const parts = s.split('/');
        if (parts.length === 3) {
            return parts.reverse().join('-');
        }
    }

    // Handle Italian format: "23 febbraio 2026"
    const months = {
        'gennaio': '01', 'febbraio': '02', 'marzo': '03', 'aprile': '04',
        'maggio': '05', 'giugno': '06', 'luglio': '07', 'agosto': '08',
        'settembre': '09', 'ottobre': '10', 'novembre': '11', 'dicembre': '12'
    };

    // Match "DD month YYYY"
    const match = s.match(/^(\d{1,2})\s+([a-z]+)\s+(\d{4})$/);
    if (match) {
        const day = match[1].padStart(2, '0');
        const month = months[match[2]];
        const year = match[3];
        if (month) return `${year}-${month}-${day}`;
    }

    // Fallback: try native Date parser (works for DD-MM-YYYY or YYYY-MM-DD)
    const d = new Date(s);
    if (!isNaN(d.getTime())) return d.toISOString().split('T')[0];

    return null;
};

/**
 * Detect if this workbook is in BPer format.
 * BPer files have headers starting at row 17 (index 16) and contain
 * "Data operazione" as a header somewhere in that area.
 */
const detectBPer = (sheet) => {
    const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1:A1');
    // Check rows 14–20 (0-indexed 13–19) for a cell containing "Data operazione"
    for (let r = 13; r <= 19 && r <= range.e.r; r++) {
        for (let c = range.s.c; c <= range.e.c; c++) {
            const cell = sheet[XLSX.utils.encode_cell({ r, c })];
            if (cell && cell.v && cell.v.toString().toLowerCase().includes('data operazione')) {
                console.log(`[BPer] Detected BPer format: "Data operazione" found at row ${r + 1}, col ${c}`);
                return true;
            }
        }
    }
    return false;
};

/**
 * Find the 0-indexed row where BPer headers are (contains "Data operazione").
 */
const findBPerHeaderRow = (sheet) => {
    const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1:A1');
    for (let r = 13; r <= 19 && r <= range.e.r; r++) {
        for (let c = range.s.c; c <= range.e.c; c++) {
            const cell = sheet[XLSX.utils.encode_cell({ r, c })];
            if (cell && cell.v && cell.v.toString().toLowerCase().includes('data operazione')) {
                return r; // return 0-indexed row
            }
        }
    }
    return 16; // fallback: assume row 17 (0-indexed 16)
};

/**
 * Parse the BPer Excel format:
 * - Skip metadata rows above header
 * - Headers at row 17 (typically): Data operazione, Data valuta, Descrizione, Uscite, Entrate, Stato
 * - Skip rows where Stato contains "da contabilizzare"
 * - Skip totals row (Descrizione starts with "Totale")
 */
const parseBPerRows = (sheet) => {
    const headerRowIndex = findBPerHeaderRow(sheet);
    console.log(`[BPer] Reading data starting at header row index ${headerRowIndex} (Excel row ${headerRowIndex + 1})`);

    const raw = XLSX.utils.sheet_to_json(sheet, { range: headerRowIndex, defval: '' });
    console.log(`[BPer] Total rows after header: ${raw.length}`);

    if (raw.length === 0) {
        console.log('[BPer] No rows found after header!');
        return [];
    }

    // Determine column keys from the FIRST row that has meaningful data
    // (sometimes XLSX adds empty columns)
    const sampleRow = raw[0];
    const keys = Object.keys(sampleRow);
    console.log('[BPer] Detected columns:', keys);

    const findKey = (needle) => keys.find(k => k.toLowerCase().includes(needle.toLowerCase()));

    const dataOpKey = findKey('operazione');
    const dataValKey = findKey('valuta');
    const descKey = findKey('descrizione');
    const avereKey = findKey('entrate') || findKey('accredit');
    const dareKey = findKey('uscite') || findKey('addebit');
    const statoKey = findKey('stato');

    console.log('[BPer] Column mapping:', { dataOpKey, dataValKey, descKey, avereKey, dareKey, statoKey });

    const rows = [];
    for (const row of raw) {
        // Skip totals/separator rows
        const descRaw = descKey ? row[descKey].toString().trim() : '';
        if (!descRaw || descRaw.toLowerCase().startsWith('totale') || descRaw.toLowerCase().startsWith('saldo')) {
            continue;
        }

        // Skip rows with "Da contabilizzare" status
        const stato = statoKey ? row[statoKey].toString().trim().toLowerCase() : '';
        if (stato.includes('da contabilizzare')) {
            console.log(`[BPer] Skipping "Da contabilizzare" row: ${descRaw.substring(0, 30)}...`);
            continue;
        }

        // Parse date: prefer Data valuta, fallback to Data operazione
        const dataValRaw = dataValKey ? row[dataValKey] : '';
        const dataOpRaw = dataOpKey ? row[dataOpKey] : '';
        const dateStr = parseExcelDate(dataValRaw) || parseExcelDate(dataOpRaw);

        if (!dateStr) {
            // Only log if it's not an empty row (common at the end of Excel)
            if (descRaw || row[avereKey] || row[dareKey]) {
                console.log(`[BPer] Could not parse date for row: ${descRaw.substring(0, 30)}... (Valuta: ${dataValRaw}, Op: ${dataOpRaw})`);
            }
            continue;
        }

        const avereVal = avereKey ? parseLocalFloat(row[avereKey]) : 0;
        const dareVal = dareKey ? parseLocalFloat(row[dareKey]) : 0;

        // Skip rows with no movement (both zero)
        if (avereVal === 0 && dareVal === 0) {
            continue;
        }

        rows.push({ dateStr, valueDate: parseExcelDate(dataValRaw), accountingDate: parseExcelDate(dataOpRaw), descRaw, avereVal, dareVal });
    }

    console.log(`[BPer] Parsed ${rows.length} valid rows`);
    return rows;
};

// 3. Import
app.post('/api/import', upload.single('file'), (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
        const { targetBalance } = req.body;
        const buffer = req.file.buffer;
        const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];

        const isBPer = detectBPer(sheet);

        const preImportCount = db.prepare('SELECT COUNT(*) as count FROM transactions').get().count;
        const insertStmt = db.prepare(`INSERT INTO transactions (date, amount, direction, type, subcategory, description, note, raw_description, recurring, value_date, accounting_date, rule_id, manual) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 0)`);
        invalidateRules();
        const checkDuplicateStmt = db.prepare(`
            SELECT id FROM transactions 
            WHERE date = ? AND amount = ? AND direction = ? AND (description = ? OR raw_description = ?)
        `);

        let importedCount = 0;
        let duplicateCount = 0;
        let minDate = '9999-99-99';
        let maxDate = '0000-00-00';
        let fileDelta = 0;

        if (isBPer) {
            // --- BPer format ---
            const bperRows = parseBPerRows(sheet);
            const processBPer = db.transaction((rows) => {
                for (const { dateStr, valueDate, accountingDate, descRaw, avereVal, dareVal } of rows) {
                    let amount = 0, direction = 'OUT';
                    if (avereVal !== 0) { amount = Math.abs(avereVal); direction = 'IN'; }
                    else if (dareVal !== 0) { amount = Math.abs(dareVal); direction = 'OUT'; }
                    else continue;

                    const cleaned = classifyTx(descRaw, direction, amount);

                    // Duplicate check
                    const existing = checkDuplicateStmt.get(dateStr, amount, direction, cleaned.name, descRaw);
                    if (existing) {
                        duplicateCount++;
                        continue;
                    }

                    if (dateStr < minDate) minDate = dateStr;
                    if (dateStr > maxDate) maxDate = dateStr;

                    fileDelta += (direction === 'IN' ? amount : -amount);
                    insertStmt.run(dateStr, amount, direction, cleaned.category, cleaned.subcategory, cleaned.name, cleaned.note, descRaw, valueDate, accountingDate, cleaned.rule_id);
                    importedCount++;
                }
            });
            processBPer(bperRows);

        } else {
            // --- Standard format ---
            const rawData = XLSX.utils.sheet_to_json(sheet);
            const processRows = db.transaction((rows) => {
                for (const row of rows) {
                    const dataContabile = row['Data contabile'] || row['Data'];
                    const dataValuta = row['Data valuta'] || row['Data Valuta'];
                    // Primary date: Data Valuta if available and valid, else Data Contabile
                    const dateStr = parseExcelDate(dataValuta) || parseExcelDate(dataContabile);
                    if (!dateStr) continue;
                    const valueDate = parseExcelDate(dataValuta) || null;
                    const accountingDate = parseExcelDate(dataContabile) || null;

                    const dareVal = parseLocalFloat(row['Dare']);
                    const avereVal = parseLocalFloat(row['Avere']);
                    let amount = 0, direction = 'OUT';

                    if (avereVal !== 0) { amount = Math.abs(avereVal); direction = 'IN'; }
                    else if (dareVal !== 0) { amount = Math.abs(dareVal); direction = 'OUT'; }
                    else continue;

                    const causale = row['Causale'] || '';
                    const excelDesc = row['Descrizione'] || '';
                    const raw_description = [causale, excelDesc].filter(Boolean).join(' - ');
                    // Rules match against the full text (causale + descrizione); the default name stays the short description
                    const cleaned = classifyTx(raw_description, direction, amount);
                    if (!cleaned.rule_id || cleaned.name === defaultName(raw_description)) cleaned.name = defaultName(excelDesc || causale);

                    // Duplicate check
                    const existing = checkDuplicateStmt.get(dateStr, amount, direction, cleaned.name, raw_description);
                    if (existing) {
                        duplicateCount++;
                        continue;
                    }

                    if (dateStr < minDate) minDate = dateStr;
                    if (dateStr > maxDate) maxDate = dateStr;

                    if (amount > 0) {
                        fileDelta += (direction === 'IN' ? amount : -amount);
                        insertStmt.run(dateStr, amount, direction, cleaned.category, cleaned.subcategory, cleaned.name, cleaned.note, raw_description, valueDate, accountingDate, cleaned.rule_id);
                        importedCount++;
                    }
                }
            });
            processRows(rawData);
        }

        // Guard: if nothing was imported, bail early with useful info
        if (importedCount === 0) {
            return res.status(400).json({
                error: 'Nessuna transazione trovata nel file. Verifica che il file sia nel formato corretto (Standard o BPer) e che contenga righe con movimento.',
                formatDetected: isBPer ? 'BPer' : 'Standard',
                imported: 0
            });
        }

        // --- NEW RECONCILIATION LOGIC ---
        const balanceAtStart = db.prepare("SELECT SUM(CASE WHEN direction = 'IN' THEN amount ELSE -amount END) as total FROM transactions WHERE date < ?").get(minDate).total || 0;
        const projectedBalance = balanceAtStart + fileDelta;
        const target = targetBalance ? parseFloat(targetBalance) : null;
        const difference = target !== null ? projectedBalance - target : 0;

        let autoCorrected = false;
        if (preImportCount === 0 && target !== null && Math.abs(difference) > 0.01) {
            const gap = target - projectedBalance;
            const fixDate = new Date(new Date(minDate).getTime() - 86400000).toISOString().split('T')[0];
            const fixDir = gap > 0 ? 'IN' : 'OUT';
            db.prepare(`INSERT INTO transactions (date, amount, direction, type, description, raw_description, recurring, manual) VALUES (?, ?, ?, ?, ?, ?, 0, 1)`)
                .run(fixDate, Math.abs(gap), fixDir, getDefaultCategory(db, fixDir), 'Saldo Iniziale', 'Auto-correzione');
            autoCorrected = true;
        }

        res.json({
            success: true,
            imported: importedCount,
            duplicates: duplicateCount,
            formatDetected: isBPer ? 'BPer' : 'Standard',
            balanceAtStart,
            fileDelta,
            projectedBalance: autoCorrected ? target : projectedBalance,
            targetBalance: target,
            difference: autoCorrected ? 0 : difference,
            lastDate: maxDate,
            autoCorrected
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 3.5 Shared expenses
registerSplitRoutes(app, db);

// Optional fake demo data on an empty database (SEED_DEMO=true)
if (process.env.SEED_DEMO === 'true') {
    const { seedDemo } = await import('./demoSeed.js');
    if (seedDemo(db)) console.log('[demo] Database vuoto: caricati dati di esempio finti');
}

// 4. Export
const csvCell = (v) => {
    if (v === null || v === undefined) return '';
    const str = v.toString();
    return /[",;\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
};

app.get('/api/export/csv', (req, res) => {
    const transactions = db.prepare('SELECT * FROM transactions ORDER BY date DESC').all();
    const cols = ['id', 'date', 'amount', 'direction', 'type', 'subcategory', 'description', 'note', 'raw_description', 'value_date', 'accounting_date'];
    const header = ['ID', 'Data', 'Importo', 'Direzione', 'Categoria', 'Sottocategoria', 'Nome', 'Nota', 'Descrizione', 'Data valuta', 'Data contabile'];
    const csv = [header.join(',')].concat(transactions.map(t => cols.map(c => csvCell(t[c])).join(','))).join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="finplan_export.csv"');
    res.send('\uFEFF' + csv);
});

app.get('/api/export/json', (req, res) => {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name);
    const backup = { app: 'finplan', schemaVersion: db.pragma('user_version', { simple: true }), exportedAt: new Date().toISOString(), tables: {} };
    for (const t of tables) backup.tables[t] = db.prepare(`SELECT * FROM "${t}"`).all();
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="finplan_backup.json"');
    res.send(JSON.stringify(backup, null, 2));
});

// Serve frontend
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, '0.0.0.0', () => console.log(`Server running on port ${PORT}`));
