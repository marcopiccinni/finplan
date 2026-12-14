// Demo data: everything here is invented (people, shops, amounts). Used by SEED_DEMO=true
// and by scripts/seed-demo.js to build examples/finance.example.db.

const pick = (arr, i) => arr[i % arr.length];

export function seedDemo(db) {
    const has = db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n;
    if (has > 0) return false;

    const catId = (name, dir) => {
        const row = db.prepare('SELECT id FROM categories WHERE name = ? AND direction = ?').get(name, dir);
        if (row) return row.id;
        return db.prepare('INSERT INTO categories (name, direction) VALUES (?, ?)').run(name, dir).lastInsertRowid;
    };
    const subId = (cat, name) => {
        const row = db.prepare('SELECT id FROM subcategories WHERE category_id = ? AND name = ?').get(cat, name);
        return row ? row.id : db.prepare('INSERT INTO subcategories (category_id, name) VALUES (?, ?)').run(cat, name).lastInsertRowid;
    };
    const rule = (pattern, cat, sub = null, name = null, note = null, match_type = 'contains', priority = 90) => {
        const dir = db.prepare('SELECT direction FROM categories WHERE id = ?').get(cat).direction;
        db.prepare('INSERT INTO rules (pattern, match_type, direction, category_id, subcategory_id, name, note, priority) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            .run(pattern, match_type, dir, cat, sub, name, note, priority);
    };

    db.transaction(() => {
        // Categories / subcategories
        const auto = catId('Automobile', 'OUT');
        const gpl = subId(auto, 'GPL');
        const benzina = subId(auto, 'Benzina');
        const manut = subId(auto, 'Manutenzione');
        const spesa = catId('Spesa Alimentare', 'OUT');
        const svago = catId('Svago & Ristoranti', 'OUT');
        const ristoranti = subId(svago, 'Ristoranti');
        const cinema = subId(svago, 'Cinema');
        const utenze = catId('Utenze (Luce/Gas/Acqua)', 'OUT');
        const luce = subId(utenze, 'Luce');
        const internet = subId(utenze, 'Internet');
        const casa = catId('Casa (Affitto/Mutuo)', 'OUT');
        const stip = catId('Stipendio', 'IN');
        const rimborso = catId('Rimborso', 'IN');
        const tasse = catId('Tasse', 'OUT');

        // Rules (fictional merchants)
        rule('GPL', auto, gpl, null, null, 'contains', 50);
        rule('STAZIONE CARBURANTI DEMO', auto, benzina, 'Benzina', null, 'contains', 60);
        rule('OFFICINA ROSSA', auto, manut, 'Officina', 'Tagliando');
        rule('SUPERMERCATO ESEMPIO', spesa, null, 'Supermercato');
        rule('MERCATINO BIO', spesa, null, 'Mercato bio');
        rule('TRATTORIA', svago, ristoranti);
        rule('CINEMA STELLA', svago, cinema, 'Cinema');
        rule('ENERGIA FINTA SPA', utenze, luce, 'Bolletta luce');
        rule('FIBRA DEMO', utenze, internet, 'Internet casa');
        rule('AFFITTO', casa, null, 'Affitto');
        rule('EMOLUMENTI ACME', stip, null, 'Stipendio ACME');
        rule('^RIMBORSO .*', rimborso, null, null, null, 'regex');

        // Six months of movements
        const ins = db.prepare(`INSERT INTO transactions (date, amount, direction, type, subcategory, description, note, raw_description, recurring, value_date, accounting_date, rule_id, manual)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, NULL, 0)`);
        const catName = (id) => db.prepare('SELECT name FROM categories WHERE id = ?').get(id).name;
        const subName = (id) => db.prepare('SELECT name FROM subcategories WHERE id = ?').get(id).name;
        const now = new Date();
        const months = [];
        for (let m = 5; m >= 0; m--) {
            const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
            months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
        }
        const add = (date, amount, dir, cat, sub, name, raw, note = null) =>
            ins.run(date, amount, dir, catName(cat), sub ? subName(sub) : null, name, note, raw, date, date);

        add(`${months[0]}-01`, 3200, 'IN', catId('Altro', 'IN'), null, 'Saldo Iniziale', 'Auto-correzione');
        months.forEach((m, i) => {
            add(`${m}-27`, 1850 + (i % 2) * 40, 'IN', stip, null, 'Stipendio ACME', `BONIFICO A VOSTRO FAVORE EMOLUMENTI ACME SRL MESE ${m}`);
            add(`${m}-03`, 650, 'OUT', casa, null, 'Affitto', `DISPOSIZIONE PERMANENTE AFFITTO APPARTAMENTO ${m}`);
            add(`${m}-12`, 38 + i * 3.5, 'OUT', utenze, luce, 'Bolletta luce', `ADDEBITO SDD ENERGIA FINTA SPA FATTURA ${1000 + i}`);
            add(`${m}-15`, 24.9, 'OUT', utenze, internet, 'Internet casa', `ADDEBITO SDD FIBRA DEMO CANONE ${m}`);
            for (let w = 0; w < 4; w++) {
                const day = String(4 + w * 7).padStart(2, '0');
                add(`${m}-${day}`, 45 + ((i + w) % 5) * 12.35, 'OUT', spesa, null, pick(['Supermercato', 'Mercato bio'], w),
                    `PAGAMENTO POS ${pick(['SUPERMERCATO ESEMPIO', 'MERCATINO BIO'], w)} CARTA ****0000`);
            }
            add(`${m}-09`, 30 + (i % 3) * 5, 'OUT', auto, gpl, 'GPL', `PAGAMENTO POS DISTRIBUTORE GPL VIA DEMO 1`);
            add(`${m}-21`, 55, 'OUT', auto, benzina, 'Benzina', `PAGAMENTO POS STAZIONE CARBURANTI DEMO`);
            add(`${m}-18`, 62 + i * 4, 'OUT', svago, ristoranti, 'Trattoria da Esempio', `PAGAMENTO POS TRATTORIA DA ESEMPIO`);
            if (i % 2 === 0) add(`${m}-24`, 18, 'OUT', svago, cinema, 'Cinema', `PAGAMENTO POS CINEMA STELLA`);
        });
        add(`${months[2]}-16`, 240, 'OUT', auto, manut, 'Officina', 'PAGAMENTO POS OFFICINA ROSSA SNC', 'Tagliando');
        add(`${months[4]}-05`, 35, 'IN', rimborso, null, 'Rimborso spese', 'RIMBORSO SPESE CENA DA GIULIA');
        add(`${months[3]}-14`, 420, 'OUT', auto, null, 'Assicurazione auto', 'ADDEBITO SDD ASSICURAZIONI ESEMPIO POLIZZA 000');

        // Recurring templates: monthly, bimonthly with average of real bills, yearly, every 2 years, specific months
        const y = months[0].slice(0, 4);
        const rec = db.prepare(`INSERT INTO recurring_expenses (name, category, subcategory, amount, min_amount, max_amount, day_of_month, description,
            frequency, month_of_year, schedule_mode, interval_months, months, start_month, is_average, average_sources, average_window)
            VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        rec.run('Affitto', catName(casa), null, 650, null, null, 3, 'monthly', null, 'interval', 1, null, null, 0, '[]', 12);
        rec.run('Internet casa', catName(utenze), 'Internet', 24.9, null, null, 15, 'monthly', null, 'interval', 1, null, null, 0, '[]', 12);
        rec.run('Bolletta luce', catName(utenze), 'Luce', 45, 35, 60, 12, 'monthly', null, 'interval', 1, null, null, 1, JSON.stringify(['Bolletta luce']), 12);
        rec.run('Assicurazione auto', catName(auto), null, 420, null, null, 14, 'yearly', parseInt(months[3].slice(5, 7)), 'interval', 12, null, months[3], 0, '[]', 12);
        rec.run('Bollo auto', catName(auto), null, 180, null, null, 30, 'yearly', 1, 'interval', 12, null, `${y}-01`, 0, '[]', 12);
        rec.run('Revisione auto', catName(auto), 'Manutenzione', 79, null, null, 20, 'yearly', 5, 'interval', 24, null, `${y}-05`, 0, '[]', 12);
        rec.run('Acconti tasse', catName(tasse), null, 300, null, null, 30, 'yearly', 6, 'months', 12, '6,11', null, 0, '[]', 12);

        // Shared expenses (fictional people)
        const me = db.prepare('SELECT id FROM people WHERE is_me = 1').get().id;
        const person = (n) => db.prepare('INSERT INTO people (name) VALUES (?)').run(n).lastInsertRowid;
        const giulia = person('Giulia');
        const luca = person('Luca');
        const sara = person('Sara');
        const paolo = person('Paolo');

        const event = (name, date, mode, people, closed = 0) => {
            const id = db.prepare('INSERT INTO split_events (name, date, settle_mode, closed) VALUES (?, ?, ?, ?)').run(name, date, mode, closed).lastInsertRowid;
            for (const p of people) db.prepare('INSERT INTO split_event_people (event_id, person_id) VALUES (?, ?)').run(id, p);
            return id;
        };
        const expense = (eventId, date, description, total, payers, shares, transactionId = null) => {
            const id = db.prepare('INSERT INTO split_expenses (event_id, date, description, total, transaction_id) VALUES (?, ?, ?, ?, ?)').run(eventId, date, description, total, transactionId).lastInsertRowid;
            for (const [pid, amount] of payers) db.prepare('INSERT INTO split_payers (expense_id, person_id, amount) VALUES (?, ?, ?)').run(id, pid, amount);
            for (const s of shares) db.prepare('INSERT INTO split_shares (expense_id, person_id, fixed_amount, percent, weight, in_pool) VALUES (?, ?, ?, ?, ?, ?)')
                .run(id, s.p, s.fixed ?? null, s.pct ?? null, s.w ?? null, s.pool === 0 ? 0 : 1);
        };

        const trip = event('Weekend al lago', `${months[4]}-10`, 'simplified', [me, giulia, luca, sara]);
        const cena = db.prepare("SELECT id, amount FROM transactions WHERE description LIKE 'Trattoria%' ORDER BY date DESC LIMIT 1").get();
        // Equal split, paid by me, linked to a bank movement
        expense(trip, `${months[4]}-10`, 'Cena in trattoria', cena.amount, [[me, cena.amount]], [me, giulia, luca, sara].map(p => ({ p })), cena.id);
        // Luca paid the drinks (40) and stays in the shares
        expense(trip, `${months[4]}-11`, 'Aperitivo + bere', 120, [[luca, 120]], [{ p: me }, { p: giulia }, { p: luca, fixed: 40 }, { p: sara }]);
        // Two payers, Sara left the shares after putting 15
        expense(trip, `${months[4]}-11`, 'Casa vacanze', 300, [[me, 200], [giulia, 100]], [{ p: me }, { p: giulia }, { p: luca }, { p: sara, fixed: 15, pool: 0 }]);
        // Partial settlement
        db.prepare('INSERT INTO split_settlements (event_id, from_person, to_person, amount, date, method) VALUES (?, ?, ?, ?, ?, ?)').run(trip, sara, me, 15, `${months[4]}-15`, 'Satispay');

        const old = event('Regalo per Paolo', `${months[1]}-20`, 'direct', [me, giulia, luca], 1);
        // Weighted: Giulia counts for two (with her partner)
        expense(old, `${months[1]}-20`, 'Regalo compleanno', 90, [[giulia, 90]], [{ p: me, w: 1 }, { p: giulia, w: 2 }, { p: luca, w: 1 }]);
        db.prepare('INSERT INTO split_settlements (event_id, from_person, to_person, amount, date, method, note) VALUES (?, ?, ?, ?, ?, ?, ?)').run(old, me, giulia, 22.5, `${months[1]}-22`, 'Contanti', null);

        // Expense without event, percentages
        expense(null, `${months[5]}-02`, 'Abbonamento streaming condiviso', 18, [[me, 18]], [{ p: me, pct: 50, pool: 0 }, { p: paolo, pct: 50, pool: 0 }]);
    })();
    return true;
}
