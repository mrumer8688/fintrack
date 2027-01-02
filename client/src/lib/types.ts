export interface Account { id: string; name: string; type: string; balance: number; currency: string; color: string; }
export interface Category { id: string; name: string; kind: 'income' | 'expense' | string; color: string; isDefault: boolean; icon?: string; isCustom?: boolean; }
export interface Transaction {
  id: string; type: 'income' | 'expense' | 'transfer' | string; amount: number; category: string;
  accountId: string; accountName: string; toAccountId?: string | null; toAccountName?: string | null;
  note?: string; merchant?: string; date: string; hasReceipt?: boolean; tags?: string[];
}
export interface Budget { id: string; category: string; limit: number; period: string; spent: number; remaining: number; percent: number; status: string; }
export interface Goal { id: string; name: string; target: number; saved: number; deadline?: string | null; color: string; percent: number; remaining: number; }
export interface Bill { id: string; name: string; amount: number; dueDate: string; paid: boolean; recurring: boolean; category: string; status: string; paidAt?: string | null; }
export interface HealthComponent { score: number; detail: string; }
export interface Health {
  score: number | null; state: string; label: string;
  components: { savingsRate: HealthComponent; budgetControl: HealthComponent; billsOnTime: HealthComponent; impulseSpending: HealthComponent; };
}
export interface Settings {
  name: string; email: string; currency: string; theme: 'light' | 'dark' | string;
  notifications: { billReminders: boolean; budgetAlerts: boolean; weeklySummary: boolean; };
}
export interface PeriodInfo { id: string; label: string; from: string; to: string; seriesMonths: number; }
export interface DashboardData {
  period?: PeriodInfo;
  totalBalance: number;
  month: { income: number; expenses: number; saved: number };
  accounts: Account[]; recentTransactions: Transaction[];
  budget: { limit: number; spent: number; remaining: number; percent: number; status?: string } | null;
  goals: Goal[]; upcomingBills: Bill[]; health: Health;
  categoryBreakdown: { category: string; amount: number; percent: number; color: string }[];
  // Combined payload: chart series, heatmap and insight cards ride
  // along with the dashboard call (no separate reports/insights calls).
  series?: { month: string; label: string; income: number; expenses: number; saved: number }[];
  heatmap?: { date: string; total: number }[];
  insights?: { title: string; body: string; tone: string }[];
}
export interface ReportsData {
  period?: PeriodInfo | null;
  series: { month: string; label: string; income: number; expenses: number; saved: number }[];
  categories: { category: string; amount: number; percent: number }[];
  topMerchants: { name: string; amount: number; count: number }[];
  totals: { income: number; expenses: number; saved: number };
}
export interface InsightsData {
  health: Health; heatmap: { date: string; total: number }[];
  insights: { title: string; body: string; tone: string }[];
  totals: { income: number; expenses: number; saved: number };
}
export const PALETTE = ['#e85d04', '#faa307', '#2fbf9b', '#4361ee', '#9b5de5', '#e64980', '#00b4d8', '#f48c06', '#06d6a0', '#d6336c'];
export const ACCOUNT_TYPES = [['bank','Bank'],['cash','Cash'],['jazzcash','JazzCash'],['easypaisa','EasyPaisa'],['card','Card'],['other','Other']] as const;
export const accountTypeLabel = (t: string) => ACCOUNT_TYPES.find(([v]) => v === t)?.[1] ?? t;
export const CURRENCIES = ['PKR', 'USD', 'EUR', 'GBP', 'AED', 'SAR'];

export interface RecurringRule {
  id: string; title: string; type: 'income' | 'expense' | string; amount: number;
  category: string; accountId: string; accountName: string;
  frequency: 'weekly' | 'monthly' | string; startDate: string; nextDue: string;
  lastGenerated?: string | null; active: boolean; note?: string; tags?: string[];
}
