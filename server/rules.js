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
    for (const r of rows) r._conds = getConditions(r);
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

export const MATCH_TYPES = ['contains', 'not_contains', 'starts', 'exact', 'regex'];
const MATCH_TEXT = { contains: 'contiene', not_contains: 'non contiene', starts: 'inizia con', exact: 'uguale a', regex: 'regex' };

// Conditions of a rule: JSON column (array or string) or the single legacy pattern/match_type
export const getConditions = (rule) => {
    let c = rule.conditions;
    if (typeof c === 'string' && c.trim()) { try { c = JSON.parse(c); } catch { c = null; } }
    if (Array.isArray(c) && c.length) {
        return c.map((x, i) => ({
            op: i === 0 ? 'or' : (x.op === 'and' ? 'and' : 'or'),
            match_type: MATCH_TYPES.includes(x.match_type) ? x.match_type : 'contains',
            values: (Array.isArray(x.values) ? x.values : [x.values]).map(v => (v ?? '').toString().trim()).filter(Boolean)
        })).filter(x => x.values.length);
    }
    return rule.pattern ? [{ op: 'or', match_type: rule.match_type || 'contains', values: [rule.pattern.toString().trim()] }] : [];
};

// Human summary, also stored in rules.pattern for lists/search: "ENI o Q8 E inizia con TAMOIL"
export const summarizeConditions = (conds) => conds.map((c, i) =>
    `${i ? (c.op === 'and' ? ' E ' : ' O ') : ''}${c.match_type === 'contains' && conds.length === 1 ? '' : MATCH_TEXT[c.match_type] + ' '}${c.values.join(' o ')}`
).join('').trim();

const matchOne = (type, value, text) => {
    const hay = (text || '').toString().trim().toUpperCase();
    const needle = value.toUpperCase();
    switch (type) {
        case 'exact': return hay === needle;
        case 'starts': return hay.startsWith(needle);
        case 'regex': { const re = getRegex(value); return re ? re.test(text || '') : false; }
        case 'contains':
        default: return hay.includes(needle);
    }
};

// One condition: any of its values matches (OR); "non contiene" = none of them is present
const conditionMatches = (c, text) => c.match_type === 'not_contains'
    ? c.values.every(v => !matchOne('contains', v, text))
    : c.values.some(v => matchOne(c.match_type, v, text));

export const ruleMatches = (rule, { text, direction, amount }) => {
    const ruleDir = ruleDirection(rule);
    if (ruleDir && direction && ruleDir !== direction) return false;
    if (rule.amount_min !== null && rule.amount_min !== undefined && rule.amount_min !== '' && amount < rule.amount_min) return false;
    if (rule.amount_max !== null && rule.amount_max !== undefined && rule.amount_max !== '' && amount > rule.amount_max) return false;

    const conds = rule._conds || getConditions(rule);
    if (!conds.length) return false;
    // AND binds tighter than OR: split into OR groups of AND-ed conditions
    const groups = [];
    conds.forEach((c, i) => { if (i === 0 || c.op === 'or') groups.push([c]); else groups[groups.length - 1].push(c); });
    // A group made only of "non contiene" would match almost everything: it needs a positive condition
    return groups.some(g => g.some(c => c.match_type !== 'not_contains') && g.every(c => conditionMatches(c, text)));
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
