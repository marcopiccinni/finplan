import express from 'express';
import cors from 'cors';
import bodyParser from 'body-parser';
import db from './db.js';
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

// Category mapping logic using DB keywords
let categoryCache = null;
const refreshCategoryCache = () => {
    try {
        const categories = db.prepare('SELECT * FROM categories').all();
        const keywords = db.prepare('SELECT * FROM category_keywords').all();
        categoryCache = categories.map(cat => ({
            ...cat,
            keywords: keywords.filter(k => k.category_id === cat.id).map(k => k.keyword.toUpperCase())
        }));
        console.log(`[Cache] Category keywords cache refreshed. Total categories: ${categoryCache.length}`);
    } catch (e) {
        console.error('[Cache] Error refreshing category cache:', e.message);
        categoryCache = [];
    }
};

const cleanDescription = (desc, direction) => {
    if (!desc) return { t: 'Altro', d: '' };
    const d = desc.toString().toUpperCase();

    if (!categoryCache) refreshCategoryCache();

    for (const cat of categoryCache) {
        if (cat.direction === direction) {
            for (const keyword of cat.keywords) {
                if (d.includes(keyword)) {
                    return { t: cat.name, d: desc.toString().trim().substring(0, 50) };
                }
            }
        }
    }

    return { t: 'Altro', d: desc.toString().trim().substring(0, 50) };
};

// --- ROUTES ---

