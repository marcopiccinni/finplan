import React, { useState, useEffect } from 'react';
import { BarChart3, TrendingUp, TrendingDown, Calendar, FileText, ChevronRight, ChevronDown, ArrowUpDown, ArrowUp, ArrowDown, ListTree, Tags } from 'lucide-react';

const MONTHS = [
    'Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu',
    'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'
];

const getDivisor = (year) => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentYearStr = currentYear.toString();

    if (year < currentYearStr) return 12;
    if (year > currentYearStr) return 0; // Should not happen with current data

    const month = now.getMonth();
    const day = now.getDate();
    const daysInCurrentMonth = new Date(currentYear, month + 1, 0).getDate();
    const divisor = month + (day / daysInCurrentMonth);
    return divisor > 0 ? divisor : 1 / daysInCurrentMonth;
};

export default function StatsPivot({ onNavigate }) {
    const [direction, setDirection] = useState('OUT');
    const [groupBy, setGroupBy] = useState('type'); // 'type' = Categorie, 'description' = Nomi
    const [isRounded, setIsRounded] = useState(true);
    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [expandedYears, setExpandedYears] = useState({});
    const [expandedCategories, setExpandedCategories] = useState({});
    const [sortConfig, setSortConfig] = useState({ key: 'total', direction: 'DESC' });

    const fetchData = async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch(`/api/stats/pivot?direction=${direction}&_t=${Date.now()}`);
            const json = await res.json();

            if (json.error) {
                setError(json.error);
                return;
            }

            console.log(`[Stats] Fetched ${json.length} rows for ${direction}`);
            setData(json);

            // Auto-expand the most recent year
            const years = [...new Set(json.map(d => d.year))];
            if (years.length > 0) {
                setExpandedYears({ [years[0]]: true });
            }
        } catch (err) {
            console.error('Error fetching pivot stats:', err);
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, [direction]);

    const toggleYear = (year) => {
        setExpandedYears(prev => ({ ...prev, [year]: !prev[year] }));
    };

    const toggleCategory = (year, cat) => {
        const key = `${year}-${cat}`;
        setExpandedCategories(prev => ({ ...prev, [key]: !prev[key] }));
    };

    const handleSort = (key) => {
        setSortConfig(prev => ({
            key,
            direction: prev.key === key && prev.direction === 'DESC' ? 'ASC' : 'DESC'
        }));
    };

    const renderSortIcon = (key) => {
        if (sortConfig.key !== key) return <ArrowUpDown size={14} style={{ opacity: 0.3, marginLeft: '4px' }} />;
        return sortConfig.direction === 'ASC'
            ? <ArrowUp size={14} style={{ color: 'var(--accent-blue)', marginLeft: '4px' }} />
            : <ArrowDown size={14} style={{ color: 'var(--accent-blue)', marginLeft: '4px' }} />;
    };

    const formatVal = (val) => {
        if (!val || val === 0) return '-';
        return Number(val).toLocaleString('it-IT', {
            minimumFractionDigits: isRounded ? 0 : 2,
            maximumFractionDigits: isRounded ? 0 : 2
        });
    };

    // Process data into hierarchical structure
    const processedData = (Array.isArray(data) ? data : []).reduce((acc, curr) => {
        if (!curr) return acc;
        const { year, month, category, subcategory, name, total } = curr;
        if (!year || !category) return acc;

        if (!acc[year]) acc[year] = { categories: {}, _monthlyTotals: new Array(12).fill(0) };

        if (!acc[year].categories[category]) {
            acc[year].categories[category] = {
                names: {},
                _monthlyTotals: new Array(12).fill(0)
            };
        }

        const catObj = acc[year].categories[category];
        if (!catObj.names[name]) {
            catObj.names[name] = new Array(12).fill(0);
        }
        if (!catObj.subs) catObj.subs = {};
        const subKey = subcategory || '';
        if (!catObj.subs[subKey]) catObj.subs[subKey] = { names: {}, _monthlyTotals: new Array(12).fill(0) };
        const subObj = catObj.subs[subKey];
        if (!subObj.names[name]) subObj.names[name] = new Array(12).fill(0);

        const mNum = parseInt(month, 10);
        if (!isNaN(mNum) && mNum >= 1 && mNum <= 12) {
            const val = Number(total) || 0;
            catObj.names[name][mNum - 1] += val;
            subObj.names[name][mNum - 1] += val;
            subObj._monthlyTotals[mNum - 1] += val;
            catObj._monthlyTotals[mNum - 1] += val;
            acc[year]._monthlyTotals[mNum - 1] += val;
        }

        return acc;
    }, {});

    const sortedYears = Object.keys(processedData).sort((a, b) => b - a);

    if (loading) return <div className="glass-panel" style={{ padding: '2rem' }}>Caricamento statistiche...</div>;

    if (error) return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            <div className="glass-panel" style={{ padding: '2rem', border: '1px solid var(--accent-red)', background: 'rgba(239,68,68,0.05)' }}>
                <h2 style={{ color: 'var(--accent-red)' }}>Errore Caricamento</h2>
                <p>{error}</p>
                <button onClick={fetchData} className="btn">Riprova</button>
            </div>
        </div>
    );

    if (sortedYears.length === 0) return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            <div className="glass-panel" style={{ padding: '1.5rem', textAlign: 'center' }}>
                <h2 style={{ margin: 0 }}>Statistiche Pivot</h2>
                <p style={{ color: 'var(--text-secondary)' }}>Nessun dato trovato per i criteri selezionati.</p>
                <div style={{ marginTop: '1rem', display: 'flex', gap: '1rem', justifyContent: 'center' }}>
                    <button onClick={() => setDirection(direction === 'IN' ? 'OUT' : 'IN')} className="btn">Cambia Tipo</button>
                </div>
            </div>
        </div>
    );

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', paddingBottom: '4rem' }}>
            <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexWrap: 'wrap', gap: '2rem', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <div style={{
                        padding: '0.75rem',
                        borderRadius: '12px',
                        background: direction === 'IN' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                        color: direction === 'IN' ? 'var(--accent-green)' : 'var(--accent-red)'
                    }}>
                        <BarChart3 size={24} />
                    </div>
                    <div>
                        <h2 style={{ margin: 0 }}>Statistiche Pivot</h2>
                        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Categoria → sottocategoria → nome</p>
                    </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
                    <button
                        onClick={() => setIsRounded(!isRounded)}
                        className={`btn ${!isRounded ? 'btn-secondary' : ''}`}
                        style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', background: !isRounded ? 'var(--accent-purple)' : 'rgba(0,0,0,0.2)' }}
                    >
                        Decimali
                    </button>

                    <div className="toggle-group" style={{ display: 'flex', background: 'rgba(0,0,0,0.2)', padding: '4px', borderRadius: '8px' }}>
                        <button
                            onClick={() => setDirection('OUT')}
                            className={`btn ${direction === 'OUT' ? 'btn-primary' : ''}`}
                            style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', minWidth: 'auto', background: direction === 'OUT' ? '' : 'transparent' }}
                        >
                            Uscite
                        </button>
                        <button
                            onClick={() => setDirection('IN')}
                            className={`btn ${direction === 'IN' ? 'btn-primary' : ''}`}
                            style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', minWidth: 'auto', background: direction === 'IN' ? '' : 'transparent' }}
                        >
                            Entrate
                        </button>
                    </div>

                    <div className="toggle-group" style={{ display: 'flex', background: 'rgba(0,0,0,0.2)', padding: '4px', borderRadius: '8px' }}>
                        <button
                            onClick={() => setGroupBy('type')}
                            className={`btn ${groupBy === 'type' ? 'btn-secondary' : ''}`}
                            style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', minWidth: 'auto', background: groupBy === 'type' ? 'var(--accent-blue)' : 'transparent' }}
                        >
                            Categorie
                        </button>
                        <button
                            onClick={() => setGroupBy('description')}
                            className={`btn ${groupBy === 'description' ? 'btn-secondary' : ''}`}
                            style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', minWidth: 'auto', background: groupBy === 'description' ? 'var(--accent-blue)' : 'transparent' }}
                        >
                            Per Nome
                        </button>
                        <button
                            onClick={() => setGroupBy('subcategory')}
                            className={`btn ${groupBy === 'subcategory' ? 'btn-secondary' : ''}`}
                            style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', minWidth: 'auto', background: groupBy === 'subcategory' ? 'var(--accent-blue)' : 'transparent' }}
                        >
                            Sottocategorie
                        </button>
                    </div>
                </div>
            </div>

            {sortedYears.map(year => {
                const yearData = processedData[year];
                const categoriesList = Object.keys(yearData.categories).sort((a, b) => {
                    const totalA = yearData.categories[a]._monthlyTotals.reduce((s, v) => s + v, 0);
                    const totalB = yearData.categories[b]._monthlyTotals.reduce((s, v) => s + v, 0);
                    if (sortConfig.key === 'total') return sortConfig.direction === 'DESC' ? totalB - totalA : totalA - totalB;
                    if (sortConfig.key === 'label') return sortConfig.direction === 'DESC' ? b.localeCompare(a) : a.localeCompare(b);
                    return totalB - totalA;
                });

                const isExpanded = expandedYears[year];
                const yearGrandTotal = yearData._monthlyTotals.reduce((s, v) => s + v, 0);

                return (
                    <div key={year} className="glass-panel" style={{ padding: '0', overflow: 'hidden' }}>
                        <div
                            onClick={() => toggleYear(year)}
                            style={{ padding: '1.5rem 2rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', background: isExpanded ? 'rgba(255,255,255,0.02)' : 'transparent' }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                                {isExpanded ? <ChevronDown size={20} /> : <ChevronRight size={20} />}
                                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '1rem' }}>
                                    <Calendar size={18} style={{ color: 'var(--accent-blue)' }} />
                                    Anno {year}
                                </h3>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'block' }}>Totale Anno</span>
                                <span style={{ fontWeight: 'bold', fontSize: '1.2rem', color: direction === 'IN' ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                                    € {yearGrandTotal.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </span>
                            </div>
                        </div>

                        {isExpanded && (
                            <div style={{ overflowX: 'auto' }}>
                                <table className="stats-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                                    <thead>
                                        <tr style={{ background: 'rgba(255,255,255,0.03)', borderBottom: '1px solid var(--glass-border)' }}>
                                            <th style={{ padding: '1rem 1.5rem', textAlign: 'left', minWidth: '220px', cursor: 'pointer' }} onClick={() => handleSort('label')}>
                                                <div style={{ display: 'flex', alignItems: 'center' }}>
                                                    {groupBy === 'type' ? 'Categoria' : groupBy === 'subcategory' ? 'Categoria › Sottocategoria' : 'Nome'} {renderSortIcon('label')}
                                                </div>
                                            </th>
                                            {MONTHS.map((m, idx) => (
                                                <th
                                                    key={m}
                                                    style={{ padding: '1rem 0.5rem', textAlign: 'center', cursor: 'pointer', color: 'var(--accent-blue)' }}
                                                    onClick={() => onNavigate(direction, { month: `${year}-${(idx + 1).toString().padStart(2, '0')}` })}
                                                >
                                                    {m}
                                                </th>
                                            ))}
                                            <th style={{ padding: '1rem 0.5rem', textAlign: 'center', background: 'rgba(56, 189, 248, 0.05)', fontWeight: 'bold', cursor: 'pointer' }} onClick={() => handleSort('total')}>
                                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Totale {renderSortIcon('total')}</div>
                                            </th>
                                            <th style={{ padding: '1rem 1.5rem', textAlign: 'right', background: 'rgba(56, 189, 248, 0.05)', fontWeight: 'bold' }}>Media M.</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {groupBy === 'type' ? (
                                            categoriesList.map(cat => {
                                                const catObj = yearData.categories[cat];
                                                const catTotal = catObj._monthlyTotals.reduce((s, v) => s + v, 0);
                                                const isCatExpanded = expandedCategories[`${year}-${cat}`];

                                                return (
                                                    <React.Fragment key={cat}>
                                                        <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.05)', background: 'rgba(255,255,255,0.02)' }}>
                                                            <td style={{ padding: '0.85rem 1.5rem', fontWeight: 700 }}>
                                                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                                                    <button
                                                                        onClick={(e) => { e.stopPropagation(); toggleCategory(year, cat); }}
                                                                        style={{ background: 'none', border: 'none', color: 'var(--accent-blue)', cursor: 'pointer', padding: 0, display: 'flex' }}
                                                                    >
                                                                        {isCatExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                                                                    </button>
                                                                    <span
                                                                        onClick={() => onNavigate(direction, { category: cat })}
                                                                        style={{ cursor: 'pointer', color: 'var(--text-primary)' }}
                                                                        onMouseOver={e => e.currentTarget.style.color = 'var(--accent-blue)'}
                                                                        onMouseOut={e => e.currentTarget.style.color = 'var(--text-primary)'}
                                                                    >
                                                                        {cat}
                                                                    </span>
                                                                </div>
                                                            </td>
                                                            {catObj._monthlyTotals.map((val, idx) => (
                                                                <td
                                                                    key={idx}
                                                                    style={{ padding: '0.85rem 0.5rem', textAlign: 'center', fontWeight: 600, cursor: val ? 'pointer' : 'default' }}
                                                                    onClick={() => val && onNavigate(direction, { category: cat, month: `${year}-${(idx + 1).toString().padStart(2, '0')}` })}
                                                                >
                                                                    {formatVal(val)}
                                                                </td>
                                                            ))}
                                                            <td style={{ padding: '0.85rem 0.5rem', textAlign: 'center', fontWeight: 'bold', color: 'var(--accent-blue)' }}>{formatVal(catTotal)}</td>
                                                            <td style={{ padding: '0.85rem 1.5rem', textAlign: 'right', fontWeight: 'bold' }}>{formatVal(catTotal / getDivisor(year))}</td>
                                                        </tr>
                                                        {isCatExpanded && (() => {
                                                            const sum = (arr) => arr.reduce((t, v) => t + v, 0);
                                                            const nameRows = (names, indent, extraFilters) => Object.keys(names)
                                                                .sort((a, b) => sum(names[b]) - sum(names[a]))
                                                                .map(ndesc => {
                                                                    const nTotals = names[ndesc];
                                                                    const nSum = sum(nTotals);
                                                                    return (
                                                                        <tr key={`${extraFilters.subcategory ?? ''}-${ndesc}`} style={{ borderBottom: '1px solid rgba(255,255,255,0.02)', fontSize: '0.75rem', opacity: 0.8 }}>
                                                                            <td style={{ padding: `0.5rem 1.5rem 0.5rem ${indent}`, fontStyle: 'italic' }}>
                                                                                <div
                                                                                    onClick={() => onNavigate(direction, { search: ndesc, category: cat, ...extraFilters })}
                                                                                    style={{ cursor: 'pointer', maxWidth: '180px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                                                                                    title={ndesc}
                                                                                >
                                                                                    {ndesc}
                                                                                </div>
                                                                            </td>
                                                                            {nTotals.map((v, i) => <td key={i} style={{ padding: '0.5rem', textAlign: 'center' }}>{formatVal(v)}</td>)}
                                                                            <td style={{ padding: '0.5rem', textAlign: 'center', fontWeight: 'bold' }}>{formatVal(nSum)}</td>
                                                                            <td style={{ padding: '0.5rem 1.5rem', textAlign: 'right' }}>{formatVal(nSum / getDivisor(year))}</td>
                                                                        </tr>
                                                                    );
                                                                });
                                                            const subKeys = Object.keys(catObj.subs || {});
                                                            const hasSubs = subKeys.some(k => k !== '');
                                                            if (!hasSubs) return nameRows(catObj.names, '3rem', {});
                                                            return subKeys
                                                                .sort((a, b) => (a === '') - (b === '') || sum(catObj.subs[b]._monthlyTotals) - sum(catObj.subs[a]._monthlyTotals))
                                                                .map(subKey => {
                                                                    const subObj = catObj.subs[subKey];
                                                                    const subTotal = sum(subObj._monthlyTotals);
                                                                    const subExpKey = `${year}-${cat}-sub-${subKey}`;
                                                                    const isSubExpanded = expandedCategories[subExpKey];
                                                                    return (
                                                                        <React.Fragment key={subExpKey}>
                                                                            <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.03)', fontSize: '0.8rem' }}>
                                                                                <td style={{ padding: '0.6rem 1.5rem 0.6rem 2.25rem', fontWeight: 600 }}>
                                                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                                                                        <button
                                                                                            onClick={() => setExpandedCategories(prev => ({ ...prev, [subExpKey]: !prev[subExpKey] }))}
                                                                                            style={{ background: 'none', border: 'none', color: 'var(--accent-purple)', cursor: 'pointer', padding: 0, display: 'flex' }}
                                                                                        >
                                                                                            {isSubExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                                                                        </button>
                                                                                        <span
                                                                                            onClick={() => subKey && onNavigate(direction, { category: cat, subcategory: subKey })}
                                                                                            style={{ cursor: subKey ? 'pointer' : 'default', color: subKey ? 'var(--accent-purple)' : 'var(--text-secondary)', fontStyle: subKey ? 'normal' : 'italic' }}
                                                                                        >
                                                                                            {subKey || 'senza sottocategoria'}
                                                                                        </span>
                                                                                    </div>
                                                                                </td>
                                                                                {subObj._monthlyTotals.map((v, i) => (
                                                                                    <td key={i} style={{ padding: '0.6rem 0.5rem', textAlign: 'center', cursor: v && subKey ? 'pointer' : 'default' }}
                                                                                        onClick={() => v && subKey && onNavigate(direction, { category: cat, subcategory: subKey, month: `${year}-${(i + 1).toString().padStart(2, '0')}` })}>
                                                                                        {formatVal(v)}
                                                                                    </td>
                                                                                ))}
                                                                                <td style={{ padding: '0.6rem 0.5rem', textAlign: 'center', fontWeight: 'bold', color: 'var(--accent-purple)' }}>{formatVal(subTotal)}</td>
                                                                                <td style={{ padding: '0.6rem 1.5rem', textAlign: 'right' }}>{formatVal(subTotal / getDivisor(year))}</td>
                                                                            </tr>
                                                                            {isSubExpanded && nameRows(subObj.names, '4rem', subKey ? { subcategory: subKey } : {})}
                                                                        </React.Fragment>
                                                                    );
                                                                });
                                                        })()}
                                                    </React.Fragment>
                                                );
                                            })
                                        ) : groupBy === 'subcategory' ? (
                                            categoriesList.flatMap(cat => {
                                                const catObj = yearData.categories[cat];
                                                const sum = (arr) => arr.reduce((t, v) => t + v, 0);
                                                return Object.keys(catObj.subs || {}).map(subKey => ({ cat, subKey, totals: catObj.subs[subKey]._monthlyTotals }));
                                            }).sort((a, b) => {
                                                const tA = a.totals.reduce((t, v) => t + v, 0);
                                                const tB = b.totals.reduce((t, v) => t + v, 0);
                                                const lA = `${a.cat} ${a.subKey}`, lB = `${b.cat} ${b.subKey}`;
                                                if (sortConfig.key === 'label') return sortConfig.direction === 'DESC' ? lB.localeCompare(lA) : lA.localeCompare(lB);
                                                return sortConfig.direction === 'ASC' ? tA - tB : tB - tA;
                                            }).map(({ cat, subKey, totals }) => {
                                                const tot = totals.reduce((t, v) => t + v, 0);
                                                const filters = subKey ? { category: cat, subcategory: subKey } : { category: cat };
                                                return (
                                                    <tr key={`${cat}-${subKey}`} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                                        <td style={{ padding: '0.85rem 1.5rem' }}>
                                                            <span onClick={() => onNavigate(direction, filters)} style={{ cursor: 'pointer' }}>
                                                                <span style={{ color: 'var(--text-secondary)' }}>{cat}</span>
                                                                {' › '}
                                                                <span style={{ fontWeight: 600, color: subKey ? 'var(--accent-purple)' : 'var(--text-muted)', fontStyle: subKey ? 'normal' : 'italic' }}>{subKey || 'senza sottocategoria'}</span>
                                                            </span>
                                                        </td>
                                                        {totals.map((v, i) => (
                                                            <td key={i} style={{ padding: '0.5rem', textAlign: 'center', cursor: v ? 'pointer' : 'default' }}
                                                                onClick={() => v && onNavigate(direction, { ...filters, month: `${year}-${(i + 1).toString().padStart(2, '0')}` })}>
                                                                {formatVal(v)}
                                                            </td>
                                                        ))}
                                                        <td style={{ padding: '0.5rem', textAlign: 'center', fontWeight: 'bold' }}>{formatVal(tot)}</td>
                                                        <td style={{ padding: '0.5rem 1.5rem', textAlign: 'right', fontWeight: 'bold' }}>{formatVal(tot / getDivisor(year))}</td>
                                                    </tr>
                                                );
                                            })
                                        ) : (
                                            categoriesList.map(cat => {
                                                const catObj = yearData.categories[cat];
                                                return Object.keys(catObj.names).sort((a, b) => {
                                                    const tA = catObj.names[a].reduce((s, v) => s + v, 0);
                                                    const tB = catObj.names[b].reduce((s, v) => s + v, 0);
                                                    if (sortConfig.key === 'total') return sortConfig.direction === 'DESC' ? tB - tA : tA - tB;
                                                    if (sortConfig.key === 'label') return sortConfig.direction === 'DESC' ? b.localeCompare(a) : a.localeCompare(b);
                                                    return tB - tA;
                                                }).map(name => {
                                                    const nTotals = catObj.names[name];
                                                    const nSum = nTotals.reduce((s, v) => s + v, 0);
                                                    return (
                                                        <tr key={name} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                                            <td style={{ padding: '0.85rem 1.5rem' }}>
                                                                <div style={{ display: 'flex', flexDirection: 'column' }}>
                                                                    <span
                                                                        onClick={() => onNavigate(direction, { search: name, category: cat, exact: true })}
                                                                        style={{ fontWeight: 600, color: 'var(--accent-blue)', cursor: 'pointer' }}
                                                                    >
                                                                        {name}
                                                                    </span>
                                                                    <span style={{ fontSize: '0.65rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>{cat}</span>
                                                                </div>
                                                            </td>
                                                            {nTotals.map((v, i) => (
                                                                <td
                                                                    key={i}
                                                                    style={{ padding: '0.5rem', textAlign: 'center', cursor: v ? 'pointer' : 'default' }}
                                                                    onClick={() => v && onNavigate(direction, { search: name, month: `${year}-${(i + 1).toString().padStart(2, '0')}` })}
                                                                >
                                                                    {formatVal(v)}
                                                                </td>
                                                            ))}
                                                            <td style={{ padding: '0.5rem', textAlign: 'center', fontWeight: 'bold', background: 'rgba(255,255,255,0.01)' }}>{formatVal(nSum)}</td>
                                                            <td style={{ padding: '0.5rem 1.5rem', textAlign: 'right', fontWeight: 'bold' }}>{formatVal(nSum / getDivisor(year))}</td>
                                                        </tr>
                                                    );
                                                });
                                            })
                                        )}
                                    </tbody>
                                    <tfoot>
                                        <tr style={{ background: 'rgba(56, 189, 248, 0.05)', fontWeight: 'bold' }}>
                                            <td style={{ padding: '1rem 1.5rem' }}>TOTALE MENSILE</td>
                                            {yearData._monthlyTotals.map((val, idx) => <td key={idx} style={{ padding: '1rem 0.5rem', textAlign: 'center' }}>{formatVal(val)}</td>)}
                                            <td style={{ padding: '1rem 0.5rem', textAlign: 'center', color: 'var(--accent-blue)' }}>{formatVal(yearGrandTotal)}</td>
                                            <td style={{ padding: '1rem 1.5rem', textAlign: 'right', color: 'var(--accent-blue)' }}>{formatVal(yearGrandTotal / getDivisor(year))}</td>
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
