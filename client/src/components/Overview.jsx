import React, { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area, PieChart, Pie, Cell, Legend } from 'recharts';
import { Calendar, RefreshCcw, ArrowUpRight, ArrowDownRight, Percent, Wallet } from 'lucide-react';

export default function Overview({ onNavigate }) {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);

    // Filter State
    const [selectedYear, setSelectedYear] = useState('');
    const [selectedMonth, setSelectedMonth] = useState('');
    const [historyLimit, setHistoryLimit] = useState(12);
    const [customRange, setCustomRange] = useState({ from: '', to: '' });

    const fetchData = (m, y, limit, startDate, endDate) => {
        setLoading(true);
        const params = new URLSearchParams();
        if (m) params.append('month', m);
        if (y) params.append('year', y);
        if (limit) params.append('historyLimit', limit);
        if (startDate) params.append('startDate', startDate);
        if (endDate) params.append('endDate', endDate);
        params.append('_t', Date.now());

        fetch(`/api/summary${params.toString() ? '?' + params.toString() : ''}`)
            .then(res => res.json())
            .then(d => {
                setData(d);
                // On initial load (no params sent), sync state with what the server decided
                if (!m && d.currentMonth?.filterMonth) {
                    setSelectedMonth(d.currentMonth.filterMonth);
                    setSelectedYear(d.currentMonth.filterMonth.split('-')[0]);
                }
                setLoading(false);
            })
            .catch(err => {
                console.error(err);
                setLoading(false);
            });
    };

    useEffect(() => {
        // Fallback: If no custom range, use historyLimit based fetch
        if (!customRange.from && !customRange.to) {
            fetchData(selectedMonth, selectedYear, historyLimit);
        }
    }, [selectedMonth, selectedYear, historyLimit]);

    const handleClearFilters = () => {
        setSelectedYear('');
        setSelectedMonth('');
        setHistoryLimit(12);
        setCustomRange({ from: '', to: '' });
    };



    if (loading && !data) return <div className="glass-panel" style={{ padding: '2rem', textAlign: 'center' }}>Caricamento dati...</div>;
    if (!data) return <div className="glass-panel" style={{ padding: '2rem', textAlign: 'center', color: 'var(--accent-red)' }}>Errore nel caricamento dei dati.</div>;

    const COLORS = ['#34d399', '#60a5fa', '#fbbf24', '#f87171', '#c084fc', '#2dd4bf', '#fb7185', '#a78bfa'];
    const balance = data.currentMonth.income - data.currentMonth.expenses;
    const savingsRate = data.currentMonth.income > 0 ? (balance / data.currentMonth.income) * 100 : 0;

    // Savings Goal Logic
    const goal = data.currentMonth.savingsGoal || 500;
    const goalProgress = Math.min(100, Math.max(0, (balance / goal) * 100));

    const renderPieChart = (chartData, title, colors, direction) => (
        <div className="glass-panel" style={{ padding: '1.5rem', flex: 1, minWidth: '300px', minHeight: '350px', display: 'flex', flexDirection: 'column' }}>
            <h4 style={{ margin: '0 0 1rem', color: 'var(--text-secondary)' }}>{title}</h4>
            {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                        <Pie
                            data={chartData}
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={80}
                            paddingAngle={5}
                            dataKey="value"
                            nameKey="type"
                            label={({ type, percent }) => `${type} ${(percent * 100).toFixed(0)}%`}
                            onClick={(data) => {
                                if (onNavigate && data && data.type) {
                                    onNavigate(direction, { category: data.type, month: selectedMonth });
                                }
                            }}
                            style={{ cursor: 'pointer' }}
                        >
                            {chartData.map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={colors[index % colors.length]} />
                            ))}
                        </Pie>
                        <Tooltip
                            contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: '8px' }}
                            formatter={(value) => `€ ${Number(value).toFixed(2)}`}
                        />
                        <Legend />
                    </PieChart>
                </ResponsiveContainer>
            ) : (
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                    Nessun dato per questo periodo
                </div>
            )}
        </div>
    );


    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            {/* Filter Bar */}
            <div className="glass-panel" style={{ padding: '1rem 1.5rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1rem', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <Calendar size={20} style={{ color: 'var(--accent-blue)' }} />
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                        <select
                            value={selectedYear}
                            onChange={(e) => setSelectedYear(e.target.value)}
                            style={{ padding: '0.4rem', borderRadius: '6px', backgroundColor: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'white' }}
                        >
                            <option value="">Anno...</option>
                            {data.availableYears.map(y => <option key={y} value={y}>{y}</option>)}
                        </select>
                        <select
                            value={selectedMonth}
                            onChange={(e) => setSelectedMonth(e.target.value)}
                            disabled={!selectedYear}
                            style={{ padding: '0.4rem', borderRadius: '6px', backgroundColor: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'white', opacity: selectedYear ? 1 : 0.5 }}
                        >
                            <option value="">Mese...</option>
                            {Array.from({ length: 12 }, (_, i) => {
                                const m = (i + 1).toString().padStart(2, '0');
                                const val = `${selectedYear}-${m}`;
                                const label = new Date(selectedYear ? parseInt(selectedYear) : 2000, i).toLocaleString('it-IT', { month: 'long' });
                                return <option key={val} value={val}>{label}</option>;
                            })}
                        </select>
                    </div>
                </div>
                <button
                    onClick={handleClearFilters}
                    className="nav-item"
                    style={{ border: 'none', cursor: 'pointer', padding: '0.5rem 1rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem' }}
                >
                    <RefreshCcw size={16} />
                    Reset
                </button>
            </div>

            {/* Monthly Stats */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.5rem' }}>
                <div className="glass-panel stat-card" style={{ background: 'rgba(56, 189, 248, 0.1)', border: '1px solid rgba(56, 189, 248, 0.2)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Saldo Attuale (Conto)</span>
                        <Wallet size={18} style={{ color: 'var(--accent-blue)' }} />
                    </div>
                    <span className="stat-value" style={{ color: 'var(--accent-blue)', fontSize: '1.8rem' }}>€ {(data.totalBalance || 0).toFixed(2)}</span>
                </div>
                <div
                    className="glass-panel stat-card"
                    onClick={() => onNavigate && onNavigate('IN', { month: selectedMonth })}
                    style={{ cursor: 'pointer' }}
                >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Entrate (Mese)</span>
                        <ArrowUpRight size={18} style={{ color: 'var(--accent-green)' }} />
                    </div>
                    <span className="stat-value" style={{ color: 'var(--accent-green)' }}>€ {data.currentMonth.income.toFixed(2)}</span>
                </div>
                <div
                    className="glass-panel stat-card"
                    onClick={() => onNavigate && onNavigate('OUT', { month: selectedMonth })}
                    style={{ cursor: 'pointer' }}
                >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Uscite (Mese)</span>
                        <ArrowDownRight size={18} style={{ color: 'var(--accent-red)' }} />
                    </div>
                    <span className="stat-value" style={{ color: 'var(--accent-red)' }}>€ {data.currentMonth.expenses.toFixed(2)}</span>
                </div>
                <div className="glass-panel stat-card" style={{ position: 'relative', overflow: 'hidden' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Risparmio / Obiettivo</span>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '8px' }}>
                        <span className="stat-value" style={{ fontSize: '1.2rem' }}>€ {balance.toFixed(2)}</span>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>target €{goal}</span>
                    </div>
                    <div style={{ width: '100%', height: '8px', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '4px' }}>
                        <div style={{
                            width: `${goalProgress}%`,
                            height: '100%',
                            backgroundColor: goalProgress >= 100 ? 'var(--accent-green)' : 'var(--accent-blue)',
                            borderRadius: '4px',
                            transition: 'width 0.5s ease'
                        }} />
                    </div>
                </div>
                <div className="glass-panel stat-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Tasso Risparmio</span>
                        <Percent size={18} style={{ color: 'var(--accent-blue)' }} />
                    </div>
                    <span className="stat-value" style={{ color: 'var(--accent-blue)' }}>{savingsRate.toFixed(2)}%</span>
                </div>
            </div>

            {/* Recurring Expenses Summary */}
            <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', alignItems: 'center', gap: '2rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <RefreshCcw size={24} style={{ color: 'var(--accent-purple)' }} />
                    <h3 style={{ margin: 0 }}>Spese Ricorrenti</h3>
                </div>
                <div style={{ display: 'flex', gap: '2.5rem', flex: 1, flexWrap: 'wrap' }}>
                    <div>
                        <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>Copertura Mensile</span>
                        <span style={{ fontSize: '1.1rem', fontWeight: 600 }}>
                            {data.currentMonth.recurringStats?.recordedThisMonth} / {data.currentMonth.recurringStats?.totalTemplates}
                        </span>
                    </div>
                    <div>
                        <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>Budget Ricorrente</span>
                        <span style={{ fontSize: '1.1rem', fontWeight: 600 }}>€ {data.currentMonth.recurringStats?.totalExpectedAmount.toFixed(2)}</span>
                        {data.currentMonth.recurringStats?.yearlyDueThisMonth?.length > 0 && (
                            <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--accent-purple)', marginTop: '0.25rem' }}>
                                incl. non mensili: {data.currentMonth.recurringStats.yearlyDueThisMonth.map(r => `${r.name} € ${r.amount.toFixed(2)}`).join(', ')}
                            </span>
                        )}
                    </div>
                    {data.currentMonth.recurringStats?.monthlyEquivalent !== undefined && (
                        <div>
                            <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>Costo standard al mese</span>
                            <span style={{ fontSize: '1.1rem', fontWeight: 600 }}>€ {data.currentMonth.recurringStats.monthlyEquivalent.toFixed(2)}</span>
                            {data.currentMonth.recurringStats.yearlyEquivalent !== undefined && <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>€ {data.currentMonth.recurringStats.yearlyEquivalent.toFixed(2)} all'anno</span>}
                        </div>
                    )}
                    <div style={{ flex: 1, minWidth: '200px' }}>
                        <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>Incidenza Ricorrente / Totale Uscite</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                            <div style={{ flex: 1, height: '8px', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '4px' }}>
                                <div style={{
                                    width: `${Math.min(100, (data.currentMonth.recurringStats?.totalExpectedAmount / data.currentMonth.expenses * 100) || 0)}%`,
                                    height: '100%',
                                    backgroundColor: 'var(--accent-purple)',
                                    borderRadius: '4px'
                                }} />
                            </div>
                            <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--accent-purple)' }}>
                                {((data.currentMonth.recurringStats?.totalExpectedAmount / data.currentMonth.expenses * 100) || 0).toFixed(0)}%
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Distribution and Top Categories */}
            <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 600px', display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
                    {renderPieChart(data.currentMonth.incomeDistribution, "Distribuzione Entrate", COLORS, 'IN')}
                    {renderPieChart(data.currentMonth.expenseDistribution, "Distribuzione Uscite", COLORS.slice().reverse(), 'OUT')}
                </div>

                <div className="glass-panel" style={{ flex: 1, padding: '1.5rem', minWidth: '280px' }}>
                    <h4 style={{ margin: '0 0 1.5rem', color: 'var(--text-secondary)' }}>Top Categorie di Spesa</h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        {data.currentMonth.topCategories?.map((cat, i) => (
                            <div
                                key={cat.name}
                                style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', cursor: 'pointer' }}
                                onClick={() => onNavigate && onNavigate('OUT', { category: cat.name, month: selectedMonth })}
                                onMouseOver={e => e.currentTarget.style.opacity = 0.8}
                                onMouseOut={e => e.currentTarget.style.opacity = 1}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
                                    <span style={{ color: 'var(--accent-blue)', textDecoration: 'underline' }}>{cat.name}</span>
                                    <span style={{ fontWeight: 600 }}>€ {Number(cat.value).toFixed(2)}</span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.75rem' }}>
                                    <span style={{
                                        color: cat.change > 0 ? 'var(--accent-red)' : 'var(--accent-green)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '2px'
                                    }}>
                                        {cat.change > 0 ? '+' : ''}{cat.change.toFixed(1)}%
                                        {cat.change > 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                                    </span>
                                    <span style={{ color: 'var(--text-secondary)' }}>vs mese scorso</span>
                                </div>
                                <div style={{ width: '100%', height: '4px', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '2px' }}>
                                    <div style={{
                                        width: `${(cat.value / data.currentMonth.expenses * 100).toFixed(0)}%`,
                                        height: '100%',
                                        backgroundColor: COLORS.slice().reverse()[i % COLORS.length],
                                        borderRadius: '2px'
                                    }} />
                                </div>
                            </div>
                        ))}
                        {(!data.currentMonth.topCategories || data.currentMonth.topCategories.length === 0) && (
                            <div style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '2rem 0' }}>Nessun dato</div>
                        )}
                    </div>
                </div>
            </div>

            <h3 style={{ margin: '1rem 0 0' }}>Riepilogo Annuale ({selectedYear})</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '1.5rem' }}>
                <div className="glass-panel stat-card">
                    <span style={{ color: 'var(--text-secondary)' }}>Entrate (Anno)</span>
                    <span className="stat-value" style={{ color: 'var(--accent-green)' }}>€ {data.currentYear.income.toFixed(2)}</span>
                </div>
                <div className="glass-panel stat-card">
                    <span style={{ color: 'var(--text-secondary)' }}>Uscite (Anno)</span>
                    <span className="stat-value" style={{ color: 'var(--accent-red)' }}>€ {data.currentYear.expenses.toFixed(2)}</span>
                </div>
                <div className="glass-panel stat-card">
                    <span style={{ color: 'var(--text-secondary)' }}>Bilancio (Anno)</span>
                    <span className="stat-value">€ {(data.currentYear.income - data.currentYear.expenses).toFixed(2)}</span>
                </div>
            </div>

            {/* Range Selector for History Graphs */}
            <div className="glass-panel" style={{ padding: '1.25rem 1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <span style={{ fontWeight: 'bold', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Range Grafici</span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: '1.5rem' }}>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        {[
                            { label: '3 Mesi', val: 3 },
                            { label: '6 Mesi', val: 6 },
                            { label: '1 Anno', val: 12 },
                            { label: '2 Anni', val: 24 },
                            { label: 'Tutto', val: 120 }
                        ].map(r => (
                            <button
                                key={r.val}
                                onClick={() => {
                                    setHistoryLimit(r.val);
                                    setCustomRange({ from: '', to: '' });
                                }}
                                className={`nav-item ${historyLimit === r.val && !customRange.from && !customRange.to ? 'active' : ''}`}
                                style={{ border: 'none', cursor: 'pointer', padding: '0.4rem 0.8rem', fontSize: '0.8rem', borderRadius: '8px' }}
                            >
                                {r.label}
                            </button>
                        ))}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: '1rem', flexWrap: 'wrap', flex: 1, justifyContent: 'flex-end' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                            <label style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Da</label>
                            <input
                                type="date"
                                value={customRange.from}
                                onChange={e => setCustomRange(p => ({ ...p, from: e.target.value }))}
                                style={{ padding: '0.4rem 0.6rem', borderRadius: '6px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)', color: 'white', width: 'auto', fontSize: '0.85rem' }}
                            />
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                            <label style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>A</label>
                            <input
                                type="date"
                                value={customRange.to}
                                onChange={e => setCustomRange(p => ({ ...p, to: e.target.value }))}
                                style={{ padding: '0.4rem 0.6rem', borderRadius: '6px', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)', color: 'white', width: 'auto', fontSize: '0.85rem' }}
                            />
                        </div>
                        <button
                            onClick={() => {
                                setHistoryLimit(null);
                                fetchData(selectedMonth, selectedYear, null, customRange.from, customRange.to);
                            }}
                            className="btn btn-primary"
                            style={{ padding: '0.4rem 1rem', fontSize: '0.85rem', height: 'fit-content' }}
                        >
                            Applica
                        </button>
                    </div>
                </div>
            </div>

            <div className="glass-panel history-graph" style={{ padding: '2rem', height: '400px', minHeight: '300px' }}>
                <h3 style={{ marginBottom: '1.5rem' }}>Andamento Entrate/Uscite (12 mesi)</h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '-1rem', marginBottom: '1.5rem' }}>
                    Tip: Clicca su un punto del grafico per filtrare quel mese
                </p>
                <ResponsiveContainer width="100%" height="80%">
                    <AreaChart
                        data={data.history}
                        onClick={(state) => {
                            if (state && state.activePayload && state.activePayload.length > 0) {
                                const m = state.activePayload[0].payload.month;
                                onNavigate && onNavigate('OUT', { month: m });
                            }
                        }}
                        style={{ cursor: 'pointer' }}
                    >
                        <defs>
                            <linearGradient id="colorIncome" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#34d399" stopOpacity={0.8} />
                                <stop offset="95%" stopColor="#34d399" stopOpacity={0} />
                            </linearGradient>
                            <linearGradient id="colorExpenses" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#f87171" stopOpacity={0.8} />
                                <stop offset="95%" stopColor="#f87171" stopOpacity={0} />
                            </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
                        <XAxis dataKey="month" stroke="#94a3b8" />
                        <YAxis stroke="#94a3b8" />
                        <Tooltip
                            contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: '8px' }}
                            itemStyle={{ color: '#f1f5f9' }}
                            formatter={(value) => `€ ${Number(value).toFixed(2)}`}
                        />
                        <Area type="monotone" dataKey="income" stroke="#34d399" fillOpacity={1} fill="url(#colorIncome)" name="Entrate" />
                        <Area type="monotone" dataKey="expenses" stroke="#f87171" fillOpacity={1} fill="url(#colorExpenses)" name="Uscite" />
                    </AreaChart>
                </ResponsiveContainer>
            </div>

            <div className="glass-panel history-graph" style={{ padding: '2rem', height: '400px', minHeight: '300px' }}>
                <h3 style={{ marginBottom: '1.5rem' }}>Andamento Saldo (12 mesi)</h3>
                <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                        data={data.history}
                        onClick={(state) => {
                            if (state && state.activePayload && state.activePayload.length > 0) {
                                const m = state.activePayload[0].payload.month;
                                onNavigate && onNavigate('OUT', { month: m });
                            }
                        }}
                        style={{ cursor: 'pointer' }}
                    >
                        <defs>
                            <linearGradient id="colorBalance" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#60a5fa" stopOpacity={0.8} />
                                <stop offset="95%" stopColor="#60a5fa" stopOpacity={0} />
                            </linearGradient>
                            <linearGradient id="colorProjected" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#c084fc" stopOpacity={0.4} />
                                <stop offset="95%" stopColor="#c084fc" stopOpacity={0} />
                            </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
                        <XAxis dataKey="month" stroke="#94a3b8" />
                        <YAxis stroke="#94a3b8" />
                        <Tooltip
                            contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: '8px' }}
                            itemStyle={{ color: '#f1f5f9' }}
                            formatter={(value) => `€ ${Number(value).toFixed(2)}`}
                        />
                        <Area type="monotone" dataKey="balance" stroke="#60a5fa" fillOpacity={1} fill="url(#colorBalance)" name="Saldo Reale" />
                        <Area type="monotone" dataKey="projectedBalance" stroke="#c084fc" strokeDasharray="5 5" fillOpacity={1} fill="url(#colorProjected)" name="Saldo Stimato (Proiezione)" />
                    </AreaChart>
                </ResponsiveContainer>
            </div>
        </div>
    );

}
