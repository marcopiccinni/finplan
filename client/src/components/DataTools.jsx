import React, { useState } from 'react';
import { Upload, Database, Download, FileDown } from 'lucide-react';

export default function DataTools() {
    const [file, setFile] = useState(null);
    const [deleteMonth, setDeleteMonth] = useState(new Date().toISOString().slice(0, 7));
    const [targetBalance, setTargetBalance] = useState('');
    const [result, setResult] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);

    const handleExport = (format) => {
        const link = document.createElement('a');
        link.href = `/api/export/${format}`;
        link.setAttribute('download', `finplan_export.${format}`);
        document.body.appendChild(link);
        link.click();
        link.remove();
    };

    const handleFileChange = (e) => setFile(e.target.files[0]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!file) return;
        setLoading(true);
        setError(null);
        setResult(null);

        const formData = new FormData();
        formData.append('file', file);
        formData.append('targetBalance', targetBalance);

        try {
            const res = await fetch('/api/import', { method: 'POST', body: formData });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Errore durante l\'import');
            setResult(data);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleDeleteMonth = async () => {
        if (!confirm(`Sei sicuro di voler eliminare TUTTE le transazioni di ${deleteMonth}?`)) return;
        setLoading(true);
        try {
            const res = await fetch(`/api/transactions/batch/month?month=${deleteMonth}`, { method: 'DELETE' });
            const data = await res.json();
            alert(`Eliminate ${data.deleted} transazioni.`);
        } catch (err) { alert(err.message); }
        finally { setLoading(false); }
    };

    const handleResetDB = async () => {
        if (!confirm("Eliminare TUTTE le transazioni?")) return;
        setLoading(true);
        try {
            await fetch('/api/reset', { method: 'POST' });
            alert("Database resettato.");
            setResult(null);
        } catch (err) { setError(err.message); }
        finally { setLoading(false); }
    };

    return (
        <div style={{ maxWidth: '800px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            <div className="glass-panel" style={{ padding: '2rem' }}>
                <h2 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Upload size={24} /> Importa Estratto Conto
                </h2>
                <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '1.5rem' }}>
                    <input type="file" accept=".xlsx, .xls" onChange={handleFileChange} required />
                    <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem' }}>Saldo Finale dopo il periodo del file (€)</label>
                        <input type="number" step="0.01" value={targetBalance} onChange={e => setTargetBalance(e.target.value)} placeholder="Esempio: 36500.00" />
                    </div>
                    <button type="submit" className="btn btn-primary" disabled={loading}>
                        {loading ? 'Elaborazione...' : 'Carica ed Elabora'}
                    </button>
                </form>

                {result && (
                    <div style={{ marginTop: '2rem', padding: '1.5rem', background: 'rgba(52, 211, 153, 0.05)', border: '1px solid var(--accent-green)', borderRadius: '12px' }}>
                        <h3 style={{ marginTop: 0, color: 'var(--accent-green)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            Riepilogo Importazione
                            <span style={{ fontSize: '0.75rem', fontWeight: 'normal', padding: '2px 10px', borderRadius: '999px', background: result.formatDetected === 'BPer' ? 'rgba(56,189,248,0.15)' : 'rgba(167,139,250,0.15)', color: result.formatDetected === 'BPer' ? 'var(--accent-blue)' : '#a78bfa', border: `1px solid ${result.formatDetected === 'BPer' ? 'var(--accent-blue)' : '#a78bfa'}` }}>
                                {result.formatDetected}
                            </span>
                        </h3>
                        <div style={{ display: 'grid', gap: '0.75rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                                <span>Transazioni importate:</span>
                                <span style={{ fontWeight: 'bold', color: 'var(--text-primary)' }}>{result.imported}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span>Saldo Iniziale (Pre-Import):</span>
                                <span style={{ fontWeight: 'bold' }}>€ {result.balanceAtStart.toFixed(2)}</span>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                <span>Flusso Netto del File:</span>
                                <span style={{ fontWeight: 'bold', color: result.fileDelta >= 0 ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                                    {result.fileDelta >= 0 ? '+' : ''} € {result.fileDelta.toFixed(2)}
                                </span>
                            </div>
                            <div style={{ height: '1px', background: 'rgba(255,255,255,0.1)' }}></div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.1rem' }}>
                                <span>Saldo Finale Calcolato:</span>
                                <span style={{ fontWeight: 'bold' }}>€ {result.projectedBalance.toFixed(2)}</span>
                            </div>

                            {result.targetBalance !== null && (
                                <>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                                        <span>Saldo Atteso (Target):</span>
                                        <span>€ {result.targetBalance.toFixed(2)}</span>
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', color: Math.abs(result.difference) < 0.01 ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                                        <span>Differenza/Delta:</span>
                                        <span style={{ fontWeight: 'bold' }}>€ {result.difference.toFixed(2)}</span>
                                    </div>
                                </>
                            )}
                        </div>
                        {result.autoCorrected && (
                            <div style={{ marginTop: '1rem', padding: '1rem', background: 'rgba(56, 189, 248, 0.1)', border: '1px solid var(--accent-blue)', borderRadius: '8px', fontSize: '0.875rem' }}>
                                <strong>Nota:</strong> Poiché il database era vuoto, è stata creata una transazione automatica di "Saldo Iniziale" per pareggiare il conto al valore target.
                            </div>
                        )}
                    </div>
                )}
            </div>

            <div className="glass-panel" style={{ padding: '2rem' }}>
                <h2 style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <FileDown size={24} /> Esporta Dati
                </h2>
                <p style={{ color: 'var(--text-secondary)', marginTop: 0, marginBottom: '1.5rem' }}>
                    CSV: movimenti per Excel. JSON: backup completo di tutte le tabelle (movimenti, categorie, regole, spese condivise...).
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
                    <button className="btn btn-primary" onClick={() => handleExport('csv')} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                        <Download size={20} /> Esporta CSV (Excel)
                    </button>
                    <button className="btn" onClick={() => handleExport('json')} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', background: 'rgba(255,255,255,0.1)', color: 'white' }}>
                        <Download size={20} /> Backup JSON completo
                    </button>
                </div>
            </div>

            <div className="glass-panel" style={{ padding: '2rem', borderTop: '4px solid var(--accent-red)' }}>
                <h2 style={{ color: 'var(--accent-red)', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Database size={24} /> Gestione Dati
                </h2>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                    {/* Delete by Period */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '1rem', alignItems: 'end' }}>
                        <div>
                            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Elimina Transazioni per Mese</label>
                            <input type="month" value={deleteMonth} onChange={e => setDeleteMonth(e.target.value)} />
                        </div>
                        <button onClick={handleDeleteMonth} className="btn btn-danger" style={{ height: '50px' }}>Elimina Mese</button>
                    </div>

                    <div style={{ height: '1px', background: 'rgba(255,255,255,0.1)' }}></div>

                    {/* Full Reset */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                            <h3 style={{ margin: 0 }}>Inizializza Database</h3>
                            <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Rimuove TUTTE le transazioni storico.</p>
                        </div>
                        <button onClick={handleResetDB} className="btn btn-danger" style={{ background: 'transparent', border: '1px solid var(--accent-red)', color: 'var(--accent-red)' }}>Reset Totale</button>
                    </div>
                </div>
            </div>
        </div>
    );
}
