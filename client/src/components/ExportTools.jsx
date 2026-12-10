import React, { useState } from 'react';
import { Download, FileDown } from 'lucide-react';

export default function ExportTools() {
    const [loading, setLoading] = useState(false);

    const handleExport = (format) => {
        setLoading(true);
        // Direct download via window.location or fetch+blob
        // We will trigger a browser download
        const url = format === 'csv' ? '/api/export/csv' : '/api/export/json';

        // Create a temporary link to trigger download
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `export_finplan.${format}`);
        document.body.appendChild(link);
        link.click();
        link.parentNode.removeChild(link);
        setLoading(false);
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            <div className="glass-panel" style={{ padding: '2rem', maxWidth: '600px', margin: '0 auto', textAlign: 'center' }}>
                <h2 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                    <FileDown size={24} /> Esporta Dati
                </h2>
                <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>
                    Scarica una copia completa di tutte le tue transazioni per backup o analisi esterna.
                </p>

                <div style={{ display: 'grid', gap: '1rem' }}>
                    <button
                        className="btn btn-primary"
                        onClick={() => handleExport('csv')}
                        disabled={loading}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
                    >
                        <Download size={20} /> Esporta come CSV (Excel)
                    </button>

                    <button
                        className="btn"
                        onClick={() => handleExport('json')}
                        disabled={loading}
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', background: 'rgba(255,255,255,0.1)', color: 'white' }}
                    >
                        <Download size={20} /> Esporta come JSON (Backup)
                    </button>
                </div>
            </div>
        </div>
    );
}
