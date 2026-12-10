// Classification rules: from a bank description assign category, subcategory, name and note.
// Everything comes from the database (rules + categories); nothing is hardcoded here.
//
// Two levels:
//  - main rules (parent_id NULL) are checked in order; the first enabled one that matches wins
//  - its sub-rules (parent_id = main rule) are then checked in order; the first enabled one that
//    matches overrides only the fields it defines (category, subcategory, name, note)

export const loadRules = (db, { onlyEnabled = true } = {}) => {
    const rows = db.prepare(`
        SELECT r.*, c.name AS category_name, c.direction AS category_direction, s.name AS subcategory_name,
               p.pattern AS parent_pattern
        FROM rules r
        LEFT JOIN categories c ON c.id = r.category_id
        LEFT JOIN subcategories s ON s.id = r.subcategory_id
        LEFT JOIN rules p ON p.id = r.parent_id
        ${onlyEnabled ? 'WHERE r.enabled = 1 AND (r.parent_id IS NULL OR p.enabled = 1)' : ''}
        ORDER BY r.priority ASC, r.id ASC
    `).all();
    // Sub-rules inherit the direction of their main rule
    const byId = new Map(rows.map(r => [r.id, r]));
    for (const r of rows) {
        if (r.parent_id) {
            const p = byId.get(r.parent_id);
            r.inherited_direction = p ? (p.direction || p.category_direction) : null;
        }
    }
    return rows;
};

const regexCache = new Map();
const getRegex = (pattern) => {
    if (!regexCache.has(pattern)) {
        try { regexCache.set(pattern, new RegExp(pattern, 'i')); }
        catch { regexCache.set(pattern, null); }
    }
    return regexCache.get(pattern);
};

export const isValidRegex = (pattern) => getRegex(pattern) !== null;

export const ruleDirection = (rule) => (rule.parent_id && rule.inherited_direction) || rule.direction || rule.category_direction || null;

export const ruleMatches = (rule, { text, direction, amount }) => {
    const ruleDir = ruleDirection(rule);
    if (ruleDir && direction && ruleDir !== direction) return false;
    if (rule.amount_min !== null && rule.amount_min !== undefined && rule.amount_min !== '' && amount < rule.amount_min) return false;
    if (rule.amount_max !== null && rule.amount_max !== undefined && rule.amount_max !== '' && amount > rule.amount_max) return false;

    const hay = (text || '').toString().trim().toUpperCase();
    const needle = (rule.pattern || '').toString().trim().toUpperCase();
    if (!needle) return false;

    switch (rule.match_type) {
        case 'exact': return hay === needle;
        case 'starts': return hay.startsWith(needle);
        case 'regex': {
            const re = getRegex(rule.pattern);
            return re ? re.test(text || '') : false;
        }
        case 'contains':
        default: return hay.includes(needle);
    }
};

/**
 * Find the main rule and (optionally) the sub-rule for a movement.
 * Returns null or { main, sub, rule_id, fields } where fields are only what the rules explicitly set:
 * { category, subcategory, name, note } (undefined = not set by any rule).
 */
export const resolveRules = (rules, tx) => {
    const main = rules.find(r => !r.parent_id && ruleMatches(r, tx));
    if (!main) return null;
    const sub = rules.find(r => r.parent_id === main.id && ruleMatches(r, tx)) || null;
    const fields = {};
    const take = (r) => {
        if (!r) return;
        if (r.category_name) {
            // A different category resets the subcategory inherited from the main rule
            if (fields.category && fields.category !== r.category_name) fields.subcategory = null;
            fields.category = r.category_name;
            if (r.subcategory_name !== undefined && r.subcategory_name !== null) fields.subcategory = r.subcategory_name;
            else if (r === main) fields.subcategory = null;
        } else if (r.subcategory_name) {
            fields.subcategory = r.subcategory_name;
        }
        if (r.name && r.name.trim()) fields.name = r.name.trim();
        if (r.note && r.note.trim()) fields.note = r.note.trim();
    };
    take(main);
    take(sub);
    return { main, sub, rule_id: sub ? sub.id : main.id, fields };
};

export const defaultName = (text) => (text || '').toString().trim().replace(/\s+/g, ' ').substring(0, 50);

export const getDefaultCategory = (db, direction) => {
    const row = db.prepare('SELECT name FROM categories WHERE direction = ? AND is_default = 1 ORDER BY id LIMIT 1').get(direction)
        || db.prepare('SELECT name FROM categories WHERE direction = ? ORDER BY id LIMIT 1').get(direction);
    return row ? row.name : null;
};

/**
 * Classify a movement. Returns { category, subcategory, name, note, rule_id, main_rule_id }.
 * Fields not set by any rule keep the defaults (default category of the direction, name from description).
 */
export const classify = (db, rules, { text, direction, amount }) => {
    const base = {
        category: getDefaultCategory(db, direction),
        subcategory: null,
        name: defaultName(text),
        note: null,
        rule_id: null,
        main_rule_id: null
    };
    const res = resolveRules(rules, { text, direction, amount });
    if (!res) return base;
    const f = res.fields;
    return {
        category: f.category || base.category,
        subcategory: f.subcategory || null,
        name: f.name || base.name,
        note: f.note || null,
        rule_id: res.rule_id,
        main_rule_id: res.main.id
    };
};
