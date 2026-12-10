import React, { useState } from 'react';

export default function Calculator() {
    const [income, setIncome] = useState(2000);
    const [expenses, setExpenses] = useState(1200);
    const [years, setYears] = useState(5);

    const monthlySavings = income - expenses;
    const totalSavings = monthlySavings * 12 * years;

    return (
        <div className="glass-panel" style={{ padding: '2rem', maxWidth: '600px', margin: '0 auto' }}>
            <h2>Calcolatore Risparmi</h2>
            <div style={{ display: 'grid', gap: '1.5rem' }}>
                <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>Entrate Mensili (€)</label>
                    <input type="number" value={income} onChange={e => setIncome(Number(e.target.value))} />
                </div>
                <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>Spese Mensili (€)</label>
                    <input type="number" value={expenses} onChange={e => setExpenses(Number(e.target.value))} />
                </div>
                <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>Periodo (Anni)</label>
                    <input type="range" min="1" max="30" value={years} onChange={e => setYears(Number(e.target.value))} style={{ width: '100%' }} />
                    <div style={{ textAlign: 'right', marginTop: '0.5rem' }}>{years} Anni</div>
                </div>

                <div style={{ marginTop: '2rem', padding: '1.5rem', background: 'rgba(56, 189, 248, 0.1)', borderRadius: '12px', textAlign: 'center' }}>
                    <div style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>Risparmio Totale Stimato</div>
                    <div style={{ fontSize: '2.5rem', fontWeight: 'bold', color: 'var(--accent-blue)' }}>€ {totalSavings.toLocaleString()}</div>
                    <div style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginTop: '0.5rem' }}>
                        (€ {monthlySavings.toLocaleString()} / mese)
                    </div>
                </div>
            </div>
        </div>
    );
}