// 1. Transactions
app.get('/api/transactions', (req, res) => {
    const { month, sortBy, sortOrder, dateFrom, dateTo, type, name, description, amountMin, amountMax, direction, exact } = req.query;
    let query = 'SELECT * FROM transactions WHERE 1=1';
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
    const allowedSortFields = ['date', 'amount', 'type', 'description', 'direction', 'raw_description', 'value_date', 'accounting_date'];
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
    const { date, amount, direction, type, description, raw_description, recurring } = req.body;
    const stmt = db.prepare(`
    INSERT INTO transactions (date, amount, direction, type, description, raw_description, recurring)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
    const info = stmt.run(date, amount, direction, type, description, raw_description || description, recurring ? 1 : 0);
    res.json({ id: info.lastInsertRowid });
});

app.delete('/api/transactions/:id', (req, res) => {
    const stmt = db.prepare('DELETE FROM transactions WHERE id = ?');
    stmt.run(req.params.id);
    res.json({ success: true });
});

app.put('/api/transactions/:id', (req, res) => {
    const { type, description, amount, date } = req.body;
    const updates = [];
    const params = [];
    if (type) { updates.push('type = ?'); params.push(type); }
    if (description) { updates.push('description = ?'); params.push(description); }
    if (amount) { updates.push('amount = ?'); params.push(amount); }
    if (date) { updates.push('date = ?'); params.push(date); }
    params.push(req.params.id);
    const stmt = db.prepare(`UPDATE transactions SET ${updates.join(', ')} WHERE id = ?`);
    stmt.run(...params);
    res.json({ success: true });
});

app.put('/api/transactions/batch/update', (req, res) => {
    const { ids, updates } = req.body;
    if (!ids || !ids.length || !updates) return res.status(400).json({ error: 'Invalid batch update request' });
    const keys = Object.keys(updates);
    if (!keys.length) return res.json({ success: true });
    const setClause = keys.map(k => `${k} = ?`).join(', ');
    const values = keys.map(k => updates[k]);
    const placeholders = ids.map(() => '?').join(',');
    const stmt = db.prepare(`UPDATE transactions SET ${setClause} WHERE id IN (${placeholders})`);
    stmt.run(...values, ...ids);
    res.json({ success: true });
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
        const { date, amount, direction, category, description } = req.body;
        const stmt = db.prepare(`
            INSERT INTO estimated_expenses (date, amount, direction, category, description)
            VALUES (?, ?, ?, ?, ?)
        `);
        const info = stmt.run(date, amount, direction, category, description);
        res.json({ id: info.lastInsertRowid });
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

// 1.7 Recurring Expenses
app.get('/api/recurring', (req, res) => {
    res.json(db.prepare('SELECT * FROM recurring_expenses').all());
});

app.post('/api/recurring', (req, res) => {
    const { name, category, amount, min_amount, max_amount, day_of_month, description } = req.body;
    console.log('Creating recurring expense:', req.body);
    const stmt = db.prepare(`
        INSERT INTO recurring_expenses (name, category, amount, min_amount, max_amount, day_of_month, description)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const info = stmt.run(
        name,
        category,
        parseFloat(amount),
        min_amount ? parseFloat(min_amount) : null,
        max_amount ? parseFloat(max_amount) : null,
        parseInt(day_of_month) || 1,
        description || ''
    );
    res.json({ id: info.lastInsertRowid });
});

app.put('/api/recurring/:id', (req, res) => {
    const { name, category, amount, min_amount, max_amount, day_of_month, description } = req.body;
    const fields = [];
    const params = [];
    if (name !== undefined) { fields.push('name = ?'); params.push(name); }
    if (category !== undefined) { fields.push('category = ?'); params.push(category); }
    if (amount !== undefined) { fields.push('amount = ?'); params.push(parseFloat(amount)); }
    if (min_amount !== undefined) { fields.push('min_amount = ?'); params.push(min_amount ? parseFloat(min_amount) : null); }
    if (max_amount !== undefined) { fields.push('max_amount = ?'); params.push(max_amount ? parseFloat(max_amount) : null); }
    if (day_of_month !== undefined) { fields.push('day_of_month = ?'); params.push(parseInt(day_of_month)); }
    if (description !== undefined) { fields.push('description = ?'); params.push(description); }

    if (fields.length > 0) {
        params.push(req.params.id);
        db.prepare(`UPDATE recurring_expenses SET ${fields.join(', ')} WHERE id = ?`).run(...params);
    }
    res.json({ success: true });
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
        const allRecurring = db.prepare("SELECT * FROM recurring_expenses").all();
        const recordedRecurringCount = db.prepare(`
        SELECT COUNT(DISTINCT description) as count 
        FROM transactions 
        WHERE direction = 'OUT' AND strftime('%Y-%m', date) = ? 
        AND description IN (${allRecurring.map(() => '?').join(',') || "''"})
    `).get(filterMonth, ...allRecurring.map(r => r.name)).count || 0;

        const recurringStats = {
            totalTemplates: allRecurring.length,
            recordedThisMonth: recordedRecurringCount,
            totalExpectedAmount: allRecurring.reduce((acc, r) => acc + r.amount, 0)
        };
        const stipendioTotal = db.prepare("SELECT SUM(amount) as total FROM transactions WHERE direction = 'IN' AND type = 'Stipendio'").get().total || 0;
        const normalExpensesTotal = db.prepare("SELECT SUM(amount) as total FROM transactions WHERE direction = 'OUT' AND amount < 2000").get().total || 0;

        // Calculate months based on first SALARY date, not first transaction
        const firstSalaryDate = db.prepare("SELECT MIN(date) as d FROM transactions WHERE direction = 'IN' AND type = 'Stipendio'").get()?.d;
        const firstExpenseDate = db.prepare("SELECT MIN(date) as d FROM transactions WHERE direction = 'OUT'").get()?.d;

        const incomeMonths = firstSalaryDate
            ? Math.max(1, (new Date().getFullYear() - new Date(firstSalaryDate).getFullYear()) * 12 + (new Date().getMonth() - new Date(firstSalaryDate).getMonth()) + 1)
            : 1;
        const expenseMonths = firstExpenseDate
            ? Math.max(1, (new Date().getFullYear() - new Date(firstExpenseDate).getFullYear()) * 12 + (new Date().getMonth() - new Date(firstExpenseDate).getMonth()) + 1)
            : 1;

        const avgIncome = stipendioTotal / incomeMonths;
        const avgNormalExpense = normalExpensesTotal / expenseMonths;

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
                missingRecurringAmount = allRecurring.reduce((acc, r) => acc + r.amount, 0);
            } else {
                // For current month, subtract recurring that were NOT yet recorded
                const recordedNames = db.prepare(`
                SELECT description FROM transactions 
                WHERE direction = 'OUT' AND strftime('%Y-%m', date) = ?
            `).all(filterMonth).map(t => t.description);
                missingRecurringAmount = allRecurring
                    .filter(r => !recordedNames.includes(r.name))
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

            runningProjectedBalance += (avgIncome - avgNormalExpense) + manualEstimateDelta - monthlySavingsAllocation;
            futureMonths.push({
                month: monthStr + " (Stima)",
                income: avgIncome,
                expenses: avgNormalExpense,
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
            COALESCE(description, '') as name,
            SUM(amount) as total
        FROM transactions
        WHERE direction = ?
        GROUP BY 1, 2, 3, 4
        ORDER BY 1 DESC, 3 ASC, 4 ASC
    `;

    try {
        const rows = db.prepare(query).all(directionVal);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});




// --- CATEGORIES & KEYWORDS API ---

app.get('/api/categories', (req, res) => {
    try {
        const categories = db.prepare('SELECT * FROM categories ORDER BY direction DESC, name ASC').all();
        const keywords = db.prepare('SELECT * FROM category_keywords').all();
        const result = categories.map(cat => ({
            ...cat,
            keywords: keywords.filter(k => k.category_id === cat.id)
        }));
        res.json(result);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/categories', (req, res) => {
    const { name, direction } = req.body;
    try {
        // Check if category already exists
        const existing = db.prepare('SELECT id FROM categories WHERE name = ? AND direction = ?').get(name, direction);
        if (existing) {
            return res.status(400).json({ error: `La categoria "${name}" esiste già per le ${direction === 'IN' ? 'Entrate' : 'Uscite'}` });
        }

        const info = db.prepare('INSERT INTO categories (name, direction) VALUES (?, ?)').run(name, direction);
        refreshCategoryCache();
        res.json({ id: info.lastInsertRowid });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.put('/api/categories/:id', (req, res) => {
    const { name } = req.body;
    try {
        // Find existing category to get old name and direction
        const cat = db.prepare('SELECT name, direction FROM categories WHERE id = ?').get(req.params.id);
        if (!cat) return res.status(404).json({ error: 'Category not found' });

        const oldName = cat.name;
        const direction = cat.direction;

        // Check if a category with the new name already exists for this direction
        const existing = db.prepare('SELECT id FROM categories WHERE name = ? AND direction = ? AND id != ?').get(name, direction, req.params.id);
        if (existing) {
            return res.status(400).json({ error: `La categoria "${name}" esiste già per le ${direction === 'IN' ? 'Entrate' : 'Uscite'}` });
        }

        // Perform updates in a transaction for consistency
        const updateTx = db.transaction(() => {
            // 1. Update the category name itself
            db.prepare('UPDATE categories SET name = ? WHERE id = ?').run(name, req.params.id);

            // 2. Cascade update all transactions using this category name
            db.prepare('UPDATE transactions SET type = ? WHERE type = ? AND direction = ?').run(name, oldName, direction);

            // 3. Cascade update recurring expenses
            db.prepare('UPDATE recurring_expenses SET category = ? WHERE category = ?').run(name, oldName);

            // 4. Cascade update estimated expenses
            db.prepare('UPDATE estimated_expenses SET category = ? WHERE category = ? AND direction = ?').run(name, oldName, direction);
        });

        updateTx();
        refreshCategoryCache();
        res.json({ success: true });
    } catch (err) {
        console.error('Error updating category:', err);
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/categories/:id', (req, res) => {
    try {
        const cat = db.prepare('SELECT name, direction FROM categories WHERE id = ?').get(req.params.id);
        if (!cat) return res.json({ success: true });

        if (cat.name === 'Altro') {
            return res.status(400).json({ error: 'Impossibile eliminare la categoria predefinita "Altro"' });
        }

        const deleteTx = db.transaction(() => {
            db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);
            // Reassign orphans to 'Altro'
            db.prepare('UPDATE transactions SET type = "Altro" WHERE type = ? AND direction = ?').run(cat.name, cat.direction);
            db.prepare('UPDATE recurring_expenses SET category = "Altro" WHERE category = ?').run(cat.name);
            db.prepare('UPDATE estimated_expenses SET category = "Altro" WHERE category = ? AND direction = ?').run(cat.name, cat.direction);
        });

        deleteTx();
        refreshCategoryCache();
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/categories/:id/keywords', (req, res) => {
    const { keyword } = req.body;
    try {
        const info = db.prepare('INSERT INTO category_keywords (category_id, keyword) VALUES (?, ?)').run(req.params.id, keyword.toUpperCase());
        refreshCategoryCache();
        res.json({ id: info.lastInsertRowid });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/category-keywords/:id', (req, res) => {
    try {
        db.prepare('DELETE FROM category_keywords WHERE id = ?').run(req.params.id);
        refreshCategoryCache();
        res.json({ success: true });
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
        const insertStmt = db.prepare(`INSERT INTO transactions (date, amount, direction, type, description, raw_description, recurring, value_date, accounting_date) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`);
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

                    const cleaned = cleanDescription(descRaw, direction);

                    // Duplicate check
                    const existing = checkDuplicateStmt.get(dateStr, amount, direction, cleaned.d, descRaw);
                    if (existing) {
                        duplicateCount++;
                        continue;
                    }

                    if (dateStr < minDate) minDate = dateStr;
                    if (dateStr > maxDate) maxDate = dateStr;

                    fileDelta += (direction === 'IN' ? amount : -amount);
                    insertStmt.run(dateStr, amount, direction, cleaned.t, cleaned.d, descRaw, valueDate, accountingDate);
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
                    const cleaned = cleanDescription(excelDesc || causale, direction);

                    // Duplicate check
                    const existing = checkDuplicateStmt.get(dateStr, amount, direction, cleaned.d, raw_description);
                    if (existing) {
                        duplicateCount++;
                        continue;
                    }

                    if (dateStr < minDate) minDate = dateStr;
                    if (dateStr > maxDate) maxDate = dateStr;

                    if (amount > 0) {
                        fileDelta += (direction === 'IN' ? amount : -amount);
                        insertStmt.run(dateStr, amount, direction, cleaned.t, cleaned.d, raw_description, valueDate, accountingDate);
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
            db.prepare(`INSERT INTO transactions (date, amount, direction, type, description, raw_description, recurring) VALUES (?, ?, ?, ?, ?, ?, 0)`)
                .run(fixDate, Math.abs(gap), gap > 0 ? 'IN' : 'OUT', 'Altro', 'Saldo Iniziale', 'Auto-correzione');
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
