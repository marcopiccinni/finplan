import React, { useEffect, useState } from 'react';
import { PiggyBank, Plus, TrendingUp, Wallet, Trash2, Edit2, X } from 'lucide-react';

export default function Savings() {
    const [goals, setGoals] = useState([]);
    const [totalTransactionsBalance, setTotalTransactionsBalance] = useState(0);
    const [form, setForm] = useState({ name: '', target_amount: '', deadline: '', monthly_contribution: '' });
    const [loading, setLoading] = useState(true);
    const [adjustments, setAdjustments] = useState({}); // { goalId: amount }
    const [editingGoal, setEditingGoal] = useState(null); // The goal object being edited

    const fetchData = () => {
        setLoading(true);
        Promise.all([
            fetch('/api/savings').then(res => res.json()),
            fetch('/api/summary').then(res => res.json())
        ]).then(([goalsData, summaryData]) => {
            setGoals(goalsData);
            // Calculate total balance across all history
            const total = summaryData.history[summaryData.history.length - 1]?.balance || 0;
            setTotalTransactionsBalance(total);
            setLoading(false);
        });
    };

    useEffect(() => { fetchData(); }, []);

    const handleSubmit = (e) => {
        e.preventDefault();
        fetch('/api/savings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(form)
        }).then(() => {
            fetchData();
            setForm({ name: '', target_amount: '', deadline: '' });
        });
    };

    const updateAmount = (id, newAmount) => {
        fetch(`/api/savings/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ current_amount: newAmount })
        }).then(() => {
            setAdjustments(prev => ({ ...prev, [id]: 0 }));
            fetchData();
        });
    };

    const updateContribution = (id, newMonthly) => {
        fetch(`/api/savings/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ monthly_contribution: newMonthly })
        }).then(fetchData);
    };

    const deleteGoal = (id) => {
        if (window.confirm('Sei sicuro di voler eliminare questa tasca?')) {
            fetch(`/api/savings/${id}`, { method: 'DELETE' }).then(fetchData);
        }
    };

    const handleEditSubmit = (e) => {
        e.preventDefault();
        fetch(`/api/savings/${editingGoal.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(editingGoal)
        }).then(() => {
            setEditingGoal(null);
            fetchData();
        });
    };

    const totalSaved = goals.reduce((acc, g) => acc + g.current_amount, 0);
    const totalMonthlyPlanned = goals.reduce((acc, g) => acc + (g.monthly_contribution || 0), 0);
    const realAvailability = totalTransactionsBalance - totalSaved;

    if (loading) return <div className="glass-panel" style={{ padding: '2rem' }}>Caricamento Salvadanaio...</div>;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            {/* Summary Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem' }}>
                <div className="glass-panel stat-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Saldo Totale Attuale</span>
                        <Wallet size={20} style={{ color: 'var(--accent-blue)' }} />
                    </div>
                    <span className="stat-value">€ {totalTransactionsBalance.toFixed(2)}</span>
                </div>
                <div className="glass-panel stat-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Totale Accantonato</span>
                        <PiggyBank size={20} style={{ color: 'var(--accent-green)' }} />
                    </div>
                    <span className="stat-value" style={{ color: 'var(--accent-green)' }}>€ {totalSaved.toFixed(2)}</span>
                </div>
                <div className="glass-panel stat-card" style={{ border: '1px solid rgba(56, 189, 248, 0.3)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Risparmio Mensile Programmato</span>
                        <PiggyBank size={20} style={{ color: 'var(--accent-blue)' }} />
                    </div>
                    <span className="stat-value" style={{ color: 'var(--accent-blue)' }}>€ {totalMonthlyPlanned.toFixed(2)}</span>
                    <p style={{ margin: '0.5rem 0 0', fontSize: '0.75rem', opacity: 0.7 }}>Totale contributi tasche</p>
                </div>
                <div className="glass-panel stat-card" style={{ border: '1px solid rgba(56, 189, 248, 0.3)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Disponibilità Reale</span>
                        <TrendingUp size={20} style={{ color: 'var(--accent-blue)' }} />
                    </div>
                    <span className="stat-value" style={{ color: 'var(--accent-blue)' }}>€ {realAvailability.toFixed(2)}</span>
                    <p style={{ margin: '0.5rem 0 0', fontSize: '0.75rem', opacity: 0.7 }}>(Saldo - Tasche salvadanaio)</p>
                </div>
            </div>

            {/* Form to add pocket */}
            <div className="glass-panel" style={{ padding: '2rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.5rem' }}>
                    <Plus size={20} style={{ color: 'var(--accent-blue)' }} />
                    <h3 style={{ margin: 0 }}>Crea una Nuova Tasca</h3>
                </div>
                <form onSubmit={handleSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', alignItems: 'end' }}>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem' }}>Nome Obiettivo</label>
                        <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required placeholder="es. Vacanze" />
                    </div>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem' }}>Target (€)</label>
                        <input type="number" value={form.target_amount} onChange={e => setForm({ ...form, target_amount: e.target.value })} required placeholder="3000" />
                    </div>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem' }}>Contributo Mensile (€)</label>
                        <input type="number" value={form.monthly_contribution} onChange={e => setForm({ ...form, monthly_contribution: e.target.value })} placeholder="100" />
                    </div>
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem' }}>Deadline (opzionale)</label>
                        <input type="date" value={form.deadline} onChange={e => setForm({ ...form, deadline: e.target.value })} />
                    </div>
                    <button type="submit" className="btn btn-primary" style={{ height: '42px' }}>Aggiungi</button>
                </form>
            </div>

            {/* Pocket list */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.5rem' }}>
                {goals.map(goal => {
                    const progress = Math.min(100, (goal.current_amount / goal.target_amount) * 100);
                    return (
                        <div key={goal.id} className="glass-panel" style={{ padding: '1.5rem', position: 'relative' }}>
                            <div style={{ position: 'absolute', top: '1rem', right: '1rem', display: 'flex', gap: '0.5rem' }}>
                                <button
                                    onClick={() => setEditingGoal(goal)}
                                    style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
                                >
                                    <Edit2 size={16} />
                                </button>
                                <button
                                    onClick={() => deleteGoal(goal.id)}
                                    style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
                                >
                                    <Trash2 size={16} />
                                </button>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                                <h4 style={{ margin: 0, fontSize: '1.1rem' }}>{goal.name}</h4>
                                <span style={{ fontWeight: 'bold', color: progress >= 100 ? 'var(--accent-green)' : 'var(--accent-blue)' }}>{progress.toFixed(0)}%</span>
                            </div>
                            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                                Scadenza: {goal.deadline || 'Nessuna'}
                            </div>

                            <div style={{ background: 'rgba(255,255,255,0.05)', height: '12px', borderRadius: '6px', overflow: 'hidden', marginBottom: '1.2rem' }}>
                                <div style={{
                                    width: `${progress}%`,
                                    background: progress >= 100 ? 'var(--accent-green)' : 'linear-gradient(90deg, #38bdf8, #818cf8)',
                                    height: '100%',
                                    transition: 'width 0.5s ease-out'
                                }}></div>
                            </div>

                            <div style={{ marginBottom: '1.2rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.5rem' }}>
                                    <span>Contributo Mensile:</span>
                                    <input
                                        type="number"
                                        value={goal.monthly_contribution || 0}
                                        onChange={(e) => updateContribution(goal.id, parseFloat(e.target.value))}
                                        style={{ width: '80px', height: '28px', padding: '0 0.5rem', fontSize: '0.85rem', textAlign: 'right' }}
                                    />
                                </div>
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span style={{ fontSize: '1rem', fontWeight: 500 }}>€ {goal.current_amount.toFixed(2)} / {goal.target_amount}</span>
                                    <span style={{ fontSize: '0.85rem', color: adjustments[goal.id] > 0 ? 'var(--accent-green)' : (adjustments[goal.id] < 0 ? 'var(--accent-red)' : 'var(--text-secondary)') }}>
                                        {adjustments[goal.id] ? `${adjustments[goal.id] > 0 ? '+' : ''}${adjustments[goal.id]}€` : ''}
                                    </span>
                                </div>

                                <input
                                    type="range"
                                    min="-500"
                                    max="500"
                                    step="10"
                                    value={adjustments[goal.id] || 0}
                                    onChange={(e) => setAdjustments(prev => ({ ...prev, [goal.id]: parseFloat(e.target.value) }))}
                                    style={{ width: '100%', cursor: 'pointer' }}
                                />

                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    <input
                                        type="number"
                                        placeholder="Importo"
                                        value={adjustments[goal.id] || ''}
                                        onChange={(e) => setAdjustments(prev => ({ ...prev, [goal.id]: parseFloat(e.target.value) || 0 }))}
                                        style={{ flex: 1, height: '32px', fontSize: '0.85rem' }}
                                    />
                                    <button
                                        className="btn btn-primary"
                                        style={{ padding: '0 1rem', height: '32px', fontSize: '0.85rem' }}
                                        disabled={!adjustments[goal.id]}
                                        onClick={() => updateAmount(goal.id, goal.current_amount + (adjustments[goal.id] || 0))}
                                    >
                                        Applica
                                    </button>
                                </div>
                            </div>
                        </div>
                    );
                })}
                {goals.length === 0 && (
                    <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)', gridColumn: '1 / -1' }}>
                        Non hai ancora creato nessuna tasca salvadanaio. Comincia subito!
                    </div>
                )}
            </div>

            {/* Edit Modal */}
            {editingGoal && (
                <div style={{
                    position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
                    background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(8px)',
                    display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000
                }}>
                    <div className="glass-panel" style={{ width: '90%', maxWidth: '500px', padding: '2rem', position: 'relative' }}>
                        <button
                            onClick={() => setEditingGoal(null)}
                            style={{ position: 'absolute', top: '1rem', right: '1rem', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
                        >
                            <X size={20} />
                        </button>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.5rem' }}>
                            <Edit2 size={20} style={{ color: 'var(--accent-blue)' }} />
                            <h3 style={{ margin: 0 }}>Modifica Tasca</h3>
                        </div>

                        <form onSubmit={handleEditSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
                            <div>
                                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem' }}>Nome Obiettivo</label>
                                <input value={editingGoal.name} onChange={e => setEditingGoal({ ...editingGoal, name: e.target.value })} required />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                                <div>
                                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem' }}>Target (€)</label>
                                    <input type="number" value={editingGoal.target_amount} onChange={e => setEditingGoal({ ...editingGoal, target_amount: e.target.value })} required />
                                </div>
                                <div>
                                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem' }}>Contributo Mensile (€)</label>
                                    <input type="number" value={editingGoal.monthly_contribution} onChange={e => setEditingGoal({ ...editingGoal, monthly_contribution: e.target.value })} />
                                </div>
                            </div>
                            <div>
                                <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem' }}>Deadline (opzionale)</label>
                                <input type="date" value={editingGoal.deadline || ''} onChange={e => setEditingGoal({ ...editingGoal, deadline: e.target.value })} />
                            </div>
                            <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
                                <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>Salva Modifiche</button>
                                <button type="button" className="btn" style={{ flex: 1, background: 'rgba(255,255,255,0.05)' }} onClick={() => setEditingGoal(null)}>Annulla</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
