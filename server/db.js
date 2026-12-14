import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

// Determine database path: DATA_DIR / DB_FILE env vars, otherwise auto-detect
let dbDir = process.env.DATA_DIR;
if (!dbDir) {
  dbDir = './';
  if (fs.existsSync('./data')) {
    dbDir = './data'; // Docker or root execution
  } else if (fs.existsSync('../data')) {
    dbDir = '../data'; // Dev execution from server folder
  }
}
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

const dbPath = process.env.DB_PATH || path.join(dbDir, process.env.DB_FILE || 'finance.db');
console.log(`Using database at: ${dbPath}`);

const db = new Database(dbPath, { verbose: process.env.SQL_DEBUG === 'true' ? console.log : undefined });
db.pragma('foreign_keys = ON');

// --- MIGRATION SYSTEM ---

// Logic to handle database schema versions safely
const currentVersion = db.pragma('user_version', { simple: true });
const migrations = {
  1: (db) => {
    console.log('Applying Migration 1: Initial Schema');
    db.exec(`
      CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT NOT NULL,
        amount REAL NOT NULL,
        direction TEXT NOT NULL CHECK(direction IN ('IN', 'OUT')),
        type TEXT NOT NULL,
        description TEXT,
        recurring INTEGER DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS savings_goals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        target_amount REAL NOT NULL,
        current_amount REAL DEFAULT 0,
        deadline TEXT
      );
    `);
  },
  2: (db) => {
    console.log('Applying Migration 2: Add raw_description');
    try {
      db.exec("ALTER TABLE transactions ADD COLUMN raw_description TEXT");
    } catch (e) {
      // Ignore duplicate column error if it partially ran or manual intervention
      if (!e.message.includes('duplicate column')) throw e;
    }
  },
  3: (db) => {
    console.log('Applying Migration 3: Add estimated_expenses table');
    db.exec(`
      CREATE TABLE IF NOT EXISTS estimated_expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT NOT NULL,
        amount REAL NOT NULL,
        direction TEXT NOT NULL CHECK(direction IN ('IN', 'OUT')),
        category TEXT NOT NULL,
        description TEXT
      );
    `);
  },
  4: (db) => {
    console.log('Applying Migration 4: Add settings table');
    db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
      );
      INSERT OR IGNORE INTO settings (key, value) VALUES ('savings_goal', '500');
    `);
  },
  5: (db) => {
    console.log('Applying Migration 5: Add monthly_contribution to savings_goals');
    db.exec(`
      ALTER TABLE savings_goals ADD COLUMN monthly_contribution REAL DEFAULT 0;
    `);
  },
  6: (db) => {
    console.log('Applying Migration 6: Create recurring_expenses table');
    db.exec(`
      CREATE TABLE IF NOT EXISTS recurring_expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        amount REAL NOT NULL,
        min_amount REAL,
        max_amount REAL,
        day_of_month INTEGER,
        description TEXT
      );
    `);
  },
  7: (db) => {
    console.log('Applying Migration 7: Add categories and keywords tables');
    db.exec(`
      CREATE TABLE IF NOT EXISTS categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        direction TEXT NOT NULL CHECK(direction IN ('IN', 'OUT'))
      );

      CREATE TABLE IF NOT EXISTS category_keywords (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category_id INTEGER NOT NULL,
        keyword TEXT NOT NULL,
        FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
      );

      -- Seed initial categories
      INSERT INTO categories (name, direction) VALUES 
        ('Stipendio', 'IN'),
        ('Altro', 'IN'),
        ('Tasse', 'OUT'),
        ('Shopping', 'OUT'),
        ('Animali', 'OUT'),
        ('Spesa Alimentare', 'OUT'),
        ('Utenze (Luce/Gas/Acqua)', 'OUT'),
        ('Casa (Affitto/Mutuo)', 'OUT'),
        ('Altro', 'OUT');

      -- Seed initial keywords
      INSERT INTO category_keywords (category_id, keyword) 
      SELECT id, 'STIPENDIO' FROM categories WHERE name = 'Stipendio' AND direction = 'IN';
      
      INSERT INTO category_keywords (category_id, keyword) 
      SELECT id, 'COMMISSIONE' FROM categories WHERE name = 'Tasse';
      INSERT INTO category_keywords (category_id, keyword) 
      SELECT id, 'CANONE' FROM categories WHERE name = 'Tasse';
      INSERT INTO category_keywords (category_id, keyword) 
      SELECT id, 'SPESE' FROM categories WHERE name = 'Tasse';
      INSERT INTO category_keywords (category_id, keyword) 
      SELECT id, 'COMPETENZE' FROM categories WHERE name = 'Tasse';

      INSERT INTO category_keywords (category_id, keyword) 
      SELECT id, 'AMAZON' FROM categories WHERE name = 'Shopping';

      INSERT INTO category_keywords (category_id, keyword) 
      SELECT id, 'VETERINARIO' FROM categories WHERE name = 'Animali';
      INSERT INTO category_keywords (category_id, keyword) 
      SELECT id, 'ARCAPLANET' FROM categories WHERE name = 'Animali';
      INSERT INTO category_keywords (category_id, keyword) 
      SELECT id, 'ISOLA DEI TESORI' FROM categories WHERE name = 'Animali';
      INSERT INTO category_keywords (category_id, keyword) 
      SELECT id, 'ANIMAL' FROM categories WHERE name = 'Animali';

      INSERT INTO category_keywords (category_id, keyword) 
      SELECT id, 'COOP' FROM categories WHERE name = 'Spesa Alimentare';
      INSERT INTO category_keywords (category_id, keyword) 
      SELECT id, 'CONAD' FROM categories WHERE name = 'Spesa Alimentare';
      INSERT INTO category_keywords (category_id, keyword) 
      SELECT id, 'ESSELUNGA' FROM categories WHERE name = 'Spesa Alimentare';

      INSERT INTO category_keywords (category_id, keyword) 
      SELECT id, 'LUCE' FROM categories WHERE name = 'Utenze (Luce/Gas/Acqua)';
      INSERT INTO category_keywords (category_id, keyword) 
      SELECT id, 'GAS' FROM categories WHERE name = 'Utenze (Luce/Gas/Acqua)';

      INSERT INTO category_keywords (category_id, keyword) 
      SELECT id, 'CONDOMINIO' FROM categories WHERE name = 'Casa (Affitto/Mutuo)';
    `);
  },
  8: (db) => {
    console.log('Applying Migration 8: Add more categories');
    db.exec(`
      INSERT OR IGNORE INTO categories (name, direction) VALUES 
        ('Regalo', 'IN'),
        ('Investimenti', 'IN'),
        ('Dividendi', 'IN'),
        ('Vendite', 'IN'),
        ('Rimborso', 'IN'),
        ('Bonus', 'IN'),
        ('Spot', 'IN'),
        ('Salute & Benessere', 'OUT'),
        ('Svago & Ristoranti', 'OUT'),
        ('Istruzione', 'OUT'),
        ('Vacanze', 'OUT'),
        ('Regali', 'OUT'),
        -- 'Tasse' is already there from migration 7
        ('Emergenze', 'OUT'),
        ('Spot', 'OUT');
    `);
  },
  9: (db) => {
    console.log('Applying Migration 9: Add value_date and accounting_date columns');
    try {
      db.exec("ALTER TABLE transactions ADD COLUMN value_date TEXT");
    } catch (e) {
      if (!e.message.includes('duplicate column')) throw e;
    }
    try {
      db.exec("ALTER TABLE transactions ADD COLUMN accounting_date TEXT");
    } catch (e) {
      if (!e.message.includes('duplicate column')) throw e;
    }
  },
  10: (db) => {
    console.log('Applying Migration 10: Rules, subcategories, notes, configurable defaults');
    const addCol = (table, def) => {
      try { db.exec(`ALTER TABLE ${table} ADD COLUMN ${def}`); }
      catch (e) { if (!e.message.includes('duplicate column')) throw e; }
    };
    db.exec(`
      CREATE TABLE IF NOT EXISTS subcategories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        UNIQUE(category_id, name),
        FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS rules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        pattern TEXT NOT NULL,
        match_type TEXT NOT NULL DEFAULT 'contains' CHECK(match_type IN ('contains','starts','exact','regex')),
        direction TEXT CHECK(direction IN ('IN','OUT')),
        amount_min REAL,
        amount_max REAL,
        category_id INTEGER,
        subcategory_id INTEGER,
        name TEXT,
        note TEXT,
        priority INTEGER NOT NULL DEFAULT 100,
        enabled INTEGER NOT NULL DEFAULT 1,
        FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE,
        FOREIGN KEY (subcategory_id) REFERENCES subcategories(id) ON DELETE SET NULL
      );
    `);
    addCol('transactions', 'subcategory TEXT');
    addCol('transactions', 'note TEXT');
    addCol('transactions', 'rule_id INTEGER');
    addCol('transactions', 'manual INTEGER DEFAULT 0');
    addCol('recurring_expenses', 'subcategory TEXT');
    addCol('recurring_expenses', 'note TEXT');
    addCol('estimated_expenses', 'subcategory TEXT');
    addCol('estimated_expenses', 'note TEXT');
    addCol('categories', 'is_default INTEGER DEFAULT 0');
    addCol('categories', 'role TEXT');

    // Existing keywords become "contains" rules
    const hasKeywords = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='category_keywords'").get();
    if (hasKeywords) {
      db.exec(`
        INSERT INTO rules (pattern, match_type, direction, category_id, priority)
        SELECT k.keyword, 'contains', c.direction, c.id, 100
        FROM category_keywords k JOIN categories c ON c.id = k.category_id;
        DROP TABLE category_keywords;
      `);
    }

    // Former hardcoded values become data
    for (const dir of ['IN', 'OUT']) {
      const altro = db.prepare("SELECT id FROM categories WHERE name = 'Altro' AND direction = ? ORDER BY id LIMIT 1").get(dir)
        || db.prepare('SELECT id FROM categories WHERE direction = ? ORDER BY id LIMIT 1').get(dir);
      if (altro) db.prepare('UPDATE categories SET is_default = 1 WHERE id = ?').run(altro.id);
    }
    db.exec(`
      UPDATE categories SET role = 'salary' WHERE name = 'Stipendio' AND direction = 'IN';
      INSERT OR IGNORE INTO settings (key, value) VALUES ('large_expense_threshold', '2000');
    `);
  },
  11: (db) => {
    console.log('Applying Migration 11: Shared expenses (people, events, expenses, settlements)');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        is_me INTEGER NOT NULL DEFAULT 0,
        archived INTEGER NOT NULL DEFAULT 0,
        note TEXT
      );
      CREATE TABLE IF NOT EXISTS split_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        date TEXT,
        description TEXT,
        settle_mode TEXT NOT NULL DEFAULT 'simplified' CHECK(settle_mode IN ('simplified','direct')),
        closed INTEGER NOT NULL DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS split_event_people (
        event_id INTEGER NOT NULL,
        person_id INTEGER NOT NULL,
        PRIMARY KEY (event_id, person_id),
        FOREIGN KEY (event_id) REFERENCES split_events(id) ON DELETE CASCADE,
        FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE RESTRICT
      );
      CREATE TABLE IF NOT EXISTS split_expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id INTEGER,
        date TEXT NOT NULL,
        description TEXT NOT NULL,
        total REAL NOT NULL,
        note TEXT,
        transaction_id INTEGER,
        created_at TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (event_id) REFERENCES split_events(id) ON DELETE CASCADE,
        FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE SET NULL
      );
      CREATE TABLE IF NOT EXISTS split_payers (
        expense_id INTEGER NOT NULL,
        person_id INTEGER NOT NULL,
        amount REAL NOT NULL,
        PRIMARY KEY (expense_id, person_id),
        FOREIGN KEY (expense_id) REFERENCES split_expenses(id) ON DELETE CASCADE,
        FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE RESTRICT
      );
      CREATE TABLE IF NOT EXISTS split_shares (
        expense_id INTEGER NOT NULL,
        person_id INTEGER NOT NULL,
        fixed_amount REAL,
        percent REAL,
        weight REAL,
        in_pool INTEGER NOT NULL DEFAULT 1,
        PRIMARY KEY (expense_id, person_id),
        FOREIGN KEY (expense_id) REFERENCES split_expenses(id) ON DELETE CASCADE,
        FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE RESTRICT
      );
      CREATE TABLE IF NOT EXISTS split_settlements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id INTEGER,
        from_person INTEGER NOT NULL,
        to_person INTEGER NOT NULL,
        amount REAL NOT NULL,
        date TEXT NOT NULL,
        method TEXT,
        note TEXT,
        transaction_id INTEGER,
        FOREIGN KEY (event_id) REFERENCES split_events(id) ON DELETE CASCADE,
        FOREIGN KEY (from_person) REFERENCES people(id) ON DELETE RESTRICT,
        FOREIGN KEY (to_person) REFERENCES people(id) ON DELETE RESTRICT,
        FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS idx_split_expenses_event ON split_expenses(event_id);
      CREATE INDEX IF NOT EXISTS idx_split_expenses_tx ON split_expenses(transaction_id);
      CREATE INDEX IF NOT EXISTS idx_split_settlements_event ON split_settlements(event_id);
      INSERT INTO people (name, is_me) SELECT 'Io', 1 WHERE NOT EXISTS (SELECT 1 FROM people WHERE is_me = 1);
      INSERT OR IGNORE INTO settings (key, value) VALUES ('split_payment_methods', 'Contanti,Bonifico,PayPal,Satispay,Altro');
    `);
  },
  12: (db) => {
    console.log('Applying Migration 12: Recurring expenses frequency (monthly / yearly)');
    const addCol = (table, def) => {
      try { db.exec(`ALTER TABLE ${table} ADD COLUMN ${def}`); }
      catch (e) { if (!e.message.includes('duplicate column')) throw e; }
    };
    addCol('recurring_expenses', "frequency TEXT NOT NULL DEFAULT 'monthly' CHECK(frequency IN ('monthly','yearly'))");
    addCol('recurring_expenses', 'month_of_year INTEGER');
  },
  13: (db) => {
    console.log('Applying Migration 13: Sub-rules (rules.parent_id)');
    try { db.exec('ALTER TABLE rules ADD COLUMN parent_id INTEGER REFERENCES rules(id) ON DELETE CASCADE'); }
    catch (e) { if (!e.message.includes('duplicate column')) throw e; }
    db.exec('CREATE INDEX IF NOT EXISTS idx_rules_parent ON rules(parent_id)');
  },
  14: (db) => {
    console.log('Applying Migration 14: Multiple conditions per rule (rules.conditions)');
    // JSON array [{ op: 'and'|'or', match_type, values: [...] }]; NULL = single legacy pattern/match_type
    try { db.exec('ALTER TABLE rules ADD COLUMN conditions TEXT'); }
    catch (e) { if (!e.message.includes('duplicate column')) throw e; }
  },
  15: (db) => {
    console.log('Applying Migration 15: Flexible recurrence and average amounts for recurring expenses');
    const addCol = (table, def) => {
      try { db.exec(`ALTER TABLE ${table} ADD COLUMN ${def}`); }
      catch (e) { if (!e.message.includes('duplicate column')) throw e; }
    };
    // schedule_mode: 'interval' = every interval_months months from start_month; 'months' = in the listed months (e.g. "1,6,11")
    addCol('recurring_expenses', "schedule_mode TEXT NOT NULL DEFAULT 'interval'");
    addCol('recurring_expenses', 'interval_months INTEGER NOT NULL DEFAULT 1');
    addCol('recurring_expenses', 'months TEXT');
    addCol('recurring_expenses', 'start_month TEXT');   // YYYY-MM: first due month (anchor) / from
    addCol('recurring_expenses', 'end_month TEXT');     // YYYY-MM: last month (optional)
    // Amount as the average of real movements (their names), over the last average_window months (0 = all)
    addCol('recurring_expenses', 'is_average INTEGER NOT NULL DEFAULT 0');
    addCol('recurring_expenses', 'average_sources TEXT'); // JSON array of movement names
    addCol('recurring_expenses', 'average_window INTEGER NOT NULL DEFAULT 12');
    // Old yearly templates: every 12 months, anchored on their billing month
    const y = new Date().getFullYear();
    db.prepare("SELECT id, month_of_year FROM recurring_expenses WHERE frequency = 'yearly'").all().forEach(r => {
      const m = Math.min(12, Math.max(1, parseInt(r.month_of_year) || 1));
      db.prepare('UPDATE recurring_expenses SET interval_months = 12, start_month = ? WHERE id = ?').run(`${y}-${String(m).padStart(2, '0')}`, r.id);
    });
  }
};
const TARGET_VERSION = 15; // Increment this number when making schema changes

console.log(`Database version: ${currentVersion}. Target version: ${TARGET_VERSION}`);

if (currentVersion < TARGET_VERSION) {
  // Run migrations in a transaction to ensure integrity
  const runMigrations = db.transaction(() => {
    for (let v = currentVersion + 1; v <= TARGET_VERSION; v++) {
      if (migrations[v]) {
        try {
          migrations[v](db);
          db.pragma(`user_version = ${v}`);
          console.log(`Successfully migrated database to version ${v}`);
        } catch (err) {
          console.error(`Error applying migration ${v}:`, err);
          throw err; // Rollback transaction
        }
      }
    }
  });

  runMigrations();
}

export default db;
