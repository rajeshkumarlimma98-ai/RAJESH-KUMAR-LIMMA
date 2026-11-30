import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Boxes,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  LayoutDashboard,
  Package,
  Receipt,
  Search,
  ShieldCheck,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { apiFetch } from './utils/format.ts';
import { DashboardView } from './components/DashboardView.tsx';
import { ProductSearchView } from './components/ProductSearchView.tsx';
import { ProductMasterView } from './components/ProductMasterView.tsx';
import {
  ClosingStockView,
  LiquidationView,
  PrimaryBillingView,
  SecondarySalesView,
} from './components/LedgerViews.tsx';
import { OrdersView } from './components/OrdersView.tsx';
import { AgeingView } from './components/AgeingView.tsx';
import { PerformanceView } from './components/PerformanceView.tsx';
import { ImportView } from './components/ImportView.tsx';
import { BackupSecurityView, ReportsView } from './components/ReportsAndBackupView.tsx';
import type { DashboardResponse, Product, Stockist } from './types/pharma.ts';

type NavTab =
  | 'dashboard'
  | 'search'
  | 'products'
  | 'primary'
  | 'secondary'
  | 'liquidation'
  | 'closing'
  | 'orders'
  | 'ageing'
  | 'performance'
  | 'import'
  | 'reports'
  | 'backup';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard; section: string }> = [
  { id: 'dashboard', label: 'Main Dashboard', icon: LayoutDashboard, section: 'Overview' },
  { id: 'search', label: 'Product Search', icon: Search, section: 'Overview' },
  { id: 'products', label: 'Product Master', icon: Package, section: 'Operations' },
  { id: 'primary', label: 'Primary Billing', icon: Receipt, section: 'Operations' },
  { id: 'secondary', label: 'Secondary Sales', icon: TrendingUp, section: 'Operations' },
  { id: 'liquidation', label: 'Liquidation', icon: Activity, section: 'Operations' },
  { id: 'closing', label: 'Closing Stock', icon: Boxes, section: 'Operations' },
  { id: 'orders', label: 'Order Management', icon: ClipboardList, section: 'Operations' },
  { id: 'ageing', label: 'Stock Ageing Report', icon: Clock, section: 'Intelligence' },
  { id: 'performance', label: 'Fast & Slow Moving', icon: BarChart3, section: 'Intelligence' },
  { id: 'import', label: 'Physical Data Import', icon: Upload, section: 'System' },
  { id: 'reports', label: 'Monthly & Yearly Reports', icon: FileSpreadsheet, section: 'System' },
  { id: 'backup', label: 'Backup & Security', icon: ShieldCheck, section: 'System' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedStockistId, setSelectedStockistId] = useState<number | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [dashboardData, setDashboardData] = useState<DashboardResponse | null>(null);
  const [dashLoading, setDashLoading] = useState<boolean>(true);
  const [stockists, setStockists] = useState<Stockist[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [quickSearch, setQuickSearch] = useState<string>('');
  const [searchInitQuery, setSearchInitQuery] = useState<string>('PANTIN L');
  const [refreshTick, setRefreshTick] = useState<number>(0);

  const loadCoreData = useCallback(async () => {
    setDashLoading(true);
    try {
      const qs = new URLSearchParams({
        stockistId: selectedStockistId ? String(selectedStockistId) : 'ALL',
        month: selectedMonth,
      });
      const [dash, prodList] = await Promise.all([
        apiFetch<DashboardResponse>(`/api/dashboard?${qs.toString()}`),
        apiFetch<Product[]>('/api/products'),
      ]);
      setDashboardData(dash);
      setStockists(dash.stockists);
      setProducts(prodList);
    } catch {
      // handled cleanly by view states
    } finally {
      setDashLoading(false);
    }
  }, [selectedStockistId, selectedMonth, refreshTick]);

  useEffect(() => {
    loadCoreData();
  }, [loadCoreData]);

  const handleDataChanged = () => {
    setRefreshTick((t) => t + 1);
  };

  const handleNavigate = (tab: string, payload?: { productQuery?: string }) => {
    if (payload?.productQuery) {
      setSearchInitQuery(payload.productQuery);
    }
    setActiveTab(tab as NavTab);
  };

  const handleQuickSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickSearch.trim()) return;
    setSearchInitQuery(quickSearch.trim());
    setActiveTab('search');
  };

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];
  const availableMonths = dashboardData?.available_months ?? [];
  const sections = ['Overview', 'Operations', 'Intelligence', 'System'];

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Left Desktop Navigation Sidebar */}
      <aside className="w-64 shrink-0 bg-slate-900 text-slate-200 flex flex-col border-r border-slate-800 no-print">
        <div className="px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
              <rect x="2" y="2" width="20" height="20" rx="4" fill="#0F766E" />
              <path d="M12 7V17M7 12H17" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white leading-tight truncate">Pharma BI Manager</div>
              <div className="text-[11px] text-slate-400 truncate">4 Stockists · INR (₹)</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {sections.map((section) => (
            <div key={section}>
              <div className="px-2.5 mb-1.5 text-[11px] font-semibold text-slate-400 tracking-wide">
                {section}
              </div>
              <div className="space-y-0.5">
                {NAV_ITEMS.filter((item) => item.section === section).map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-teal-700 text-white font-semibold'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="px-4 py-3 border-t border-slate-800 text-[11px] text-slate-400">
          SQLite Offline Storage Active
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on Left, Quick Search + Primary Action on Right */}
        <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8 shrink-0 no-print">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="font-semibold text-slate-500 whitespace-nowrap shrink-0">
              {activeNavMeta.section}
            </span>
            <span className="text-slate-300">/</span>
            <h1 className="font-bold text-slate-900 truncate whitespace-nowrap">{activeNavMeta.label}</h1>
          </div>

          <form onSubmit={handleQuickSearchSubmit} className="hidden md:flex items-center flex-1 max-w-md">
            <div className="relative w-full">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={quickSearch}
                onChange={(e) => setQuickSearch(e.target.value)}
                placeholder="Quick search product (e.g. PANTIN L) & press Enter..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </form>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setActiveTab('import')}
              className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Import Records
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Viewport */}
        <main className="flex-1 overflow-y-auto p-6">
          <div className="max-w-[1440px] mx-auto">
            {activeTab === 'dashboard' && (
              <DashboardView
                data={dashboardData}
                loading={dashLoading}
                selectedStockistId={selectedStockistId}
                selectedMonth={selectedMonth}
                onSelectStockist={setSelectedStockistId}
                onSelectMonth={setSelectedMonth}
                onNavigate={handleNavigate}
              />
            )}

            {activeTab === 'search' && (
              <ProductSearchView initialQuery={searchInitQuery} availableMonths={availableMonths} />
            )}

            {activeTab === 'products' && <ProductMasterView onDataChanged={handleDataChanged} />}

            {activeTab === 'primary' && (
              <PrimaryBillingView
                stockists={stockists}
                products={products}
                availableMonths={availableMonths}
                onDataChanged={handleDataChanged}
              />
            )}

            {activeTab === 'secondary' && (
              <SecondarySalesView
                stockists={stockists}
                products={products}
                availableMonths={availableMonths}
                onDataChanged={handleDataChanged}
              />
            )}

            {activeTab === 'liquidation' && (
              <LiquidationView
                stockists={stockists}
                products={products}
                availableMonths={availableMonths}
                onDataChanged={handleDataChanged}
              />
            )}

            {activeTab === 'closing' && (
              <ClosingStockView
                stockists={stockists}
                products={products}
                availableMonths={availableMonths}
                onDataChanged={handleDataChanged}
              />
            )}

            {activeTab === 'orders' && (
              <OrdersView stockists={stockists} products={products} onDataChanged={handleDataChanged} />
            )}

            {activeTab === 'ageing' && <AgeingView stockists={stockists} products={products} />}

            {activeTab === 'performance' && (
              <PerformanceView stockists={stockists} availableMonths={availableMonths} />
            )}

            {activeTab === 'import' && (
              <ImportView stockists={stockists} products={products} onDataChanged={handleDataChanged} />
            )}

            {activeTab === 'reports' && (
              <ReportsView stockists={stockists} products={products} availableMonths={availableMonths} />
            )}

            {activeTab === 'backup' && <BackupSecurityView onDataChanged={handleDataChanged} />}
          </div>
        </main>
      </div>
    </div>
  );
}
