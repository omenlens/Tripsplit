import { useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Lock, X } from 'lucide-react';
import { tripRepository } from '../services/tripRepository';
import type {
  CurrencyCode,
  ExpenseCategory,
  ExpensePayer,
  ExpenseScope,
  ExpenseShare,
  PayerMode,
  SplitMode,
  Trip,
  TripCrewMember,
  TripExpense,
} from '../types/trip';
import { getCrewIdentityColor } from '../utils/crewColors';
import { playSoundEvent } from '../utils/soundEffects';
import {
  computeEqualSplitMinor,
  formatMinorCurrency,
  getCurrencySymbol,
  minorToMajorInput,
  parseMajorToMinor,
} from '../utils/currency';
import { TravelLegPickerModal } from './TravelLegPickerModal';

const CATEGORIES: ExpenseCategory[] = [
  'Stay',
  'Food',
  'Transport',
  'Activities',
  'Shopping',
  'Lend',
  'Other',
];

const CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'JPY', 'SGD'];

function toDatetimeLocalValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

interface ExpenseFormSheetProps {
  trip: Trip;
  crew: TripCrewMember[];
  viewerId: string;
  defaultScope: ExpenseScope;
  editingExpense?: TripExpense | null;
  onClose: () => void;
  onSaved: (saved: TripExpense) => void;
}

