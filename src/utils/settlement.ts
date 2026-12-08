import type {
  CurrencyCode,
  TripCrewMember,
  TripExpense,
  TripSettlementPayment,
} from '../types/trip';
import { convertMinorCurrency } from './currency';

export interface PairSourceBill {
  expenseId: string;
  title: string;
  occurredAt: string;
  payerLabel: string;
  billAmountMinor: number;
  direction: 'you_owe' | 'they_owe';
  impactMinor: number;
}

export interface DirectedPairSummary {
  otherMember: TripCrewMember;
  outstandingMinor: number;
  awaitingMinor: number;
}

export interface CrewComparisonSummary {
  member: TripCrewMember;
  paidMinor: number;
  consumedMinor: number;
  totalToReceiveMinor: number;
  totalToPayMinor: number;
  receiveList: DirectedPairSummary[];
  payList: DirectedPairSummary[];
}

export interface PairDetailSummary {
  viewerMember: TripCrewMember;
  otherMember: TripCrewMember;
  toPayOutstandingMinor: number;
  toPayAwaitingMinor: number;
  toPayAvailableMinor: number;
  toReceiveOutstandingMinor: number;
  toReceiveAwaitingMinor: number;
  netSignedMinor: number; // positive = receive, negative = pay
  sourceBills: PairSourceBill[];
  payments: TripSettlementPayment[];
}

export interface SimplifiedTransfer {
  fromMember: TripCrewMember;
  toMember: TripCrewMember;
  amountMinor: number;
}

export interface CategoryBreakdownItem {
  category: string;
  amountMinor: number;
  percent: number;
}

export interface DayTrendItem {
  dateKey: string;
  label: string;
  amountMinor: number;
}

export interface TripAnalysisReport {
  totalCostMinor: number;
  perPersonAvgMinor: number;
  categoryBreakdown: CategoryBreakdownItem[];
  dayWiseTrend: DayTrendItem[];
}

export interface SettlementSnapshot {
  baseCurrency: CurrencyCode;
  crewSummaries: CrewComparisonSummary[];
  simplifiedTransfers: SimplifiedTransfer[];
  getPairDetail: (viewerMemberId: string, otherMemberId: string) => PairDetailSummary | null;
}

function pairKey(fromId: string, toId: string): string {
  return `${fromId}::${toId}`;
}

