// Classification rules: from a bank description assign category, subcategory, name and note.
// Everything comes from the database (rules + categories); nothing is hardcoded here.

export const loadRules = (db, { onlyEnabled = true } = {}) => db.prepare(`
    SELECT r.*, c.name AS category_name, c.direction AS category_direction, s.name AS subcategory_name
    FROM rules r
    LEFT JOIN categories c ON c.id = r.category_id
    LEFT JOIN subcategories s ON s.id = r.subcategory_id
    ${onlyEnabled ? 'WHERE r.enabled = 1' : ''}
    ORDER BY r.priority ASC, r.id ASC
`).all();

const regexCache = new Map();
const getRegex = (pattern) => {
    if (!regexCache.has(pattern)) {
        try { regexCache.set(pattern, new RegExp(pattern, 'i')); }
        catch { regexCache.set(pattern, null); }
    }
    return regexCache.get(pattern);
};

export const isValidRegex = (pattern) => getRegex(pattern) !== null;

export const ruleMatches = (rule, { text, direction, amount }) => {
    const ruleDir = rule.direction || rule.category_direction;
    if (ruleDir && direction && ruleDir !== direction) return false;
    if (rule.amount_min !== null && rule.amount_min !== undefined && amount < rule.amount_min) return false;
    if (rule.amount_max !== null && rule.amount_max !== undefined && amount > rule.amount_max) return false;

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

export const findRule = (rules, tx) => rules.find(r => ruleMatches(r, tx)) || null;

export const defaultName = (text) => (text || '').toString().trim().replace(/\s+/g, ' ').substring(0, 50);

export const getDefaultCategory = (db, direction) => {
    const row = db.prepare('SELECT name FROM categories WHERE direction = ? AND is_default = 1 ORDER BY id LIMIT 1').get(direction)
        || db.prepare('SELECT name FROM categories WHERE direction = ? ORDER BY id LIMIT 1').get(direction);
    return row ? row.name : null;
};

/**
 * Classify a movement. Returns { category, subcategory, name, note, rule_id }.
 * Rule fields left empty keep the defaults (category default of the direction, name from description).
 */
export const classify = (db, rules, { text, direction, amount }) => {
    const rule = findRule(rules, { text, direction, amount });
    const base = {
        category: getDefaultCategory(db, direction),
        subcategory: null,
        name: defaultName(text),
        note: null,
        rule_id: null
    };
    if (!rule) return base;
    return {
        category: rule.category_name || base.category,
        subcategory: rule.subcategory_name || null,
        name: rule.name && rule.name.trim() ? rule.name.trim() : base.name,
        note: rule.note && rule.note.trim() ? rule.note.trim() : null,
        rule_id: rule.id
    };
};