export function ExpenseFormSheet({
  trip,
  crew,
  viewerId,
  defaultScope,
  editingExpense,
  onClose,
  onSaved,
}: ExpenseFormSheetProps) {
  const isAdmin = trip.adminUsername === viewerId;

  const [currency, setCurrency] = useState<CurrencyCode>(
    editingExpense?.currency ?? trip.baseCurrency ?? 'INR'
  );
  const symbol = getCurrencySymbol(currency);

  const [scope, setScope] = useState<ExpenseScope>(
    editingExpense?.scope ?? defaultScope
  );
  const [title, setTitle] = useState(editingExpense?.title ?? '');
  const [amountInput, setAmountInput] = useState(
    editingExpense
      ? minorToMajorInput(editingExpense.amountMinor, editingExpense.currency ?? trip.baseCurrency)
      : ''
  );
  const [category, setCategory] = useState<ExpenseCategory>(
    editingExpense?.category ?? 'Food'
  );
  const [occurredAtLocal, setOccurredAtLocal] = useState(
    toDatetimeLocalValue(editingExpense?.occurredAt ?? new Date().toISOString())
  );
  const [stopName, setStopName] = useState(editingExpense?.stopName ?? '');
  const [travelPickerOpen, setTravelPickerOpen] = useState(false);
  const [note, setNote] = useState(editingExpense?.note ?? '');

  // Lend-only fields (between 2 crewmates, requires both to agree)
  const [lendFromId, setLendFromId] = useState(
    editingExpense?.lendDetails?.fromMemberId ?? crew[0]?.id ?? ''
  );
  const [lendToId, setLendToId] = useState(
    editingExpense?.lendDetails?.toMemberId ?? crew[1]?.id ?? crew[0]?.id ?? ''
  );
  const [lendFromAgreed, setLendFromAgreed] = useState(
    Boolean(editingExpense?.lendDetails?.fromAgreed)
  );
  const [lendToAgreed, setLendToAgreed] = useState(
    Boolean(editingExpense?.lendDetails?.toAgreed)
  );

  // Paid By (Single vs Multiple)
  const [payerMode, setPayerMode] = useState<PayerMode>(
    editingExpense?.payerMode ?? 'single'
  );
  const [payerId, setPayerId] = useState(
    editingExpense?.payerMemberId ?? crew[0]?.id ?? ''
  );
  const [multiPayerChecked, setMultiPayerChecked] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    if (editingExpense?.payers && editingExpense.payers.length > 0) {
      for (const p of editingExpense.payers) map[p.memberId] = true;
    } else if (crew[0]) {
      map[crew[0].id] = true;
    }
    return map;
  });
  const [multiPayerAmounts, setMultiPayerAmounts] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (editingExpense?.payers) {
      const c = editingExpense.currency ?? trip.baseCurrency;
      for (const p of editingExpense.payers) {
        map[p.memberId] = minorToMajorInput(p.amountMinor, c);
      }
    }
    return map;
  });

  // Group split fields
  const [upfrontFixed, setUpfrontFixed] = useState(
    Boolean(editingExpense?.upfrontFixed)
  );
  const [splitAmongMode, setSplitAmongMode] = useState<'everyone' | 'specific'>(
    editingExpense?.splitAmongMode ?? 'everyone'
  );
  const [splitMode, setSplitMode] = useState<SplitMode>(
    editingExpense?.splitMode ?? 'equal'
  );

  const [specificIncluded, setSpecificIncluded] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    if (editingExpense?.shares) {
      for (const s of editingExpense.shares) {
        map[s.memberId] = s.included;
      }
    } else {
      for (const m of crew) map[m.id] = true;
    }
    return map;
  });

  const [adminOverrides, setAdminOverrides] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    if (editingExpense?.shares) {
      for (const s of editingExpense.shares) {
        if (s.adminOverride) map[s.memberId] = true;
      }
    }
    return map;
  });

  const [exactInputs, setExactInputs] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (editingExpense?.shares) {
      const c = editingExpense.currency ?? trip.baseCurrency;
      for (const s of editingExpense.shares) {
        if (s.included) {
          map[s.memberId] = minorToMajorInput(s.amountMinor, c);
        }
      }
    }
    return map;
  });

  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const routeStops = useMemo(() => {
    const list = [
      trip.startLocation,
      ...(trip.stops ?? []).map((s) => s.name),
      trip.endLocation,
    ];
    return Array.from(new Set(list));
  }, [trip]);

  const occurredAtMs = useMemo(() => {
    const t = new Date(occurredAtLocal).getTime();
    return Number.isNaN(t) ? Date.now() : t;
  }, [occurredAtLocal]);

  const totalMinor = parseMajorToMinor(amountInput, currency) ?? 0;

  // Multiple payers calculation
  const selectedPayers: ExpensePayer[] = useMemo(() => {
    if (payerMode !== 'multiple') return [];
    return crew
      .filter((m) => multiPayerChecked[m.id])
      .map((m) => ({
        memberId: m.id,
        memberName: m.name,
        amountMinor: parseMajorToMinor(multiPayerAmounts[m.id] ?? '', currency) ?? 0,
      }));
  }, [payerMode, crew, multiPayerChecked, multiPayerAmounts, currency]);

  const multiPayerSumMinor = selectedPayers.reduce((s, p) => s + p.amountMinor, 0);
  const multiPayerRemainingMinor = totalMinor - multiPayerSumMinor;
  const multiPayerMatches =
    payerMode !== 'multiple' ||
    (selectedPayers.length >= 1 && totalMinor > 0 && multiPayerRemainingMinor === 0);

  // Eligibility & shares live
  const memberStates = useMemo(() => {
    return crew.map((member) => {
      const joinedMs = member.joinedAt ? new Date(member.joinedAt).getTime() : 0;
      const leftMs = member.leftAt ? new Date(member.leftAt).getTime() : Infinity;

      const joinedAfter = joinedMs > occurredAtMs + 60_000;
      const leftBefore = leftMs < occurredAtMs;

      let eligible = true;
      let reason: ExpenseShare['excludedReason'] | undefined;
      let canOverride = false;

      if (leftBefore) {
        eligible = false;
        reason = 'Left before this expense';
      } else if (joinedAfter) {
        if (adminOverrides[member.id]) {
          eligible = true;
        } else {
          eligible = false;
          reason = 'Joined after this expense';
          canOverride = isAdmin;
        }
      }

      const included =
        eligible && (splitAmongMode === 'everyone' || Boolean(specificIncluded[member.id]));
      if (eligible && !included) {
        reason = 'Not selected';
      }

      return {
        member,
        eligible,
        included,
        reason,
        canOverride,
      };
    });
  }, [crew, occurredAtMs, adminOverrides, isAdmin, splitAmongMode, specificIncluded]);

  const includedMembers = memberStates.filter((m) => m.included);
  const equalSharesMinor = computeEqualSplitMinor(totalMinor, includedMembers.length);

  const computedShares: ExpenseShare[] = useMemo(() => {
    let eqCursor = 0;
    return memberStates.map((st) => {
      if (!st.included) {
        return {
          memberId: st.member.id,
          memberName: st.member.name,
          amountMinor: 0,
          included: false,
          excludedReason: st.reason,
        };
      }
      if (splitMode === 'equal') {
        const shareMinor = equalSharesMinor[eqCursor++] ?? 0;
        return {
          memberId: st.member.id,
          memberName: st.member.name,
          amountMinor: shareMinor,
          included: true,
          adminOverride: Boolean(adminOverrides[st.member.id]),
        };
      }
      const exactMinor = parseMajorToMinor(exactInputs[st.member.id] ?? '', currency) ?? 0;
      return {
        memberId: st.member.id,
        memberName: st.member.name,
        amountMinor: exactMinor,
        included: true,
        adminOverride: Boolean(adminOverrides[st.member.id]),
      };
    });
  }, [memberStates, splitMode, equalSharesMinor, adminOverrides, exactInputs, currency]);

  const exactSumMinor = computedShares.reduce(
    (sum, s) => (s.included ? sum + s.amountMinor : sum),
    0
  );
  const remainingMinor = totalMinor - exactSumMinor;
  const exactMatches = splitMode !== 'exact' || (totalMinor > 0 && remainingMinor === 0);

  function handleStopSelect(val: string) {
    if (val === '__travel__') {
      setTravelPickerOpen(true);
      return;
    }
    setStopName(val);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSaving) return;

    if (!title.trim()) {
      setError('Enter an expense title.');
      return;
    }
    if (!totalMinor || totalMinor <= 0) {
      setError('Enter a valid amount greater than 0.');
      return;
    }

    if (scope === 'group') {
      if (category === 'Lend') {
        if (!lendFromId || !lendToId || lendFromId === lendToId) {
          setError('Choose two different crewmates for From (Lender) and To (Borrower).');
          return;
        }
        if (!lendFromAgreed || !lendToAgreed) {
          setError('Both crewmates must agree before adding a Lend entry.');
          return;
        }
      } else {
        if (payerMode === 'multiple' && !multiPayerMatches) {
          setError(
            `Multiple payer amounts must equal ${formatMinorCurrency(totalMinor, currency)}.`
          );
          return;
        }
        if (includedMembers.length === 0) {
          setError('Select at least one eligible participant.');
          return;
        }
        if (splitMode === 'exact' && remainingMinor !== 0) {
          setError(
            `Exact amounts must equal ${formatMinorCurrency(totalMinor, currency)} (remaining: ${formatMinorCurrency(remainingMinor, currency)}).`
          );
          return;
        }
      }
    }

    setError('');
    setIsSaving(true);

    const occurredIso = new Date(occurredAtLocal).toISOString();
    const isLend = scope === 'group' && category === 'Lend';
    const fromMember = crew.find((c) => c.id === lendFromId) ?? crew[0];
    const toMember = crew.find((c) => c.id === lendToId) ?? crew[1] ?? crew[0];

    const lendShares: ExpenseShare[] = crew.map((m) => ({
      memberId: m.id,
      memberName: m.name,
      amountMinor: m.id === toMember?.id ? totalMinor : 0,
      included: m.id === toMember?.id,
      excludedReason: m.id === toMember?.id ? undefined : 'Not selected',
    }));

    const singlePayer = crew.find((c) => c.id === payerId) ?? crew[0];
    const payerLabel = isLend
      ? fromMember?.name ?? `@${viewerId}`
      : payerMode === 'multiple'
        ? selectedPayers.map((p) => p.memberName).join(', ')
        : singlePayer?.name ?? `@${viewerId}`;

    try {
      const saved = await tripRepository.saveExpense({
        id: editingExpense?.id,
        tripId: trip.id,
        scope,
        ownerId: editingExpense?.ownerId ?? viewerId,
        title: title.trim(),
        amountMinor: totalMinor,
        currency,
        category,
        occurredAt: occurredIso,
        stopName: stopName || undefined,
        note: note.trim() || undefined,
        ...(scope === 'group'
          ? isLend
            ? {
                upfrontFixed: false,
                payerMode: 'single',
                payerMemberId: fromMember?.id,
                payerName: payerLabel,
                lendDetails: {
                  fromMemberId: fromMember?.id ?? '',
                  fromMemberName: fromMember?.name ?? '',
                  toMemberId: toMember?.id ?? '',
                  toMemberName: toMember?.name ?? '',
                  fromAgreed: lendFromAgreed,
                  toAgreed: lendToAgreed,
                },
                splitMode: 'exact',
                splitAmongMode: 'specific',
                shares: lendShares,
              }
            : {
                upfrontFixed,
                payerMode,
                payerMemberId: payerMode === 'single' ? singlePayer?.id : selectedPayers[0]?.memberId,
                payerName: payerLabel,
                payers: payerMode === 'multiple' ? selectedPayers : undefined,
                splitMode,
                splitAmongMode,
                shares: computedShares,
              }
          : {}),
      });

      setIsSaving(false);
      playSoundEvent('expense_saved');
      onSaved(saved);
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not save expense. Please try again.';
      setError(msg);
      setIsSaving(false);
    }
  }

  const isTravelStop = stopName.startsWith('Travel: ');

  return createPortal(
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={editingExpense ? 'Edit Expense' : 'Add Expense Entry'}
    >
      <form className="expense-sheet" onSubmit={handleSubmit} noValidate>
        <div className="expense-sheet-header">
          <div>
            <h2 className="expense-sheet-title">
              {editingExpense ? 'Edit Expense' : 'Add Expense Entry'}
            </h2>
            <p className="expense-sheet-sub">
              Splits calculate deterministically in{' '}
              <select
                aria-label="Currency"
                className="inline-currency-select"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              >
                {CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </p>
          </div>
          <button
            type="button"
            className="cloud-cancel-btn"
            onClick={onClose}
            aria-label="Close expense form"
          >
            <X size={20} />
          </button>
        </div>

        <div className="expense-sheet-body">
          {/* Group vs Personal Scope */}
          <div className="scope-toggle" role="radiogroup" aria-label="Expense type">
            <button
              type="button"
              role="radio"
              aria-checked={scope === 'group'}
              className={`scope-toggle-btn ${scope === 'group' ? 'scope-toggle-btn--active' : ''}`}
              onClick={() => setScope('group')}
              disabled={Boolean(editingExpense)}
            >
              Group
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={scope === 'personal'}
              className={`scope-toggle-btn ${scope === 'personal' ? 'scope-toggle-btn--active' : ''}`}
              onClick={() => setScope('personal')}
              disabled={Boolean(editingExpense)}
            >
              Personal / Private
            </button>
          </div>

          {scope === 'personal' && (
            <div className="private-banner">
              <Lock size={14} />
              <span>Private to you — hidden from group totals and Bulletin.</span>
            </div>
          )}

          {/* Title & Amount */}
          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="exp-title">
                Expense Title
              </label>
              <input
                id="exp-title"
                type="text"
                className="field-input"
                placeholder="e.g. Group Dinner"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="exp-amount">
                Amount ({currency})
              </label>
              <input
                id="exp-amount"
                type="number"
                step="0.01"
                min="0"
                className="field-input tabular-nums"
                placeholder={`${symbol} 0.00`}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
              />
            </div>
          </div>

          {/* Category Pills */}
          <div className="field-group">
            <span className="field-label">Category</span>
            <div className="category-pills">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`category-pill ${category === cat ? 'category-pill--active' : ''}`}
                  onClick={() => setCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Date & Time + Route Stop */}
          <div className="field-row-2">
            <div className="field-group">
              <label className="field-label" htmlFor="exp-datetime">
                Date &amp; Time
              </label>
              <input
                id="exp-datetime"
                type="datetime-local"
                className="field-input"
                value={occurredAtLocal}
                onChange={(e) => setOccurredAtLocal(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="exp-stop">
                Route Stop (Optional)
              </label>
              <select
                id="exp-stop"
                className="field-select"
                value={stopName}
                onChange={(e) => handleStopSelect(e.target.value)}
              >
                <option value="">General trip expense</option>
                {routeStops.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
                {isTravelStop && <option value={stopName}>{stopName}</option>}
                <option value="__travel__">Travel (pick path on map…)</option>
              </select>
              {isTravelStop && (
                <button
                  type="button"
                  className="splitwise-link-btn"
                  onClick={() => setTravelPickerOpen(true)}
                >
                  Change travel path
                </button>
              )}
            </div>
          </div>

          {scope === 'group' && category === 'Lend' && (
            <div className="lend-box">
              <div className="field-row-2">
                <div className="field-group">
                  <label className="field-label lend-text-green" htmlFor="lend-from">
                    From (Lent by)
                  </label>
                  <select
                    id="lend-from"
                    className="field-select"
                    value={lendFromId}
                    onChange={(e) => {
                      setLendFromId(e.target.value);
                      setLendFromAgreed(false);
                    }}
                  >
                    {crew.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-group">
                  <label className="field-label lend-text-red" htmlFor="lend-to">
                    To (Borrowed by)
                  </label>
                  <select
                    id="lend-to"
                    className="field-select"
                    value={lendToId}
                    onChange={(e) => {
                      setLendToId(e.target.value);
                      setLendToAgreed(false);
                    }}
                  >
                    {crew.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {lendFromId === lendToId && (
                <div className="field-error" style={{ marginBottom: '8px' }}>
                  Select two different crewmates.
                </div>
              )}

              <div className="lend-agreement-list">
                <label className="lend-agree-row">
                  <input
                    type="checkbox"
                    checked={lendFromAgreed}
                    onChange={(e) => setLendFromAgreed(e.target.checked)}
                  />
                  <span>
                    <strong className="lend-text-green">
                      {crew.find((m) => m.id === lendFromId)?.name ?? 'Lender'}
                    </strong>{' '}
                    confirms lending this amount
                  </span>
                </label>

                <label className="lend-agree-row">
                  <input
                    type="checkbox"
                    checked={lendToAgreed}
                    onChange={(e) => setLendToAgreed(e.target.checked)}
                  />
                  <span>
                    <strong className="lend-text-red">
                      {crew.find((m) => m.id === lendToId)?.name ?? 'Borrower'}
                    </strong>{' '}
                    confirms borrowing this amount
                  </span>
                </label>
              </div>
            </div>
          )}

          {scope === 'group' && category !== 'Lend' && (
            <>
              {/* Paid By: Single Payer vs Multiple Payers */}
              <div className="field-group">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    marginBottom: '6px',
                  }}
                >
                  <span className="field-label" style={{ marginBottom: 0 }}>
                    Paid By
                  </span>
                  <div className="mini-segment" role="group" aria-label="Payer mode">
                    <button
                      type="button"
                      className={`mini-seg-btn ${payerMode === 'single' ? 'mini-seg-btn--active' : ''}`}
                      onClick={() => setPayerMode('single')}
                    >
                      Single payer
                    </button>
                    <button
                      type="button"
                      className={`mini-seg-btn ${payerMode === 'multiple' ? 'mini-seg-btn--active' : ''}`}
                      onClick={() => setPayerMode('multiple')}
                    >
                      Multiple payers
                    </button>
                  </div>
                </div>

                {payerMode === 'single' ? (
                  <select
                    aria-label="Select single payer"
                    className="field-select"
                    value={payerId}
                    onChange={(e) => setPayerId(e.target.value)}
                  >
                    {crew.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="split-member-list">
                    {crew.map((m) => {
                      const checked = Boolean(multiPayerChecked[m.id]);
                      return (
                        <div key={m.id} className="split-member-row">
                          <label className="split-member-left">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setMultiPayerChecked((prev) => ({
                                  ...prev,
                                  [m.id]: e.target.checked,
                                }))
                              }
                            />
                            <span className="split-member-name">{m.name}</span>
                          </label>
                          {checked ? (
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              className="exact-share-input tabular-nums"
                              placeholder="0.00"
                              value={multiPayerAmounts[m.id] ?? ''}
                              onChange={(e) =>
                                setMultiPayerAmounts((prev) => ({
                                  ...prev,
                                  [m.id]: e.target.value,
                                }))
                              }
                              aria-label={`Paid by ${m.name}`}
                            />
                          ) : (
                            <span style={{ color: 'var(--ink-muted)' }}>—</span>
                          )}
                        </div>
                      );
                    })}
                    <div
                      className={`exact-remaining-bar tabular-nums ${
                        multiPayerMatches ? 'exact-remaining-bar--ok' : 'exact-remaining-bar--warn'
                      }`}
                    >
                      {multiPayerMatches
                        ? `Paid total matches ${formatMinorCurrency(totalMinor, currency)}`
                        : `Paid remaining: ${formatMinorCurrency(multiPayerRemainingMinor, currency)}`}
                    </div>
                  </div>
                )}
              </div>

              <label className="upfront-check" style={{ marginTop: 0, marginBottom: '10px' }}>
                <input
                  type="checkbox"
                  checked={upfrontFixed}
                  onChange={(e) => setUpfrontFixed(e.target.checked)}
                />
                <span>Upfront fixed cost (hotel, rental, ticket)</span>
              </label>

              {/* Split Controls */}
              <div className="split-controls-row">
                <div className="mini-segment" role="group" aria-label="Split among">
                  <button
                    type="button"
                    className={`mini-seg-btn ${splitAmongMode === 'everyone' ? 'mini-seg-btn--active' : ''}`}
                    onClick={() => setSplitAmongMode('everyone')}
                  >
                    Everyone eligible
                  </button>
                  <button
                    type="button"
                    className={`mini-seg-btn ${splitAmongMode === 'specific' ? 'mini-seg-btn--active' : ''}`}
                    onClick={() => setSplitAmongMode('specific')}
                  >
                    Specific people
                  </button>
                </div>

                <div className="mini-segment" role="group" aria-label="Split mode">
                  <button
                    type="button"
                    className={`mini-seg-btn ${splitMode === 'equal' ? 'mini-seg-btn--active' : ''}`}
                    onClick={() => setSplitMode('equal')}
                  >
                    Equal Split
                  </button>
                  <button
                    type="button"
                    className={`mini-seg-btn ${splitMode === 'exact' ? 'mini-seg-btn--active' : ''}`}
                    onClick={() => setSplitMode('exact')}
                  >
                    Exact Amounts
                  </button>
                </div>
              </div>

              {/* Participant Split Preview */}
              <div className="split-member-list">
                {memberStates.map((st) => {
                  const shareObj = computedShares.find((s) => s.memberId === st.member.id);
                  const isExcluded = !st.included;

                  return (
                    <div
                      key={st.member.id}
                      className={`split-member-row ${isExcluded ? 'split-member-row--excluded' : ''}`}
                    >
                      <label className="split-member-left">
                        <input
                          type="checkbox"
                          checked={st.included}
                          disabled={
                            (!st.eligible && !st.canOverride) ||
                            (st.eligible &&
                              splitAmongMode === 'everyone' &&
                              !adminOverrides[st.member.id])
                          }
                          onChange={(e) => {
                            if (st.canOverride || adminOverrides[st.member.id]) {
                              setAdminOverrides((prev) => ({
                                ...prev,
                                [st.member.id]: e.target.checked,
                              }));
                            } else {
                              setSpecificIncluded((prev) => ({
                                ...prev,
                                [st.member.id]: e.target.checked,
                              }));
                            }
                          }}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span
                            className="crew-dot-inline"
                            style={{
                              backgroundColor: getCrewIdentityColor(
                                st.member.colorIndex,
                                tripRepository.getTheme()
                              ),
                            }}
                            aria-hidden="true"
                          />
                          <div>
                            <div className="split-member-name">{st.member.name}</div>
                            {st.reason && (
                              <div className="split-member-reason">
                                {st.reason}
                                {st.canOverride ? ' · Check to Admin override' : ''}
                              </div>
                            )}
                          </div>
                        </div>
                      </label>

                      <div className="split-member-right">
                        {st.included ? (
                          splitMode === 'equal' ? (
                            <span className="tabular-nums" style={{ fontWeight: 600 }}>
                              {formatMinorCurrency(shareObj?.amountMinor ?? 0, currency)}
                            </span>
                          ) : (
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              className="exact-share-input tabular-nums"
                              placeholder="0.00"
                              value={exactInputs[st.member.id] ?? ''}
                              onChange={(e) =>
                                setExactInputs((prev) => ({
                                  ...prev,
                                  [st.member.id]: e.target.value,
                                }))
                              }
                              aria-label={`Exact amount for ${st.member.name}`}
                            />
                          )
                        ) : (
                          <span style={{ color: 'var(--ink-muted)' }}>—</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {splitMode === 'exact' && (
                <div
                  className={`exact-remaining-bar tabular-nums ${
                    remainingMinor === 0 && totalMinor > 0
                      ? 'exact-remaining-bar--ok'
                      : 'exact-remaining-bar--warn'
                  }`}
                >
                  {remainingMinor === 0 && totalMinor > 0
                    ? `Exact split matches ${formatMinorCurrency(totalMinor, currency)}`
                    : `Remaining to allocate: ${formatMinorCurrency(remainingMinor, currency)}`}
                </div>
              )}
            </>
          )}

          {/* Optional Note */}
          <div className="field-group" style={{ marginTop: '10px' }}>
            <label className="field-label" htmlFor="exp-note">
              Note (Optional)
            </label>
            <input
              id="exp-note"
              type="text"
              className="field-input"
              placeholder="Optional details…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          {error && (
            <div className="field-error" role="alert">
              {error}
            </div>
          )}
        </div>

        {/* Sticky Footer Save */}
        <div className="expense-sheet-footer">
          <button
            type="submit"
            className="primary-btn"
            style={{ marginTop: 0 }}
            data-sound="none"
            disabled={
              isSaving ||
              (scope === 'group' &&
                (category === 'Lend'
                  ? !lendFromId ||
                    !lendToId ||
                    lendFromId === lendToId ||
                    !lendFromAgreed ||
                    !lendToAgreed
                  : (splitMode === 'exact' && !exactMatches) ||
                    (payerMode === 'multiple' && !multiPayerMatches)))
            }
          >
            {isSaving ? 'Saving…' : editingExpense ? 'Save Changes' : 'Save Expense'}
          </button>
        </div>
      </form>

      {travelPickerOpen && (
        <TravelLegPickerModal
          trip={trip}
          selectedLegLabel={stopName}
          onSelectLeg={(legLabel) => {
            setStopName(legLabel);
            setTravelPickerOpen(false);
          }}
          onClose={() => setTravelPickerOpen(false)}
        />
      )}
    </div>,
    document.body
  );
}
