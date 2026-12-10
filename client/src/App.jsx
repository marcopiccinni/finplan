import React, { useState } from 'react';
import { LayoutDashboard, TrendingUp, TrendingDown, PiggyBank, Calculator as CalculatorIcon, FileSpreadsheet, Settings as SettingsIcon, RefreshCcw, BarChart3, Menu, X, Users } from 'lucide-react';
import Overview from './components/Overview';
import Transactions from './components/Transactions';
import Savings from './components/Savings';
import Options from './components/Options';
import Calculator from './components/Calculator';
import DataTools from './components/DataTools';
import EstimatedExpenses from './components/EstimatedExpenses';
import RecurringExpenses from './components/RecurringExpenses';
import StatsPivot from './components/StatsPivot';
import SharedExpenses from './components/SharedExpenses';
import SplitDialog from './components/split/SplitDialog';

function App() {
    const [activeTab, setActiveTab] = useState('overview');
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const [ruleDraft, setRuleDraft] = useState(null);
    const [splitTxs, setSplitTxs] = useState(null);
    const [openSplitEvent, setOpenSplitEvent] = useState(null);

    const createRuleFromTransaction = (draft) => {
        setRuleDraft(draft);
        setActiveTab('options');
    };
    const [filters, setFilters] = useState({
        month: '',
        category: 'Tutte',
        subcategory: '',
        search: '',
        dateFrom: '',
        dateTo: '',
        name: '',
        description: '',
        amountMin: '',
        amountMax: ''
    });

    const navigateToTransactions = (direction, newFilters) => {
        setFilters(prev => ({
            ...prev,
            month: '',
            category: 'Tutte',
            subcategory: '',
            search: '',
            dateFrom: '',
            dateTo: '',
            name: '',
            description: '',
            amountMin: '',
            amountMax: '',
            ...newFilters
        }));
        setActiveTab(direction === 'IN' ? 'entrate' : 'uscite');
        setIsSidebarOpen(false); // Close sidebar on mobile after navigation
    };

    const menuItems = [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard },
        { id: 'stats', label: 'Statistiche', icon: BarChart3 },
        { id: 'entrate', label: 'Entrate', icon: TrendingUp },
        { id: 'uscite', label: 'Uscite', icon: TrendingDown },
        { id: 'dati', label: 'Import / Export', icon: FileSpreadsheet },
        { id: 'condivise', label: 'Spese Condivise', icon: Users },
        { id: 'calcolatore', label: 'Calcolatore', icon: CalculatorIcon },
        { id: 'salvadanaio', label: 'Salvadanaio', icon: PiggyBank },
        { id: 'ricorrenti', label: 'Spese Ricorrenti', icon: RefreshCcw },
        { id: 'stime', label: 'Stime (Future)', icon: TrendingUp },
        { id: 'options', label: 'Opzioni', icon: SettingsIcon },
    ];

    const toggleSidebar = () => setIsSidebarOpen(!isSidebarOpen);

    return (
        <div className={`layout ${isSidebarOpen ? 'sidebar-open' : ''}`}>
            {/* Mobile Header */}
            <div className="mobile-header">
                <button className="menu-toggle" onClick={toggleSidebar}>
                    <Menu size={24} />
                </button>
                <h1 className="mobile-logo">FinStats</h1>
            </div>

            {/* Sidebar Overlay */}
            {isSidebarOpen && <div className="sidebar-overlay" onClick={toggleSidebar} />}

            <div className={`sidebar ${isSidebarOpen ? 'open' : ''}`}>
                <div className="sidebar-header">
                    <h1 className="sidebar-logo">FinStats</h1>
                    <button className="sidebar-close" onClick={toggleSidebar}>
                        <X size={24} />
                    </button>
                </div>
                {menuItems.map(item => (
                    <div
                        key={item.id}
                        className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                        onClick={() => {
                            setActiveTab(item.id);
                            setIsSidebarOpen(false);
                        }}
                    >
                        <item.icon size={20} />
                        <span>{item.label}</span>
                    </div>
                ))}
            </div>

            <div className="main-content">
                <div className="bg-blob" />
                <div className="bg-blob-2" />

                {activeTab === 'overview' && <Overview onNavigate={navigateToTransactions} />}
                {activeTab === 'stats' && <StatsPivot onNavigate={navigateToTransactions} />}
                {activeTab === 'entrate' && (
                    <Transactions
                        direction="IN"
                        title="Gestione Entrate"
                        globalFilters={filters}
                        setGlobalFilters={setFilters}
                        onCreateRule={createRuleFromTransaction}
                        onSplit={setSplitTxs}
                    />
                )}
                {activeTab === 'uscite' && (
                    <Transactions
                        direction="OUT"
                        title="Gestione Uscite"
                        globalFilters={filters}
                        setGlobalFilters={setFilters}
                        onCreateRule={createRuleFromTransaction}
                        onSplit={setSplitTxs}
                    />
                )}
                {activeTab === 'dati' && <DataTools />}
                {activeTab === 'condivise' && <SharedExpenses openEventId={openSplitEvent} clearOpenEvent={() => setOpenSplitEvent(null)} />}
                {splitTxs && (
                    <SplitDialog
                        transactions={splitTxs}
                        onClose={() => setSplitTxs(null)}
                        onDone={(eventId) => { setSplitTxs(null); setOpenSplitEvent(eventId); setActiveTab('condivise'); }}
                    />
                )}
                {activeTab === 'calcolatore' && <Calculator />}
                {activeTab === 'salvadanaio' && <Savings />}
                {activeTab === 'ricorrenti' && <RecurringExpenses />}
                {activeTab === 'stime' && <EstimatedExpenses />}
                {activeTab === 'options' && <Options setGlobalFilters={setFilters} ruleDraft={ruleDraft} clearRuleDraft={() => setRuleDraft(null)} />}
            </div>
        </div>
    );
}

export default App;