export function computeSettlementSnapshot(
  baseCurrency: CurrencyCode,
  crew: TripCrewMember[],
  groupExpenses: TripExpense[],
  payments: TripSettlementPayment[]
): SettlementSnapshot {
  const paidByMember: Record<string, number> = {};
  const consumedByMember: Record<string, number> = {};
  const grossDebt: Record<string, number> = {};
  const pairBills: Record<string, PairSourceBill[]> = {};

  for (const m of crew) {
    paidByMember[m.id] = 0;
    consumedByMember[m.id] = 0;
  }

  // Only shared group expenses count in Settlement
  const sharedOnly = groupExpenses.filter((e) => e.scope === 'group');

  for (const exp of sharedOnly) {
    const expCur = exp.currency ?? baseCurrency;
    const toBase = (minor: number) => convertMinorCurrency(minor, expCur, baseCurrency);

    const billAmountBase = toBase(exp.amountMinor);
    const shares = exp.shares ?? [];

    // Direct Lend entries: fromMemberId lent billAmountBase to toMemberId
    if (exp.category === 'Lend' && exp.lendDetails) {
      const { fromMemberId, toMemberId } = exp.lendDetails;
      if (!fromMemberId || !toMemberId || fromMemberId === toMemberId) {
        continue;
      }
      paidByMember[fromMemberId] = (paidByMember[fromMemberId] ?? 0) + billAmountBase;
      consumedByMember[toMemberId] = (consumedByMember[toMemberId] ?? 0) + billAmountBase;

      const k = pairKey(toMemberId, fromMemberId);
      grossDebt[k] = (grossDebt[k] ?? 0) + billAmountBase;
      pairBills[k] = pairBills[k] ?? [];
      pairBills[k].push({
        expenseId: exp.id,
        title: exp.title,
        occurredAt: exp.occurredAt,
        payerLabel: exp.lendDetails.fromMemberName || exp.payerName || 'Lender',
        billAmountMinor: billAmountBase,
        direction: 'you_owe',
        impactMinor: billAmountBase,
      });
      continue;
    }

    // 1. Track Paid per member
    const expPaidByMember: Record<string, number> = {};
    if (exp.payerMode === 'multiple' && exp.payers && exp.payers.length > 0) {
      for (const p of exp.payers) {
        const amt = toBase(p.amountMinor);
        paidByMember[p.memberId] = (paidByMember[p.memberId] ?? 0) + amt;
        expPaidByMember[p.memberId] = (expPaidByMember[p.memberId] ?? 0) + amt;
      }
    } else if (exp.payerMemberId) {
      paidByMember[exp.payerMemberId] = (paidByMember[exp.payerMemberId] ?? 0) + billAmountBase;
      expPaidByMember[exp.payerMemberId] = billAmountBase;
    }

    // 2. Track Consumed per member
    const expConsumedByMember: Record<string, number> = {};
    for (const s of shares) {
      if (s.included && s.amountMinor > 0) {
        const amt = toBase(s.amountMinor);
        consumedByMember[s.memberId] = (consumedByMember[s.memberId] ?? 0) + amt;
        expConsumedByMember[s.memberId] = (expConsumedByMember[s.memberId] ?? 0) + amt;
      }
    }

    // 3. Attribute directional debt for this bill
    const involvedIds = Array.from(
      new Set([...Object.keys(expPaidByMember), ...Object.keys(expConsumedByMember)])
    );

    if (exp.payerMode !== 'multiple' && exp.payerMemberId) {
      const payerId = exp.payerMemberId;
      for (const id of involvedIds) {
        if (id === payerId) continue;
        const owed = expConsumedByMember[id] ?? 0;
        if (owed > 0) {
          const k = pairKey(id, payerId);
          grossDebt[k] = (grossDebt[k] ?? 0) + owed;
          pairBills[k] = pairBills[k] ?? [];
          pairBills[k].push({
            expenseId: exp.id,
            title: exp.title,
            occurredAt: exp.occurredAt,
            payerLabel: exp.payerName ?? 'Payer',
            billAmountMinor: billAmountBase,
            direction: 'you_owe',
            impactMinor: owed,
          });
        }
      }
    } else {
      // Multi-payer: match net debtors to net creditors proportionally in integer minor units
      const creditors: Array<{ id: string; surplus: number }> = [];
      const debtors: Array<{ id: string; deficit: number }> = [];
      let totalSurplus = 0;

      for (const id of involvedIds) {
        const net = (expPaidByMember[id] ?? 0) - (expConsumedByMember[id] ?? 0);
        if (net > 0) {
          creditors.push({ id, surplus: net });
          totalSurplus += net;
        } else if (net < 0) {
          debtors.push({ id, deficit: -net });
        }
      }

      if (totalSurplus > 0) {
        for (const debtor of debtors) {
          let remaining = debtor.deficit;
          creditors.forEach((creditor, idx) => {
            const part =
              idx === creditors.length - 1
                ? remaining
                : Math.round((debtor.deficit * creditor.surplus) / totalSurplus);
            const clamped = Math.max(0, Math.min(remaining, part));
            remaining -= clamped;
            if (clamped > 0) {
              const k = pairKey(debtor.id, creditor.id);
              grossDebt[k] = (grossDebt[k] ?? 0) + clamped;
              pairBills[k] = pairBills[k] ?? [];
              pairBills[k].push({
                expenseId: exp.id,
                title: exp.title,
                occurredAt: exp.occurredAt,
                payerLabel: exp.payerName ?? 'Multiple payers',
                billAmountMinor: billAmountBase,
                direction: 'you_owe',
                impactMinor: clamped,
              });
            }
          });
        }
      }
    }
  }

  // 4. Aggregate confirmed vs awaiting-confirmation payments per directed pair
  const confirmedByPair: Record<string, number> = {};
  const awaitingByPair: Record<string, number> = {};

  for (const p of payments) {
    const k = pairKey(p.fromMemberId, p.toMemberId);
    if (p.status === 'confirmed') {
      confirmedByPair[k] = (confirmedByPair[k] ?? 0) + p.amountMinor;
    } else {
      awaitingByPair[k] = (awaitingByPair[k] ?? 0) + p.amountMinor;
    }
  }

  function getOutstanding(fromId: string, toId: string): number {
    const k = pairKey(fromId, toId);
    return Math.max(0, (grossDebt[k] ?? 0) - (confirmedByPair[k] ?? 0));
  }

  function getAwaiting(fromId: string, toId: string): number {
    return awaitingByPair[pairKey(fromId, toId)] ?? 0;
  }

  // 5. Build crew summaries
  const crewSummaries: CrewComparisonSummary[] = crew.map((member) => {
    const receiveList: DirectedPairSummary[] = [];
    const payList: DirectedPairSummary[] = [];

    for (const other of crew) {
      if (other.id === member.id) continue;

      const theyOweMe = getOutstanding(other.id, member.id);
      if (theyOweMe > 0) {
        receiveList.push({
          otherMember: other,
          outstandingMinor: theyOweMe,
          awaitingMinor: getAwaiting(other.id, member.id),
        });
      }

      const iOweThem = getOutstanding(member.id, other.id);
      if (iOweThem > 0) {
        payList.push({
          otherMember: other,
          outstandingMinor: iOweThem,
          awaitingMinor: getAwaiting(member.id, other.id),
        });
      }
    }

    receiveList.sort((a, b) => b.outstandingMinor - a.outstandingMinor);
    payList.sort((a, b) => b.outstandingMinor - a.outstandingMinor);

    return {
      member,
      paidMinor: paidByMember[member.id] ?? 0,
      consumedMinor: consumedByMember[member.id] ?? 0,
      totalToReceiveMinor: receiveList.reduce((s, r) => s + r.outstandingMinor, 0),
      totalToPayMinor: payList.reduce((s, r) => s + r.outstandingMinor, 0),
      receiveList,
      payList,
    };
  });

  function getPairDetail(viewerMemberId: string, otherMemberId: string): PairDetailSummary | null {
    const viewerMember = crew.find((c) => c.id === viewerMemberId);
    const otherMember = crew.find((c) => c.id === otherMemberId);
    if (!viewerMember || !otherMember || viewerMember.id === otherMember.id) return null;

    const toPayOutstandingMinor = getOutstanding(viewerMember.id, otherMember.id);
    const toPayAwaitingMinor = getAwaiting(viewerMember.id, otherMember.id);
    const toPayAvailableMinor = Math.max(0, toPayOutstandingMinor - toPayAwaitingMinor);

    const toReceiveOutstandingMinor = getOutstanding(otherMember.id, viewerMember.id);
    const toReceiveAwaitingMinor = getAwaiting(otherMember.id, viewerMember.id);

    const kOwe = pairKey(viewerMember.id, otherMember.id);
    const kReceive = pairKey(otherMember.id, viewerMember.id);

    const oweBills = (pairBills[kOwe] ?? []).map((b) => ({
      ...b,
      direction: 'you_owe' as const,
    }));
    const receiveBills = (pairBills[kReceive] ?? []).map((b) => ({
      ...b,
      direction: 'they_owe' as const,
    }));
    const sourceBills = [...oweBills, ...receiveBills].sort(
      (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
    );

    const pairPayments = payments.filter(
      (p) =>
        (p.fromMemberId === viewerMember.id && p.toMemberId === otherMember.id) ||
        (p.fromMemberId === otherMember.id && p.toMemberId === viewerMember.id)
    );

    return {
      viewerMember,
      otherMember,
      toPayOutstandingMinor,
      toPayAwaitingMinor,
      toPayAvailableMinor,
      toReceiveOutstandingMinor,
      toReceiveAwaitingMinor,
      netSignedMinor: toReceiveOutstandingMinor - toPayOutstandingMinor,
      sourceBills,
      payments: pairPayments,
    };
  }

  // Debt simplification: minimise number of transactions across all crew members
  // Collapses circular debts (A -> B -> C -> A) using net balance matching
  const debtors: Array<{ member: TripCrewMember; amount: number }> = [];
  const creditors: Array<{ member: TripCrewMember; amount: number }> = [];

  for (const s of crewSummaries) {
    const net = s.totalToReceiveMinor - s.totalToPayMinor;
    if (net > 0) {
      creditors.push({ member: s.member, amount: net });
    } else if (net < 0) {
      debtors.push({ member: s.member, amount: -net });
    }
  }

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const simplifiedTransfers: SimplifiedTransfer[] = [];
  let dIdx = 0;
  let cIdx = 0;
  while (dIdx < debtors.length && cIdx < creditors.length) {
    const d = debtors[dIdx];
    const c = creditors[cIdx];
    const pay = Math.min(d.amount, c.amount);
    if (pay > 0) {
      simplifiedTransfers.push({
        fromMember: d.member,
        toMember: c.member,
        amountMinor: pay,
      });
    }
    d.amount -= pay;
    c.amount -= pay;
    if (d.amount === 0) dIdx++;
    if (c.amount === 0) cIdx++;
  }

  return {
    baseCurrency,
    crewSummaries,
    simplifiedTransfers,
    getPairDetail,
  };
}

export function computeTripAnalysis(
  baseCurrency: CurrencyCode,
  crew: TripCrewMember[],
  groupExpenses: TripExpense[]
): TripAnalysisReport {
  const sharedNonLend = groupExpenses.filter(
    (e) => e.scope === 'group' && e.category !== 'Lend'
  );

  let totalCostMinor = 0;
  const byCategory: Record<string, number> = {};
  const byDay: Record<string, number> = {};

  for (const exp of sharedNonLend) {
    const amt = convertMinorCurrency(exp.amountMinor, exp.currency ?? baseCurrency, baseCurrency);
    totalCostMinor += amt;
    byCategory[exp.category] = (byCategory[exp.category] ?? 0) + amt;

    const d = new Date(exp.occurredAt);
    const dateKey = Number.isNaN(d.getTime())
      ? 'Unknown'
      : d.toISOString().slice(0, 10);
    byDay[dateKey] = (byDay[dateKey] ?? 0) + amt;
  }

  const activeCount = Math.max(1, crew.filter((m) => !m.leftAt).length || crew.length);
  const perPersonAvgMinor = Math.round(totalCostMinor / activeCount);

  const categoryBreakdown: CategoryBreakdownItem[] = Object.entries(byCategory)
    .map(([category, amountMinor]) => ({
      category,
      amountMinor,
      percent: totalCostMinor > 0 ? Math.round((amountMinor / totalCostMinor) * 100) : 0,
    }))
    .sort((a, b) => b.amountMinor - a.amountMinor);

  const dayWiseTrend: DayTrendItem[] = Object.entries(byDay)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, amountMinor]) => {
      const parsed = new Date(dateKey);
      const label = Number.isNaN(parsed.getTime())
        ? dateKey
        : parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
      return { dateKey, label, amountMinor };
    });

  return {
    totalCostMinor,
    perPersonAvgMinor,
    categoryBreakdown,
    dayWiseTrend,
  };
}
