import React, { useState, useEffect } from 'react';
import { Save, Settings as SettingsIcon, Tag, List } from 'lucide-react';
import RulesManager, { api } from './RulesManager';
import CategoryRules from './CategoryRules';

export default function Options({ setGlobalFilters, ruleDraft, clearRuleDraft }) {
    const [settings, setSettings] = useState({ savings_goal: '500', large_expense_threshold: '2000' });
    const [categories, setCategories] = useState([]);
    const [rules, setRules] = useState([]);
    const [loading, setLoading] = useState(true);
    const [savedKey, setSavedKey] = useState(null);
    const [section, setSection] = useState('catrules');
    const [view, setView] = useState('category'); // 'category' | 'list'
    const [currentCat, setCurrentCat] = useState(null);
    const [draftTest, setDraftTest] = useState(null);
    const [focusRule, setFocusRule] = useState(null); // { id } from the test box

    const fetchData = async () => {
        try {
            const [s, c, r] = await Promise.all([api('/api/settings'), api('/api/categories'), api('/api/rules')]);
            setSettings(prev => ({ ...prev, ...s }));
            setCategories(c);
            setRules(r);
        } catch (err) {
            console.error('Error fetching data:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchData(); }, []);
    useEffect(() => { if (ruleDraft) { setSection('catrules'); setView('category'); } }, [ruleDraft]);

    const handleSaveSetting = async (key) => {
        try {
            await api('/api/settings', 'POST', { key, value: settings[key] ?? '' });
            setSavedKey(key);
            setTimeout(() => setSavedKey(null), 2000);
            fetchData();
        } catch (err) { alert(err.message); }
    };

    if (loading) return <div className="glass-panel" style={{ padding: '2rem' }}>Caricamento impostazioni...</div>;

    const settingRow = (key, label, help) => (
        <div className="stat-card" style={{ padding: '1.25rem', background: 'rgba(255,255,255,0.03)' }}>
            <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-secondary)', fontWeight: 500 }}>{label}</label>
            {help && <p style={{ margin: '0 0 0.75rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>{help}</p>}
            <div style={{ display: 'flex', gap: '1rem' }}>
                <input type="number" value={settings[key] ?? ''} onChange={e => setSettings({ ...settings, [key]: e.target.value })} style={{ flex: 1 }} />
                <button onClick={() => handleSaveSetting(key)} className="btn btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Save size={18} /> {savedKey === key ? 'Salvato!' : 'Salva'}
                </button>
            </div>
        </div>
    );

    const tabBtn = (id, label, Icon) => (
        <button key={id} onClick={() => setSection(id)} className={`btn ${section === id ? 'btn-primary' : ''}`}
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: section === id ? undefined : 'rgba(255,255,255,0.06)', color: section === id ? undefined : 'var(--text-primary)' }}>
            <Icon size={16} /> {label}
        </button>
    );

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', paddingBottom: '4rem' }}>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                {tabBtn('catrules', 'Categorie e regole', Tag)}
                {tabBtn('platform', 'Impostazioni', SettingsIcon)}
                {section === 'catrules' && (
                    <div className="tabs" style={{ marginLeft: 'auto' }}>
                        <button className={`tab ${view === 'category' ? 'active' : ''}`} onClick={() => setView('category')}><Tag size={14} /> Per categoria</button>
                        <button className={`tab ${view === 'list' ? 'active' : ''}`} onClick={() => setView('list')}><List size={14} /> Vista elenco</button>
                    </div>
                )}
            </div>

            {section === 'platform' && (
                <div className="glass-panel" style={{ padding: '2rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '2rem' }}>
                        <SettingsIcon size={24} style={{ color: 'var(--accent-blue)' }} />
                        <h2 style={{ margin: 0 }}>Impostazioni Piattaforma</h2>
                    </div>
                    <div style={{ maxWidth: '600px', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                        {settingRow('savings_goal', 'Obiettivo di Risparmio Mensile (€)')}
                        {settingRow('large_expense_threshold', 'Soglia spese straordinarie (€)', 'Le uscite pari o sopra questa cifra non entrano nella media delle spese "normali" della Overview.')}
                    </div>
                </div>
            )}

            {section === 'catrules' && view === 'category' && (
                <>
                    <CategoryRules categories={categories} rules={rules} onChange={fetchData} draft={ruleDraft} clearDraft={clearRuleDraft}
                        onDraftTest={setDraftTest} onSelectCategory={setCurrentCat} focusRule={focusRule} setGlobalFilters={setGlobalFilters} />
                    <RulesManager mode="tools" categories={categories} rules={rules} onChange={fetchData} currentCategory={currentCat} initialTest={draftTest}
                        onEditRule={(m) => { setFocusRule({ id: m.id }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
                </>
            )}

            {section === 'catrules' && view === 'list' && (
                <RulesManager categories={categories} rules={rules} onChange={fetchData} draft={ruleDraft} clearDraft={clearRuleDraft} />
            )}
        </div>
    );
}
