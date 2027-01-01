export type Currency = 'PKR' | 'USD' | 'EUR' | 'GBP' | 'AED' | 'SAR';
export type AccountType = 'bank' | 'cash' | 'jazzcash' | 'easypaisa' | 'card' | 'other';
export type TransactionType = 'income' | 'expense' | 'transfer';

export interface UserDTO { id: string; name: string; email: string; currency: Currency; }
export interface AccountDTO { id: string; name: string; type: AccountType; balance: number; currency: Currency; }
export interface TransactionDTO {
  id: string; type: TransactionType; amount: number; category: string;
  accountId: string; note?: string; date: string;
}
export interface BudgetDTO { id: string; category: string; limit: number; spent: number; period: 'monthly' | 'weekly'; }
export interface GoalDTO { id: string; name: string; target: number; saved: number; deadline?: string; }
export interface BillDTO { id: string; name: string; amount: number; dueDate: string; paid: boolean; recurring: boolean; }
