import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Lock,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { tripRepository } from '../services/tripRepository';
import type {
  CurrencyCode,
  ExpenseCategory,
  ExpenseScope,
  Trip,
  TripCrewMember,
  TripExpense,
} from '../types/trip';
import { getCrewIdentityColor } from '../utils/crewColors';
import {
  convertMinorCurrency,
  formatMinorCurrency,
  formatMultiCurrencyTotals,
} from '../utils/currency';
import { ExpenseFormSheet } from './ExpenseFormSheet';
import { SettlementScreen } from './SettlementScreen';

type PrimarySpendingTab = 'expenses' | 'settlements';
type SpendingTab = 'group' | 'my';
type CategoryFilter = 'All' | ExpenseCategory;
type CurrencyDisplayMode = 'original' | 'converted';

const FILTER_CATEGORIES: CategoryFilter[] = [
  'All',
  'Stay',
  'Food',
  'Transport',
  'Activities',
  'Shopping',
  'Lend',
  'Other',
];

const CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'JPY', 'SGD'];

function formatExpenseDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const dateStr = d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  });
  const timeStr = d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${dateStr}, ${timeStr}`;
}

interface SpendingScreenProps {
  trip: Trip;
  isExiting: boolean;
  initialOpenAdd?: boolean;
  initialPrimaryTab?: PrimarySpendingTab;
  onBackToTrip: () => void;
  onTripClosed?: () => void;
}

export function SpendingScreen({
  trip,
  isExiting,
  initialOpenAdd = false,
  initialPrimaryTab = 'expenses',
  onBackToTrip,
  onTripClosed,
}: SpendingScreenProps) {
  const viewerId = tripRepository.getCurrentViewerId();
  const isAdmin = trip.adminUsername === viewerId;
  const baseCurrency = trip.baseCurrency ?? 'INR';

  const [primaryTab, setPrimaryTab] = useState<PrimarySpendingTab>(initialPrimaryTab);
  const [activeTab, setActiveTab] = useState<SpendingTab>('group');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('All');
  const [ledgerCollapsed, setLedgerCollapsed] = useState(false);

  // Two currency viewing modes: 'original' (as added) vs 'converted' (all in 1 currency)
  const [displayMode, setDisplayMode] = useState<CurrencyDisplayMode>('original');
  const [targetCurrency, setTargetCurrency] = useState<CurrencyCode>(baseCurrency);

  const [crew, setCrew] = useState<TripCrewMember[]>(() =>
    tripRepository.getCrew(trip.id)
  );
  const [groupExpenses, setGroupExpenses] = useState<TripExpense[]>(() =>
    tripRepository.getGroupExpenses(trip.id)
  );
  const [personalExpenses, setPersonalExpenses] = useState<TripExpense[]>(() =>
    tripRepository.getPersonalExpenses(trip.id, viewerId)
  );

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showGroupBreakdown, setShowGroupBreakdown] = useState(false);

  const [sheetOpen, setSheetOpen] = useState(initialOpenAdd);
  const [sheetScope, setSheetScope] = useState<ExpenseScope>('group');
  const [editingExpense, setEditingExpense] = useState<TripExpense | null>(null);

  function reloadData() {
    setCrew(tripRepository.getCrew(trip.id));
    setGroupExpenses(tripRepository.getGroupExpenses(trip.id));
    setPersonalExpenses(tripRepository.getPersonalExpenses(trip.id, viewerId));
  }

  useEffect(() => {
    reloadData();
    setExpandedIds({});
    setConfirmDeleteId(null);
  }, [trip.id, viewerId]);

  useEffect(() => {
    if (initialOpenAdd) {
      setEditingExpense(null);
      setSheetScope('group');
      setSheetOpen(true);
    }
  }, [initialOpenAdd]);

  const currentTheme = tripRepository.getTheme();

  function getMemberColor(memberId?: string, memberName?: string): string | undefined {
    const m =
      (memberId ? crew.find((c) => c.id === memberId) : undefined) ??
      (memberName ? crew.find((c) => c.name === memberName) : undefined);
    return m ? getCrewIdentityColor(m.colorIndex, currentTheme) : undefined;
  }

  const myCrewMember = useMemo(
    () => tripRepository.findCrewMemberForViewer(crew, viewerId),
    [crew, viewerId]
  );

  function formatAmountForView(amountMinor: number, expCurrency: CurrencyCode): string {
    if (displayMode === 'converted') {
      const converted = convertMinorCurrency(amountMinor, expCurrency, targetCurrency);
      return formatMinorCurrency(converted, targetCurrency);
    }
    return formatMinorCurrency(amountMinor, expCurrency);
  }

  function sumExpensesLabel(items: Array<{ amountMinor: number; currency: CurrencyCode }>): string {
    if (displayMode === 'converted') {
      const sum = items.reduce(
        (acc, it) => acc + convertMinorCurrency(it.amountMinor, it.currency, targetCurrency),
        0
      );
      return formatMinorCurrency(sum, targetCurrency);
    }
    if (items.length === 0) return formatMinorCurrency(0, baseCurrency);
    const byCur: Partial<Record<CurrencyCode, number>> = {};
    for (const it of items) {
      byCur[it.currency] = (byCur[it.currency] ?? 0) + it.amountMinor;
    }
    return formatMultiCurrencyTotals(byCur);
  }

  const filteredGroupExpenses = useMemo(() => {
    const list =
      categoryFilter === 'All'
        ? groupExpenses
        : groupExpenses.filter((e) => e.category === categoryFilter);
    return [...list].sort(
      (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
    );
  }, [groupExpenses, categoryFilter]);

  function groupItemsByDestination<T>(
    items: T[],
    getExp: (item: T) => TripExpense
  ): Array<{ label: string; items: T[] }> {
    const routeOrder = [
      trip.startLocation,
      ...(trip.stops ?? []).map((s) => s.name),
      trip.endLocation,
    ].map((n) => n.trim().toLowerCase());

    const map = new Map<string, { label: string; items: T[]; earliestMs: number }>();
    for (const item of items) {
      const exp = getExp(item);
      const rawLabel = exp.stopName?.trim() || 'General trip expenses';
      const key = rawLabel.toLowerCase();
      const ms = new Date(exp.occurredAt).getTime();
      const existing = map.get(key);
      if (existing) {
        existing.items.push(item);
        if (!Number.isNaN(ms) && ms < existing.earliestMs) existing.earliestMs = ms;
      } else {
        map.set(key, {
          label: rawLabel,
          items: [item],
          earliestMs: Number.isNaN(ms) ? Number.MAX_SAFE_INTEGER : ms,
        });
      }
    }

    const groups = Array.from(map.entries()).map(([key, g]) => {
      g.items.sort(
        (a, b) =>
          new Date(getExp(a).occurredAt).getTime() -
          new Date(getExp(b).occurredAt).getTime()
      );
      const routeIdx = routeOrder.indexOf(key);
      return { key, ...g, routeIdx };
    });

    groups.sort((a, b) => {
      if (a.routeIdx !== -1 && b.routeIdx !== -1) return a.routeIdx - b.routeIdx;
      if (a.routeIdx !== -1) return -1;
      if (b.routeIdx !== -1) return 1;
      if (a.key === 'general trip expenses') return 1;
      if (b.key === 'general trip expenses') return -1;
      return a.earliestMs - b.earliestMs;
    });

    return groups.map(({ label, items: groupItems }) => ({ label, items: groupItems }));
  }

  const groupTotalLabel = useMemo(
    () =>
      sumExpensesLabel(
        filteredGroupExpenses.map((e) => ({
          amountMinor: e.amountMinor,
          currency: e.currency ?? baseCurrency,
        }))
      ),
    [filteredGroupExpenses, displayMode, targetCurrency, baseCurrency]
  );

  const filteredPersonalExpenses = useMemo(() => {
    if (categoryFilter === 'All') return personalExpenses;
    return personalExpenses.filter((e) => e.category === categoryFilter);
  }, [personalExpenses, categoryFilter]);

  const myGroupShareRows = useMemo(() => {
    if (!myCrewMember) return [];
    const rows: Array<{
      expense: TripExpense;
      myShareMinor: number;
      currency: CurrencyCode;
    }> = [];
    for (const exp of filteredGroupExpenses) {
      if (exp.category === 'Lend') continue;
      const share = exp.shares?.find(
        (s) => s.memberId === myCrewMember.id && s.included
      );
      if (share && share.amountMinor > 0) {
        rows.push({
          expense: exp,
          myShareMinor: share.amountMinor,
          currency: exp.currency ?? baseCurrency,
        });
      }
    }
    return rows;
  }, [filteredGroupExpenses, myCrewMember, baseCurrency]);

  const myLendRows = useMemo(() => {
    if (!myCrewMember) return [];
    const rows: Array<{
      expense: TripExpense;
      role: 'lent' | 'borrowed';
      otherName: string;
      amountMinor: number;
      currency: CurrencyCode;
    }> = [];
    for (const exp of filteredGroupExpenses) {
      if (exp.category !== 'Lend' || !exp.lendDetails) continue;
      const { fromMemberId, fromMemberName, toMemberId, toMemberName } = exp.lendDetails;
      if (fromMemberId === toMemberId) continue;
      if (fromMemberId === myCrewMember.id) {
        rows.push({
          expense: exp,
          role: 'lent',
          otherName: toMemberName,
          amountMinor: exp.amountMinor,
          currency: exp.currency ?? baseCurrency,
        });
      } else if (toMemberId === myCrewMember.id) {
        rows.push({
          expense: exp,
          role: 'borrowed',
          otherName: fromMemberName,
          amountMinor: exp.amountMinor,
          currency: exp.currency ?? baseCurrency,
        });
      }
    }
    return rows;
  }, [filteredGroupExpenses, myCrewMember, baseCurrency]);

  const myLentLabel = useMemo(
    () =>
      sumExpensesLabel(
        myLendRows
          .filter((r) => r.role === 'lent')
          .map((r) => ({ amountMinor: r.amountMinor, currency: r.currency }))
      ),
    [myLendRows, displayMode, targetCurrency, baseCurrency]
  );

  const myBorrowedLabel = useMemo(
    () =>
      sumExpensesLabel(
        myLendRows
          .filter((r) => r.role === 'borrowed')
          .map((r) => ({ amountMinor: r.amountMinor, currency: r.currency }))
      ),
    [myLendRows, displayMode, targetCurrency, baseCurrency]
  );

  const myGroupShareLabel = useMemo(
    () =>
      sumExpensesLabel(
        myGroupShareRows.map((r) => ({
          amountMinor: r.myShareMinor,
          currency: r.currency,
        }))
      ),
    [myGroupShareRows, displayMode, targetCurrency, baseCurrency]
  );

  const myPersonalLabel = useMemo(
    () =>
      sumExpensesLabel(
        filteredPersonalExpenses.map((e) => ({
          amountMinor: e.amountMinor,
          currency: e.currency ?? baseCurrency,
        }))
      ),
    [filteredPersonalExpenses, displayMode, targetCurrency, baseCurrency]
  );

  const myGrandTotalLabel = useMemo(
    () =>
      sumExpensesLabel([
        ...myGroupShareRows.map((r) => ({
          amountMinor: r.myShareMinor,
          currency: r.currency,
        })),
        ...filteredPersonalExpenses.map((e) => ({
          amountMinor: e.amountMinor,
          currency: e.currency ?? baseCurrency,
        })),
      ]),
    [myGroupShareRows, filteredPersonalExpenses, displayMode, targetCurrency, baseCurrency]
  );

  const myCombinedRows = useMemo(() => {
    const list: Array<
      | { kind: 'group-share'; expense: TripExpense; amountMinor: number; occurredAt: string }
      | {
          kind: 'lend';
          expense: TripExpense;
          role: 'lent' | 'borrowed';
          otherName: string;
          amountMinor: number;
          occurredAt: string;
        }
      | { kind: 'private'; expense: TripExpense; amountMinor: number; occurredAt: string }
    > = [
      ...myGroupShareRows.map((r) => ({
        kind: 'group-share' as const,
        expense: r.expense,
        amountMinor: r.myShareMinor,
        occurredAt: r.expense.occurredAt,
      })),
      ...myLendRows.map((r) => ({
        kind: 'lend' as const,
        expense: r.expense,
        role: r.role,
        otherName: r.otherName,
        amountMinor: r.amountMinor,
        occurredAt: r.expense.occurredAt,
      })),
      ...filteredPersonalExpenses.map((e) => ({
        kind: 'private' as const,
        expense: e,
        amountMinor: e.amountMinor,
        occurredAt: e.occurredAt,
      })),
    ];
    return list.sort(
      (a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime()
    );
  }, [myGroupShareRows, myLendRows, filteredPersonalExpenses]);

  const groupedGroupExpenses = useMemo(
    () => groupItemsByDestination(filteredGroupExpenses, (e) => e),
    [filteredGroupExpenses, trip.startLocation, trip.stops, trip.endLocation]
  );

  const groupedMyRows = useMemo(
    () => groupItemsByDestination(myCombinedRows, (r) => r.expense),
    [myCombinedRows, trip.startLocation, trip.stops, trip.endLocation]
  );

  const memberBreakdowns = useMemo(() => {
    return crew.map((member) => {
      const items: Array<{ amountMinor: number; currency: CurrencyCode }> = [];
      for (const exp of filteredGroupExpenses) {
        if (exp.category === 'Lend') continue;
        const share = exp.shares?.find(
          (s) => s.memberId === member.id && s.included
        );
        if (share && share.amountMinor > 0) {
          items.push({
            amountMinor: share.amountMinor,
            currency: exp.currency ?? baseCurrency,
          });
        }
      }
      const isMe = myCrewMember?.id === member.id;
      return { member, totalLabel: sumExpensesLabel(items), isMe };
    });
  }, [crew, filteredGroupExpenses, myCrewMember, displayMode, targetCurrency, baseCurrency]);

  function openNewExpense() {
    setEditingExpense(null);
    setSheetScope(activeTab === 'my' ? 'personal' : 'group');
    setSheetOpen(true);
  }

  function openEditExpense(exp: TripExpense) {
    setEditingExpense(exp);
    setSheetScope(exp.scope);
    setSheetOpen(true);
  }

  function toggleExpanded(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
    setConfirmDeleteId(null);
  }

  function jumpToGroupBill(expenseId: string) {
    setActiveTab('group');
    setLedgerCollapsed(false);
    setExpandedIds((prev) => ({ ...prev, [expenseId]: true }));
  }

  const totalLabelPrefix = categoryFilter === 'All' ? 'Group' : categoryFilter;
  const myTotalLabelPrefix = categoryFilter === 'All' ? 'My' : `${categoryFilter} my`;

  return (
    <section
      className={`screen-panel spending-screen ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label="Spending"
      style={{ paddingBottom: '120px' }}
    >
      <div className="subscreen-topbar">
        <button type="button" className="back-btn" onClick={onBackToTrip}>
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>
        <span className="preview-badge">
          {trip.name} · {baseCurrency}
          {trip.status === 'completed' ? ' · Closed' : ''}
        </span>
      </div>

      <h1 className="page-title-serif" style={{ margin: '0 0 10px' }}>
        Spending
      </h1>

      {/* Primary Segmented Tabs: EXPENSES | SETTLEMENTS */}
      <div className="spending-seg-bar" role="tablist" aria-label="Spending sections">
        <button
          type="button"
          role="tab"
          aria-selected={primaryTab === 'expenses'}
          className={`spending-seg-btn ${primaryTab === 'expenses' ? 'spending-seg-btn--active' : ''}`}
          onClick={() => setPrimaryTab('expenses')}
        >
          Expenses
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={primaryTab === 'settlements'}
          className={`spending-seg-btn ${primaryTab === 'settlements' ? 'spending-seg-btn--active' : ''}`}
          onClick={() => setPrimaryTab('settlements')}
        >
          Settlements
        </button>
      </div>

      {primaryTab === 'settlements' ? (
        <SettlementScreen
          trip={trip}
          isExiting={false}
          embedded
          onBackToTrip={() => setPrimaryTab('expenses')}
          onOpenSpendingBill={() => setPrimaryTab('expenses')}
          onTripClosed={onTripClosed}
        />
      ) : (
      <>
      {/* Two Tabs: Group Expense & My Expense */}
      <div className="spending-tabs" role="tablist" aria-label="Expense views">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'group'}
          className={`spending-tab-btn ${activeTab === 'group' ? 'spending-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('group')}
        >
          Group Expense
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'my'}
          className={`spending-tab-btn ${activeTab === 'my' ? 'spending-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('my')}
        >
          My Expense
        </button>
      </div>

      {/* Collapsible Ledger Heading + Category Selector */}
      <div className="ledger-toolbar">
        <button
          type="button"
          className="ledger-collapse-btn"
          onClick={() => setLedgerCollapsed((c) => !c)}
          aria-expanded={!ledgerCollapsed}
        >
          <span>{activeTab === 'group' ? 'Group Expenses' : 'My Expenses'}</span>
          {ledgerCollapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
        </button>

        <select
          aria-label="Filter by category"
          className="category-select"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as CategoryFilter)}
        >
          {FILTER_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
      </div>

      {/* Currency Display Mode Switcher */}
      <div className="currency-view-bar" aria-label="Currency display mode">
        <div className="mini-segment" role="group" aria-label="Currency mode">
          <button
            type="button"
            className={`mini-seg-btn ${displayMode === 'original' ? 'mini-seg-btn--active' : ''}`}
            onClick={() => setDisplayMode('original')}
          >
            As added
          </button>
          <button
            type="button"
            className={`mini-seg-btn ${displayMode === 'converted' ? 'mini-seg-btn--active' : ''}`}
            onClick={() => setDisplayMode('converted')}
          >
            Convert all
          </button>
        </div>

        {displayMode === 'converted' && (
          <select
            aria-label="Convert all expenses to currency"
            className="category-select"
            style={{ minHeight: '32px', padding: '4px 10px', fontSize: '12.5px' }}
            value={targetCurrency}
            onChange={(e) => setTargetCurrency(e.target.value as CurrencyCode)}
          >
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Tab Summary Header */}
      {activeTab === 'group' ? (
        <div className="ledger-summary-strip">
          <span>
            {filteredGroupExpenses.length}{' '}
            {filteredGroupExpenses.length === 1 ? 'entry' : 'entries'}
          </span>
          <span className="tabular-nums" style={{ fontWeight: 700 }}>
            {totalLabelPrefix} total: {groupTotalLabel}
          </span>
        </div>
      ) : (
        <>
          <div className="my-totals-grid">
            <div className="my-total-box">
              <span className="my-total-label">My group share</span>
              <strong className="my-total-val tabular-nums">{myGroupShareLabel}</strong>
            </div>
            <div className="my-total-box">
              <span className="my-total-label">My personal spending</span>
              <strong className="my-total-val tabular-nums">{myPersonalLabel}</strong>
            </div>
            <div className="my-total-box my-total-box--highlight">
              <span className="my-total-label">{myTotalLabelPrefix} total</span>
              <strong className="my-total-val tabular-nums">{myGrandTotalLabel}</strong>
            </div>
          </div>
          {myLendRows.length > 0 && (
            <div
              className="ledger-summary-strip"
              style={{ marginTop: '-4px', marginBottom: '10px', fontSize: '12.5px' }}
            >
              <span className="lend-text-green tabular-nums" style={{ fontWeight: 700 }}>
                Lent: +{myLentLabel}
              </span>
              <span className="lend-text-red tabular-nums" style={{ fontWeight: 700 }}>
                Borrowed: -{myBorrowedLabel}
              </span>
            </div>
          )}
        </>
      )}

      {/* Ledger Rows */}
      {!ledgerCollapsed && (
        <div className="ledger-scroll-area">
          {activeTab === 'group' ? (
            <>
              {filteredGroupExpenses.length === 0 ? (
                <div className="form-card" style={{ textAlign: 'center', padding: '24px 16px' }}>
                  <p style={{ margin: 0, fontSize: '14px', color: 'var(--ink-muted)' }}>
                    No {categoryFilter === 'All' ? 'group' : categoryFilter.toLowerCase()} expenses yet.
                  </p>
                </div>
              ) : (
                <div className="expense-dest-groups">
                  {groupedGroupExpenses.map((group) => (
                    <div key={`gdest-${group.label}`} className="expense-dest-group">
                      <div className="expense-dest-heading">
                        <MapPin size={13} color="var(--accent)" />
                        <span>{group.label}</span>
                        <span className="expense-dest-count">{group.items.length}</span>
                      </div>
                      <div className="expense-list">
                        {group.items.map((exp) => {
                    const expCurrency = exp.currency ?? baseCurrency;
                    const isExpanded = Boolean(expandedIds[exp.id]);
                    const includedCount = exp.shares?.filter((s) => s.included).length ?? 0;
                    const splitLabel =
                      exp.splitMode === 'exact'
                        ? `Exact split among ${includedCount}`
                        : `Equal split among ${includedCount}`;
                    const canDirectDelete = isAdmin;
                    const isCreator = exp.ownerId === viewerId;
                    const hasPendingDelete = exp.deletionRequest?.status === 'pending';

                    return (
                      <article key={exp.id} className="expense-card">
                        <div className="expense-card-top">
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div className="expense-meta-line">
                              <span className="expense-cat-tag">{exp.category}</span>
                              <span>· {formatExpenseDateTime(exp.occurredAt)}</span>
                              {exp.upfrontFixed && (
                                <span className="upfront-tag">· Upfront booking</span>
                              )}
                              {exp.stopName && <span>· {exp.stopName}</span>}
                            </div>
                            <h3 className="expense-title">{exp.title}</h3>
                            {exp.category === 'Lend' && exp.lendDetails ? (
                              <div className="expense-sub-line">
                                <span className="lend-text-red" style={{ fontWeight: 600 }}>
                                  {exp.lendDetails.toMemberName} owes{' '}
                                  {formatAmountForView(exp.amountMinor, expCurrency)}
                                </span>{' '}
                                to{' '}
                                <span className="lend-text-green" style={{ fontWeight: 600 }}>
                                  {exp.lendDetails.fromMemberName}
                                </span>{' '}
                                · Confirmed by both
                              </div>
                            ) : (
                              <div className="expense-sub-line">
                                Paid by <strong>{exp.payerName}</strong>
                                {exp.payerMode === 'multiple' ? ' (multiple)' : ''} · {splitLabel}
                              </div>
                            )}
                            {hasPendingDelete && (
                              <div className="pending-delete-tag">
                                Removal requested by @{exp.deletionRequest?.requestedBy} · Pending
                                Admin approval
                              </div>
                            )}
                          </div>

                          <div className="expense-right-col">
                            <div className="expense-amount tabular-nums">
                              {formatAmountForView(exp.amountMinor, expCurrency)}
                            </div>
                            <button
                              type="button"
                              className="view-split-btn"
                              onClick={() => toggleExpanded(exp.id)}
                              aria-expanded={isExpanded}
                            >
                              <span>{isExpanded ? 'Hide split' : 'View split'}</span>
                              {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="expense-split-panel">
                            {exp.note && (
                              <div className="expense-note-text">Note: {exp.note}</div>
                            )}

                            {exp.payerMode === 'multiple' && exp.payers && exp.payers.length > 0 && (
                              <div className="expense-note-text">
                                Paid:{' '}
                                {exp.payers
                                  .map(
                                    (p) =>
                                      `${p.memberName} (${formatAmountForView(
                                        p.amountMinor,
                                        expCurrency
                                      )})`
                                  )
                                  .join(', ')}
                              </div>
                            )}

                            <div className="split-shares-grid">
                              {exp.category === 'Lend' && exp.lendDetails ? (
                                <>
                                  <div className="split-share-pill">
                                    <span className="lend-text-green" style={{ fontWeight: 600 }}>
                                      {exp.lendDetails.fromMemberName} · Lent
                                    </span>
                                    <span
                                      className="tabular-nums lend-text-green"
                                      style={{ fontWeight: 700 }}
                                    >
                                      +{formatAmountForView(exp.amountMinor, expCurrency)}
                                    </span>
                                  </div>
                                  <div className="split-share-pill">
                                    <span className="lend-text-red" style={{ fontWeight: 600 }}>
                                      {exp.lendDetails.toMemberName} · Owes
                                    </span>
                                    <span
                                      className="tabular-nums lend-text-red"
                                      style={{ fontWeight: 700 }}
                                    >
                                      -{formatAmountForView(exp.amountMinor, expCurrency)}
                                    </span>
                                  </div>
                                </>
                              ) : (
                                (exp.shares ?? []).map((share) => {
                                  const isPayerShare =
                                    share.memberId === exp.payerMemberId ||
                                    Boolean(exp.payers?.some((p) => p.memberId === share.memberId));
                                  const memberColor = getMemberColor(share.memberId, share.memberName);
                                  return (
                                    <div
                                      key={share.memberId}
                                      className={`split-share-pill ${
                                        !share.included ? 'split-share-pill--excluded' : ''
                                      }`}
                                    >
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                        {memberColor && (
                                          <span
                                            className="crew-dot-inline"
                                            style={{ backgroundColor: memberColor }}
                                            aria-hidden="true"
                                          />
                                        )}
                                        <span style={{ fontWeight: 600 }}>{share.memberName}</span>
                                        {share.included && isPayerShare && (
                                          <span className="payer-share-note"> · Payer’s own share</span>
                                        )}
                                        {!share.included && share.excludedReason && (
                                          <span className="payer-share-note">
                                            {' '}
                                            · {share.excludedReason}
                                          </span>
                                        )}
                                      </div>
                                      <span className="tabular-nums" style={{ fontWeight: 600 }}>
                                        {share.included
                                          ? formatAmountForView(share.amountMinor, expCurrency)
                                          : 'Excluded'}
                                      </span>
                                    </div>
                                  );
                                })
                              )}
                            </div>

                            {trip.status !== 'completed' && !tripRepository.getViewerLeftAt(trip.id) && (
                            <div className="expense-actions-row">
                              <button
                                type="button"
                                className="exp-action-btn"
                                onClick={() => openEditExpense(exp)}
                              >
                                <Pencil size={14} />
                                <span>Edit</span>
                              </button>

                              {canDirectDelete ? (
                                hasPendingDelete ? (
                                  <div style={{ display: 'flex', gap: '8px' }}>
                                    <button
                                      type="button"
                                      className="exp-action-btn"
                                      onClick={() => {
                                        tripRepository.declineGroupExpenseDeletion(trip.id, exp.id);
                                        reloadData();
                                      }}
                                    >
                                      Decline
                                    </button>
                                    <button
                                      type="button"
                                      className="exp-action-btn exp-action-btn--danger"
                                      onClick={() => {
                                        tripRepository.finalizeGroupExpenseDeletion(
                                          trip.id,
                                          exp.id,
                                          viewerId
                                        );
                                        reloadData();
                                      }}
                                    >
                                      Approve removal
                                    </button>
                                  </div>
                                ) : confirmDeleteId === exp.id ? (
                                  <div style={{ display: 'flex', gap: '8px' }}>
                                    <button
                                      type="button"
                                      className="exp-action-btn"
                                      onClick={() => setConfirmDeleteId(null)}
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      className="exp-action-btn exp-action-btn--danger"
                                      onClick={() => {
                                        tripRepository.finalizeGroupExpenseDeletion(
                                          trip.id,
                                          exp.id,
                                          viewerId
                                        );
                                        setConfirmDeleteId(null);
                                        reloadData();
                                      }}
                                    >
                                      Confirm delete
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    className="exp-action-btn exp-action-btn--danger"
                                    onClick={() => setConfirmDeleteId(exp.id)}
                                  >
                                    <Trash2 size={14} />
                                    <span>Delete</span>
                                  </button>
                                )
                              ) : isCreator && !hasPendingDelete ? (
                                <button
                                  type="button"
                                  className="exp-action-btn exp-action-btn--danger"
                                  onClick={() => {
                                    tripRepository.requestGroupExpenseDeletion(
                                      trip.id,
                                      exp.id,
                                      viewerId
                                    );
                                    reloadData();
                                  }}
                                >
                                  <Trash2 size={14} />
                                  <span>Request deletion</span>
                                </button>
                              ) : null}
                            </div>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Bottom Group Total + "Splitwise bill in group" */}
              <div className="group-footer-card">
                <div className="group-footer-row">
                  <span>{totalLabelPrefix} total</span>
                  <strong className="tabular-nums">{groupTotalLabel}</strong>
                </div>

                <button
                  type="button"
                  className="splitwise-link-btn"
                  onClick={() => setShowGroupBreakdown((s) => !s)}
                >
                  {showGroupBreakdown
                    ? 'Hide Splitwise bill in group'
                    : 'Splitwise bill in group'}
                </button>

                {showGroupBreakdown && (
                  <div className="person-breakdown-list">
                    {filteredGroupExpenses
                      .filter((e) => e.category === 'Lend' && e.lendDetails)
                      .map((lendExp) => {
                        const lc = lendExp.currency ?? baseCurrency;
                        return (
                          <div key={`lend-${lendExp.id}`} className="person-breakdown-row">
                            <div style={{ fontSize: '13.5px' }}>
                              <span className="lend-text-red" style={{ fontWeight: 600 }}>
                                {lendExp.lendDetails!.toMemberName} owes
                              </span>{' '}
                              <span className="lend-text-green" style={{ fontWeight: 600 }}>
                                {lendExp.lendDetails!.fromMemberName}
                              </span>{' '}
                              <span style={{ color: 'var(--ink-muted)' }}>({lendExp.title})</span>
                            </div>
                            <div className="tabular-nums lend-text-red" style={{ fontWeight: 700 }}>
                              {formatAmountForView(lendExp.amountMinor, lc)}
                            </div>
                          </div>
                        );
                      })}
                    {memberBreakdowns.map(({ member, totalLabel, isMe }) => (
                      <div key={member.id} className="person-breakdown-row">
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, fontSize: '14px' }}>
                            <span
                              className="crew-dot-inline"
                              style={{ backgroundColor: getCrewIdentityColor(member.colorIndex, currentTheme) }}
                              aria-hidden="true"
                            />
                            <span>{member.name}</span>
                          </div>
                          {isMe ? (
                            <button
                              type="button"
                              className="personal-link-line"
                              onClick={() => setActiveTab('my')}
                            >
                              + personal expense ({myPersonalLabel})
                            </button>
                          ) : (
                            <div className="personal-generic-line">+ personal expense</div>
                          )}
                        </div>
                        <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '15px' }}>
                          {totalLabel}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* My Expense Tab */
            <div>
              {myCombinedRows.length === 0 ? (
                <div className="form-card" style={{ textAlign: 'center', padding: '24px 16px' }}>
                  <p style={{ margin: 0, fontSize: '14px', color: 'var(--ink-muted)' }}>
                    No {categoryFilter === 'All' ? 'personal or shared' : categoryFilter.toLowerCase()} expenses for you yet.
                  </p>
                </div>
              ) : (
                <div className="expense-dest-groups">
                  {groupedMyRows.map((group) => (
                    <div key={`mdest-${group.label}`} className="expense-dest-group">
                      <div className="expense-dest-heading">
                        <MapPin size={13} color="var(--accent)" />
                        <span>{group.label}</span>
                        <span className="expense-dest-count">{group.items.length}</span>
                      </div>
                      <div className="expense-list">
                        {group.items.map((row) => {
                  const expCurrency = row.expense.currency ?? baseCurrency;
                  if (row.kind === 'lend') {
                    const isLent = row.role === 'lent';
                    return (
                      <article key={`lend-my-${row.expense.id}`} className="expense-card">
                        <div className="expense-card-top">
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div className="expense-meta-line">
                              <span
                                className={`my-share-badge ${isLent ? 'lend-text-green' : 'lend-text-red'}`}
                                style={{ fontWeight: 700 }}
                              >
                                {isLent ? `Lent to ${row.otherName}` : `Borrowed from ${row.otherName}`}
                              </span>
                              <span>· Lend</span>
                              <span>· {formatExpenseDateTime(row.occurredAt)}</span>
                            </div>
                            <h3 className="expense-title">{row.expense.title}</h3>
                            {row.expense.note && (
                              <div className="expense-sub-line">{row.expense.note}</div>
                            )}
                          </div>

                          <div className="expense-right-col">
                            <div
                              className={`expense-amount tabular-nums ${isLent ? 'lend-text-green' : 'lend-text-red'}`}
                            >
                              {isLent ? '+' : '-'}
                              {formatAmountForView(row.amountMinor, expCurrency)}
                            </div>
                            <button
                              type="button"
                              className="view-split-btn"
                              onClick={() => jumpToGroupBill(row.expense.id)}
                            >
                              View shared bill
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  }
                  return row.kind === 'group-share' ? (
                    <article key={`share-${row.expense.id}`} className="expense-card">
                      <div className="expense-card-top">
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="expense-meta-line">
                            <span className="my-share-badge">My group share</span>
                            <span>· {row.expense.category}</span>
                            <span>· {formatExpenseDateTime(row.occurredAt)}</span>
                          </div>
                          <h3 className="expense-title">{row.expense.title}</h3>
                          <div className="expense-sub-line">
                            Full bill:{' '}
                            <span className="tabular-nums">
                              {formatAmountForView(row.expense.amountMinor, expCurrency)}
                            </span>{' '}
                            · Paid by {row.expense.payerName}
                          </div>
                        </div>

                        <div className="expense-right-col">
                          <div className="expense-amount tabular-nums">
                            {formatAmountForView(row.amountMinor, expCurrency)}
                          </div>
                          <button
                            type="button"
                            className="view-split-btn"
                            onClick={() => jumpToGroupBill(row.expense.id)}
                          >
                            View shared bill
                          </button>
                        </div>
                      </div>
                    </article>
                  ) : (
                    <article key={`priv-${row.expense.id}`} className="expense-card">
                      <div className="expense-card-top">
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div className="expense-meta-line">
                            <span className="private-lock-badge">
                              <Lock size={11} />
                              <span>Private</span>
                            </span>
                            <span>· {row.expense.category}</span>
                            <span>· {formatExpenseDateTime(row.occurredAt)}</span>
                            {row.expense.stopName && <span>· {row.expense.stopName}</span>}
                          </div>
                          <h3 className="expense-title">{row.expense.title}</h3>
                          {row.expense.note && (
                            <div className="expense-sub-line">{row.expense.note}</div>
                          )}
                        </div>

                        <div className="expense-right-col">
                          <div className="expense-amount tabular-nums">
                            {formatAmountForView(row.amountMinor, expCurrency)}
                          </div>
                        </div>
                      </div>

                      {trip.status !== 'completed' && !tripRepository.getViewerLeftAt(trip.id) && (
                      <div className="expense-actions-row" style={{ marginTop: '8px' }}>
                        <button
                          type="button"
                          className="exp-action-btn"
                          onClick={() => openEditExpense(row.expense)}
                        >
                          <Pencil size={14} />
                          <span>Edit</span>
                        </button>

                        {confirmDeleteId === row.expense.id ? (
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button
                              type="button"
                              className="exp-action-btn"
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="exp-action-btn exp-action-btn--danger"
                              onClick={() => {
                                tripRepository.deletePersonalExpense(
                                  trip.id,
                                  row.expense.id,
                                  viewerId
                                );
                                setConfirmDeleteId(null);
                                reloadData();
                              }}
                            >
                              Confirm delete
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="exp-action-btn exp-action-btn--danger"
                            onClick={() => setConfirmDeleteId(row.expense.id)}
                          >
                            <Trash2 size={14} />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                      )}
                    </article>
                  );
                })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Fixed Bottom-Right + Add Expense Button */}
      {trip.status !== 'completed' && !tripRepository.getViewerLeftAt(trip.id) && (
        <div className="spending-fab-stack">
          <button
            type="button"
            className="spending-fab-add"
            onClick={openNewExpense}
            aria-label="Add Expense"
          >
            <Plus size={18} strokeWidth={2.4} />
            <span>Add Expense</span>
          </button>
        </div>
      )}
      </>
      )}

      {sheetOpen && (
        <ExpenseFormSheet
          trip={trip}
          crew={crew}
          viewerId={viewerId}
          defaultScope={sheetScope}
          editingExpense={editingExpense}
          onClose={() => {
            setSheetOpen(false);
            setEditingExpense(null);
          }}
          onSaved={() => {
            setSheetOpen(false);
            setEditingExpense(null);
            reloadData();
          }}
        />
      )}
    </section>
  );
}
