import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Lock,
} from 'lucide-react';
import { tripRepository } from '../services/tripRepository';
import type { Trip, TripCrewMember, TripExpense, TripSettlementPayment } from '../types/trip';
import { getCrewIdentityColor } from '../utils/crewColors';
import { formatMinorCurrency, parseMajorToMinor } from '../utils/currency';
import { computeSettlementSnapshot, computeTripAnalysis } from '../utils/settlement';
import { playSoundEvent } from '../utils/soundEffects';
import { SettlementDonutChart, type DonutSegment } from './SettlementDonutChart';

type SettlementSubView =
  | { kind: 'overview' }
  | { kind: 'total-breakdown' }
  | { kind: 'member'; memberId: string }
  | {
      kind: 'pair';
      primaryMemberId: string;
      otherMemberId: string;
      returnTo: 'overview' | 'total-breakdown' | 'member';
    };

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function StickFigureAvatar() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8.5" r="3.2" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="10.8" cy="8" r="0.65" fill="currentColor" />
      <circle cx="13.2" cy="8" r="0.65" fill="currentColor" />
      <path d="M10.7 9.7 Q12 10.7 13.3 9.7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M6.5 19.5 C6.5 16 9 14 12 14 C15 14 17.5 16 17.5 19.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

interface SettlementScreenProps {
  trip: Trip;
  isExiting: boolean;
  embedded?: boolean;
  onBackToTrip: () => void;
  onOpenSpendingBill: () => void;
  onTripClosed?: () => void;
}

export function SettlementScreen({
  trip,
  isExiting,
  embedded = false,
  onBackToTrip,
  onOpenSpendingBill,
  onTripClosed,
}: SettlementScreenProps) {
  const viewerId = tripRepository.getCurrentViewerId();
  const isAdmin = trip.adminUsername.toLowerCase() === viewerId.toLowerCase();
  const currency = trip.baseCurrency ?? 'INR';

  const [crew, setCrew] = useState<TripCrewMember[]>(() =>
    tripRepository.getCrew(trip.id)
  );
  const [groupExpenses, setGroupExpenses] = useState<TripExpense[]>(() =>
    tripRepository.getGroupExpenses(trip.id)
  );
  const [payments, setPayments] = useState<TripSettlementPayment[]>(() =>
    tripRepository.getSettlementPayments(trip.id)
  );

  const [subView, setSubView] = useState<SettlementSubView>({ kind: 'overview' });
  const [overviewTab, setOverviewTab] = useState<'overview' | 'simplified' | 'analysis'>(() =>
    trip.status === 'completed' ? 'analysis' : 'overview'
  );
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [closeError, setCloseError] = useState('');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [recordOpen, setRecordOpen] = useState(false);
  const [recordMode, setRecordMode] = useState<'full' | 'partial'>('full');
  const [partialInput, setPartialInput] = useState('');
  const [recordError, setRecordError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  function reloadData() {
    setCrew(tripRepository.getCrew(trip.id));
    setGroupExpenses(tripRepository.getGroupExpenses(trip.id));
    setPayments(tripRepository.getSettlementPayments(trip.id));
  }

  useEffect(() => {
    reloadData();
    setSubView({ kind: 'overview' });
    setRecordOpen(false);
  }, [trip.id, viewerId]);

  const myCrewMember = useMemo(
    () => tripRepository.findCrewMemberForViewer(crew, viewerId),
    [crew, viewerId]
  );

  const snapshot = useMemo(
    () => computeSettlementSnapshot(currency, crew, groupExpenses, payments),
    [currency, crew, groupExpenses, payments]
  );

  const analysis = useMemo(
    () => computeTripAnalysis(currency, crew, groupExpenses),
    [currency, crew, groupExpenses]
  );

  const mySummary = useMemo(() => {
    if (!myCrewMember) return null;
    return snapshot.crewSummaries.find((s) => s.member.id === myCrewMember.id) ?? null;
  }, [snapshot, myCrewMember]);

  const totalYouOweMinor = mySummary?.totalToPayMinor ?? 0;
  const totalYouAreOwedMinor = mySummary?.totalToReceiveMinor ?? 0;
  const totalOutstandingMinor = totalYouOweMinor + totalYouAreOwedMinor;
  const isAllSettled = totalOutstandingMinor === 0;
  const myOverallNetMinor = totalYouAreOwedMinor - totalYouOweMinor;

  // Compute Net Settlement with each crewmate once (+, -, or 0) for any primary member
  function getNetByPersonList(primaryMemberId: string) {
    return crew
      .filter((other) => other.id !== primaryMemberId)
      .map((other) => {
        const pair = snapshot.getPairDetail(primaryMemberId, other.id);
        const netSignedMinor = pair?.netSignedMinor ?? 0; // + receive, - pay, 0 settled
        return {
          otherMember: other,
          netSignedMinor,
          absMinor: Math.abs(netSignedMinor),
        };
      })
      .sort((a, b) => b.absMinor - a.absMinor);
  }

  const myNetByPerson = useMemo(() => {
    if (!myCrewMember) return [];
    return getNetByPersonList(myCrewMember.id);
  }, [crew, myCrewMember, snapshot]);

  // Incoming payments awaiting current viewer's confirmation
  const incomingAwaiting = useMemo(() => {
    if (!myCrewMember) return [];
    return payments.filter(
      (p) => p.status === 'awaiting_confirmation' && p.toMemberId === myCrewMember.id
    );
  }, [payments, myCrewMember]);

  const maxBarMinor = useMemo(() => {
    let maxVal = 1;
    for (const s of snapshot.crewSummaries) {
      if (s.paidMinor > maxVal) maxVal = s.paidMinor;
      if (s.consumedMinor > maxVal) maxVal = s.consumedMinor;
    }
    return maxVal;
  }, [snapshot]);

  const currentTheme = tripRepository.getTheme();

  // Chart 1: I owe (uses each crewmate's trip identity color)
  const oweSegments: DonutSegment[] = useMemo(() => {
    if (!mySummary) return [];
    return mySummary.payList.map((item) => ({
      key: `owe-${item.otherMember.id}`,
      memberId: item.otherMember.id,
      label: item.otherMember.name,
      directionLabel: 'You pay',
      amountMinor: item.outstandingMinor,
      color: getCrewIdentityColor(item.otherMember.colorIndex, currentTheme),
      textColorClass: 'lend-text-red',
    }));
  }, [mySummary, currentTheme]);

  // Chart 2: I'm owed (uses each crewmate's trip identity color)
  const owedSegments: DonutSegment[] = useMemo(() => {
    if (!mySummary) return [];
    return mySummary.receiveList.map((item) => ({
      key: `owed-${item.otherMember.id}`,
      memberId: item.otherMember.id,
      label: item.otherMember.name,
      directionLabel: 'You receive',
      amountMinor: item.outstandingMinor,
      color: getCrewIdentityColor(item.otherMember.colorIndex, currentTheme),
      textColorClass: 'lend-text-green',
    }));
  }, [mySummary, currentTheme]);

  // Chart 3: Net by crewmate (each person once using their trip identity color)
  const netSegments: DonutSegment[] = useMemo(() => {
    return myNetByPerson
      .filter((item) => item.netSignedMinor !== 0)
      .map((item) => {
        const isReceive = item.netSignedMinor > 0;
        return {
          key: `net-${item.otherMember.id}`,
          memberId: item.otherMember.id,
          label: item.otherMember.name,
          directionLabel: isReceive ? '+ Receive' : '- Pay',
          amountMinor: item.absMinor,
          color: getCrewIdentityColor(item.otherMember.colorIndex, currentTheme),
          textColorClass: isReceive ? 'lend-text-green' : 'lend-text-red',
        };
      });
  }, [myNetByPerson, currentTheme]);

  const zeroNetPairs = useMemo(
    () => myNetByPerson.filter((item) => item.netSignedMinor === 0),
    [myNetByPerson]
  );

  function openMyPairDetail(
    otherMemberId: string,
    returnTo: 'overview' | 'total-breakdown'
  ) {
    if (!myCrewMember) return;
    setRecordOpen(false);
    setRecordError('');
    setPartialInput('');
    setSubView({
      kind: 'pair',
      primaryMemberId: myCrewMember.id,
      otherMemberId,
      returnTo,
    });
  }

  function handleConfirmReceipt(paymentId: string) {
    if (isSubmitting) return;
    setIsSubmitting(true);
    tripRepository.confirmSettlementPayment(trip.id, paymentId, viewerId);
    playSoundEvent('settlement_completed');
    reloadData();
    setIsSubmitting(false);
  }

  function handleRecordPayment(
    e: FormEvent,
    fromMember: TripCrewMember,
    toMember: TripCrewMember,
    availableMinor: number
  ) {
    e.preventDefault();
    if (isSubmitting) return;

    const amountMinor =
      recordMode === 'full'
        ? availableMinor
        : parseMajorToMinor(partialInput, currency) ?? 0;

    if (amountMinor <= 0 || amountMinor > availableMinor) {
      setRecordError(
        `Enter an amount between ${formatMinorCurrency(1, currency)} and ${formatMinorCurrency(availableMinor, currency)}.`
      );
      return;
    }

    setRecordError('');
    setIsSubmitting(true);
    const recorded = tripRepository.recordSettlementPayment({
      tripId: trip.id,
      fromMemberId: fromMember.id,
      fromMemberName: fromMember.name,
      toMemberId: toMember.id,
      toMemberName: toMember.name,
      amountMinor,
      createdByViewerId: viewerId,
    });
    if (recorded) {
      playSoundEvent('settlement_recorded');
    }
    setIsSubmitting(false);
    setRecordOpen(false);
    setPartialInput('');
    reloadData();
  }

  // SUBVIEW: Total Outstanding Breakdown (with Net settlement above You owe / You're owed)
  if (subView.kind === 'total-breakdown') {
    return (
      <section
        className={`screen-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
        aria-label="Outstanding breakdown"
      >
        <div className="subscreen-topbar">
          <button
            type="button"
            className="back-btn"
            onClick={() => setSubView({ kind: 'overview' })}
          >
            <ArrowLeft size={16} />
            <span>Back</span>
          </button>
          <span className="preview-badge">{currency}</span>
        </div>

        <h1 className="page-title-serif" style={{ margin: '0 0 12px' }}>
          My Outstanding
        </h1>

        <div className="form-card" style={{ marginBottom: '14px' }}>
          <div style={{ fontSize: '13px', color: 'var(--ink-muted)' }}>Total outstanding</div>
          <div
            className={`tabular-nums ${isAllSettled ? 'settle-text-purple' : ''}`}
            style={{ fontSize: '30px', lineHeight: '36px', fontWeight: 700, margin: '2px 0 4px' }}
          >
            {formatMinorCurrency(totalOutstandingMinor, currency)}
          </div>
          <div style={{ fontSize: '14px' }}>
            <span className="lend-text-red" style={{ fontWeight: 600 }}>You owe</span>{' '}
            <strong className="tabular-nums">{formatMinorCurrency(totalYouOweMinor, currency)}</strong>{' '}
            ·{' '}
            <span className="lend-text-green" style={{ fontWeight: 600 }}>You’re owed</span>{' '}
            <strong className="tabular-nums">{formatMinorCurrency(totalYouAreOwedMinor, currency)}</strong>
          </div>
        </div>

        {/* Net settlement section ABOVE To receive / You owe */}
        <h2 className="settle-section-heading">Net settlement</h2>
        <div className="settle-pair-list" style={{ marginBottom: '16px' }}>
          {myNetByPerson.map((item) => (
            <button
              key={`net-row-${item.otherMember.id}`}
              type="button"
              className="settle-pair-row"
              onClick={() => openMyPairDetail(item.otherMember.id, 'total-breakdown')}
            >
              <span style={{ fontWeight: 600, fontSize: '15px' }}>{item.otherMember.name}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {item.netSignedMinor > 0 ? (
                  <>
                    <span className="lend-text-green" style={{ fontWeight: 600, fontSize: '13px' }}>
                      You receive
                    </span>
                    <span className="tabular-nums" style={{ fontWeight: 700 }}>
                      +{formatMinorCurrency(item.absMinor, currency)}
                    </span>
                  </>
                ) : item.netSignedMinor < 0 ? (
                  <>
                    <span className="lend-text-red" style={{ fontWeight: 600, fontSize: '13px' }}>
                      You pay
                    </span>
                    <span className="tabular-nums" style={{ fontWeight: 700 }}>
                      -{formatMinorCurrency(item.absMinor, currency)}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="settle-text-purple" style={{ fontWeight: 600, fontSize: '13px' }}>
                      Settled
                    </span>
                    <span className="tabular-nums" style={{ fontWeight: 700 }}>
                      {formatMinorCurrency(0, currency)}
                    </span>
                  </>
                )}
                <ChevronRight size={16} color="var(--ink-muted)" />
              </div>
            </button>
          ))}
        </div>

        <h2 className="settle-section-heading lend-text-green">You’re owed</h2>
        {(!mySummary || mySummary.receiveList.length === 0) ? (
          <div className="form-card" style={{ marginBottom: '14px', padding: '14px' }}>
            <span style={{ fontSize: '14px', color: 'var(--ink-muted)' }}>
              Nobody owes you right now.
            </span>
          </div>
        ) : (
          <div className="settle-pair-list" style={{ marginBottom: '16px' }}>
            {mySummary.receiveList.map((item) => (
              <button
                key={item.otherMember.id}
                type="button"
                className="settle-pair-row"
                onClick={() => openMyPairDetail(item.otherMember.id, 'total-breakdown')}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: '15px' }}>{item.otherMember.name}</div>
                  {item.awaitingMinor > 0 && (
                    <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                      {formatMinorCurrency(item.awaitingMinor, currency)} awaiting your confirmation
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="lend-text-green" style={{ fontWeight: 600, fontSize: '13px' }}>
                    You receive
                  </span>
                  <span className="tabular-nums" style={{ fontWeight: 700 }}>
                    {formatMinorCurrency(item.outstandingMinor, currency)}
                  </span>
                  <ChevronRight size={16} color="var(--ink-muted)" />
                </div>
              </button>
            ))}
          </div>
        )}

        <h2 className="settle-section-heading lend-text-red">You owe</h2>
        {(!mySummary || mySummary.payList.length === 0) ? (
          <div className="form-card" style={{ padding: '14px' }}>
            <span style={{ fontSize: '14px', color: 'var(--ink-muted)' }}>
              Nothing to pay right now.
            </span>
          </div>
        ) : (
          <div className="settle-pair-list">
            {mySummary.payList.map((item) => (
              <button
                key={item.otherMember.id}
                type="button"
                className="settle-pair-row"
                onClick={() => openMyPairDetail(item.otherMember.id, 'total-breakdown')}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: '15px' }}>{item.otherMember.name}</div>
                  {item.awaitingMinor > 0 && (
                    <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                      {formatMinorCurrency(item.awaitingMinor, currency)} awaiting confirmation
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="lend-text-red" style={{ fontWeight: 600, fontSize: '13px' }}>
                    You pay
                  </span>
                  <span className="tabular-nums" style={{ fontWeight: 700 }}>
                    {formatMinorCurrency(item.outstandingMinor, currency)}
                  </span>
                  <ChevronRight size={16} color="var(--ink-muted)" />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    );
  }

  // SUBVIEW: Crew Member Breakdown (Net settlement above To receive & To pay; no personal charts)
  if (subView.kind === 'member') {
    const memberSummary = snapshot.crewSummaries.find(
      (s) => s.member.id === subView.memberId
    );
    if (!memberSummary) {
      setSubView({ kind: 'overview' });
      return null;
    }

    const memberNetList = getNetByPersonList(memberSummary.member.id);

    return (
      <section
        className={`screen-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
        aria-label={`${memberSummary.member.name} settlement`}
      >
        <div className="subscreen-topbar">
          <button
            type="button"
            className="back-btn"
            onClick={() => setSubView({ kind: 'overview' })}
          >
            <ArrowLeft size={16} />
            <span>Back</span>
          </button>
          <span className="preview-badge">Shared breakdown</span>
        </div>

        <h1 className="page-title-serif" style={{ margin: '0 0 12px' }}>
          {memberSummary.member.name}
        </h1>

        <div className="form-card" style={{ marginBottom: '14px' }}>
          <div className="settle-kv-row">
            <span>Paid</span>
            <strong className="tabular-nums">
              {formatMinorCurrency(memberSummary.paidMinor, currency)}
            </strong>
          </div>
          <div className="settle-kv-row" style={{ marginBottom: 0 }}>
            <span>Share Consumed</span>
            <strong className="tabular-nums">
              {formatMinorCurrency(memberSummary.consumedMinor, currency)}
            </strong>
          </div>
        </div>

        {/* Net settlement ABOVE To receive */}
        <h2 className="settle-section-heading">Net settlement</h2>
        <div className="settle-pair-list" style={{ marginBottom: '16px' }}>
          {memberNetList.map((item) => (
            <button
              key={`mem-net-${item.otherMember.id}`}
              type="button"
              className="settle-pair-row"
              onClick={() => {
                setRecordOpen(false);
                setSubView({
                  kind: 'pair',
                  primaryMemberId: memberSummary.member.id,
                  otherMemberId: item.otherMember.id,
                  returnTo: 'member',
                });
              }}
            >
              <span style={{ fontWeight: 600 }}>{item.otherMember.name}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {item.netSignedMinor > 0 ? (
                  <>
                    <span className="lend-text-green" style={{ fontWeight: 600, fontSize: '13px' }}>
                      Receives
                    </span>
                    <span className="tabular-nums" style={{ fontWeight: 700 }}>
                      +{formatMinorCurrency(item.absMinor, currency)}
                    </span>
                  </>
                ) : item.netSignedMinor < 0 ? (
                  <>
                    <span className="lend-text-red" style={{ fontWeight: 600, fontSize: '13px' }}>
                      Pays
                    </span>
                    <span className="tabular-nums" style={{ fontWeight: 700 }}>
                      -{formatMinorCurrency(item.absMinor, currency)}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="settle-text-purple" style={{ fontWeight: 600, fontSize: '13px' }}>
                      Settled
                    </span>
                    <span className="tabular-nums" style={{ fontWeight: 700 }}>
                      {formatMinorCurrency(0, currency)}
                    </span>
                  </>
                )}
                <ChevronRight size={16} color="var(--ink-muted)" />
              </div>
            </button>
          ))}
        </div>

        <h2 className="settle-section-heading lend-text-green">To receive</h2>
        {memberSummary.receiveList.length === 0 ? (
          <div className="form-card" style={{ marginBottom: '14px', padding: '14px' }}>
            <span style={{ fontSize: '14px', color: 'var(--ink-muted)' }}>
              No incoming amounts.
            </span>
          </div>
        ) : (
          <div className="settle-pair-list" style={{ marginBottom: '16px' }}>
            {memberSummary.receiveList.map((item) => (
              <button
                key={item.otherMember.id}
                type="button"
                className="settle-pair-row"
                onClick={() => {
                  setRecordOpen(false);
                  setSubView({
                    kind: 'pair',
                    primaryMemberId: memberSummary.member.id,
                    otherMemberId: item.otherMember.id,
                    returnTo: 'member',
                  });
                }}
              >
                <span style={{ fontWeight: 600 }}>{item.otherMember.name}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="lend-text-green" style={{ fontWeight: 600, fontSize: '13px' }}>
                    Receive
                  </span>
                  <span className="tabular-nums" style={{ fontWeight: 700 }}>
                    {formatMinorCurrency(item.outstandingMinor, currency)}
                  </span>
                  <ChevronRight size={16} color="var(--ink-muted)" />
                </div>
              </button>
            ))}
          </div>
        )}

        <h2 className="settle-section-heading lend-text-red">To pay</h2>
        {memberSummary.payList.length === 0 ? (
          <div className="form-card" style={{ padding: '14px' }}>
            <span style={{ fontSize: '14px', color: 'var(--ink-muted)' }}>
              No outgoing amounts.
            </span>
          </div>
        ) : (
          <div className="settle-pair-list">
            {memberSummary.payList.map((item) => (
              <button
                key={item.otherMember.id}
                type="button"
                className="settle-pair-row"
                onClick={() => {
                  setRecordOpen(false);
                  setSubView({
                    kind: 'pair',
                    primaryMemberId: memberSummary.member.id,
                    otherMemberId: item.otherMember.id,
                    returnTo: 'member',
                  });
                }}
              >
                <span style={{ fontWeight: 600 }}>{item.otherMember.name}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="lend-text-red" style={{ fontWeight: 600, fontSize: '13px' }}>
                    Pay
                  </span>
                  <span className="tabular-nums" style={{ fontWeight: 700 }}>
                    {formatMinorCurrency(item.outstandingMinor, currency)}
                  </span>
                  <ChevronRight size={16} color="var(--ink-muted)" />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    );
  }

  // SUBVIEW: Pair Detail
  if (subView.kind === 'pair') {
    const pair = snapshot.getPairDetail(subView.primaryMemberId, subView.otherMemberId);
    if (!pair) {
      setSubView({ kind: 'overview' });
      return null;
    }

    const viewerIsPrimary = myCrewMember?.id === pair.viewerMember.id;
    const viewerIsOther = myCrewMember?.id === pair.otherMember.id;
    const viewerIsInvolved = viewerIsPrimary || viewerIsOther;

    const senderForViewer = viewerIsPrimary ? pair.viewerMember : pair.otherMember;
    const recipientForViewer = viewerIsPrimary ? pair.otherMember : pair.viewerMember;
    const viewerPayOutstanding = viewerIsPrimary
      ? pair.toPayOutstandingMinor
      : pair.toReceiveOutstandingMinor;
    const viewerPayAwaiting = viewerIsPrimary
      ? pair.toPayAwaitingMinor
      : pair.toReceiveAwaitingMinor;
    const viewerPayAvailable = Math.max(0, viewerPayOutstanding - viewerPayAwaiting);

    const viewerAwaitingReceipt = pair.payments.filter(
      (p) =>
        p.status === 'awaiting_confirmation' &&
        myCrewMember &&
        p.toMemberId === myCrewMember.id
    );

    const netColorClass =
      pair.netSignedMinor > 0
        ? 'lend-text-green'
        : pair.netSignedMinor < 0
          ? 'lend-text-red'
          : 'settle-text-purple';

    const netDirectionLabel =
      pair.netSignedMinor > 0
        ? 'You receive'
        : pair.netSignedMinor < 0
          ? 'You pay'
          : 'Settled';

    return (
      <section
        className={`screen-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
        aria-label="Pair settlement detail"
      >
        <div className="subscreen-topbar">
          <button
            type="button"
            className="back-btn"
            onClick={() => {
              if (subView.returnTo === 'total-breakdown') {
                setSubView({ kind: 'total-breakdown' });
              } else if (subView.returnTo === 'member') {
                setSubView({ kind: 'member', memberId: subView.primaryMemberId });
              } else {
                setSubView({ kind: 'overview' });
              }
            }}
          >
            <ArrowLeft size={16} />
            <span>Back</span>
          </button>
          {!viewerIsInvolved && <span className="preview-badge">Read-only</span>}
        </div>

        <h1
          className="page-title-serif"
          style={{ margin: '0 0 12px', fontSize: '30px', lineHeight: '34px' }}
        >
          {pair.viewerMember.name} &amp; {pair.otherMember.name}
        </h1>

        <div className="my-totals-grid" style={{ marginBottom: '14px' }}>
          <div className="my-total-box">
            <span className="my-total-label lend-text-red" style={{ fontWeight: 600 }}>
              Amount to pay
            </span>
            <strong className="my-total-val tabular-nums">
              {formatMinorCurrency(pair.toPayOutstandingMinor, currency)}
            </strong>
          </div>
          <div className="my-total-box">
            <span className="my-total-label lend-text-green" style={{ fontWeight: 600 }}>
              Amount to receive
            </span>
            <strong className="my-total-val tabular-nums">
              {formatMinorCurrency(pair.toReceiveOutstandingMinor, currency)}
            </strong>
          </div>
          <div className="my-total-box">
            <span className={`my-total-label ${netColorClass}`} style={{ fontWeight: 600 }}>
              Net ({netDirectionLabel})
            </span>
            <strong className="my-total-val tabular-nums">
              {pair.netSignedMinor > 0 ? '+' : pair.netSignedMinor < 0 ? '-' : ''}
              {formatMinorCurrency(Math.abs(pair.netSignedMinor), currency)}
            </strong>
          </div>
        </div>

        <h2 className="settle-section-heading">Why this amount?</h2>
        {pair.sourceBills.length === 0 ? (
          <div className="form-card" style={{ marginBottom: '14px', padding: '14px' }}>
            <span style={{ fontSize: '14px', color: 'var(--ink-muted)' }}>
              No shared bills between these crewmates.
            </span>
          </div>
        ) : (
          <div className="expense-list" style={{ marginBottom: '14px' }}>
            {pair.sourceBills.map((bill) => (
              <div
                key={`${bill.expenseId}-${bill.direction}`}
                className="form-card"
                style={{ padding: '12px' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '15px' }}>{bill.title}</div>
                    <div style={{ fontSize: '12.5px', color: 'var(--ink-muted)' }}>
                      {formatShortDate(bill.occurredAt)} · Paid by {bill.payerLabel} (
                      {formatMinorCurrency(bill.billAmountMinor, currency)})
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div
                      className={
                        bill.direction === 'they_owe' ? 'lend-text-green' : 'lend-text-red'
                      }
                      style={{ fontSize: '11.5px', fontWeight: 600 }}
                    >
                      {bill.direction === 'they_owe' ? 'You receive' : 'You pay'}
                    </div>
                    <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '14.5px' }}>
                      {formatMinorCurrency(bill.impactMinor, currency)}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="splitwise-link-btn"
                  onClick={onOpenSpendingBill}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    marginTop: '4px',
                  }}
                >
                  <span>View in Spending</span>
                  <ExternalLink size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="form-card" style={{ marginBottom: '14px' }}>
          {viewerIsInvolved && viewerPayOutstanding > 0 && (
            <div style={{ marginBottom: '12px' }}>
              <div className="settle-kv-row">
                <span className="lend-text-red" style={{ fontWeight: 600 }}>
                  Officially outstanding
                </span>
                <strong className="tabular-nums">
                  {formatMinorCurrency(viewerPayOutstanding, currency)}
                </strong>
              </div>
              {viewerPayAwaiting > 0 && (
                <div className="settle-kv-row">
                  <span>Awaiting confirmation</span>
                  <strong className="tabular-nums">
                    {formatMinorCurrency(viewerPayAwaiting, currency)}
                  </strong>
                </div>
              )}
              <div className="settle-kv-row" style={{ marginBottom: '10px' }}>
                <span>Still available to send</span>
                <strong className="tabular-nums">
                  {formatMinorCurrency(viewerPayAvailable, currency)}
                </strong>
              </div>

              {viewerPayAvailable > 0 && !recordOpen && (
                <button
                  type="button"
                  className="primary-btn"
                  style={{ marginTop: 0 }}
                  onClick={() => {
                    setRecordMode('full');
                    setPartialInput('');
                    setRecordError('');
                    setRecordOpen(true);
                  }}
                >
                  <Check size={17} />
                  <span>Record settlement</span>
                </button>
              )}

              {recordOpen && viewerPayAvailable > 0 && (
                <form
                  className="record-settle-box"
                  onSubmit={(e) =>
                    handleRecordPayment(
                      e,
                      senderForViewer,
                      recipientForViewer,
                      viewerPayAvailable
                    )
                  }
                >
                  <div className="mini-segment" style={{ width: '100%', marginBottom: '10px' }}>
                    <button
                      type="button"
                      className={`mini-seg-btn ${recordMode === 'full' ? 'mini-seg-btn--active' : ''}`}
                      style={{ flex: 1 }}
                      onClick={() => setRecordMode('full')}
                    >
                      Clear full · {formatMinorCurrency(viewerPayAvailable, currency)}
                    </button>
                    <button
                      type="button"
                      className={`mini-seg-btn ${recordMode === 'partial' ? 'mini-seg-btn--active' : ''}`}
                      style={{ flex: 1 }}
                      onClick={() => setRecordMode('partial')}
                    >
                      Record partial
                    </button>
                  </div>

                  {recordMode === 'partial' && (
                    <div className="field-group">
                      <label className="field-label" htmlFor="partial-settle-amt">
                        Partial amount ({currency})
                      </label>
                      <input
                        id="partial-settle-amt"
                        type="number"
                        step="0.01"
                        min="0"
                        className="field-input tabular-nums"
                        placeholder="0.00"
                        value={partialInput}
                        onChange={(e) => setPartialInput(e.target.value)}
                        autoFocus
                      />
                    </div>
                  )}

                  {recordError && <div className="field-error">{recordError}</div>}

                  <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => setRecordOpen(false)}
                    >
                      Cancel
                    </button>
                    <button type="submit" className="primary-btn" style={{ marginTop: 0 }}>
                      I’ve paid
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Recipient Confirmation Prompt */}
          {viewerAwaitingReceipt.length > 0 && (
            <div className="confirm-receipt-list">
              {viewerAwaitingReceipt.map((p) => (
                <div key={p.id} className="confirm-receipt-card">
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '14px' }}>
                      {p.fromMemberName} recorded{' '}
                      <span className="tabular-nums">
                        {formatMinorCurrency(p.amountMinor, currency)}
                      </span>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                      Awaiting your confirmation · {formatShortDate(p.createdAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="confirm-received-btn"
                    onClick={() => handleConfirmReceipt(p.id)}
                  >
                    I received it
                  </button>
                </div>
              ))}
            </div>
          )}

          <h3 style={{ margin: '8px 0 8px', fontSize: '14px', fontWeight: 700 }}>
            Payment history
          </h3>
          {pair.payments.length === 0 ? (
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--ink-muted)' }}>
              No recorded payments between you yet.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {pair.payments.map((p) => (
                <div key={p.id} className="split-share-pill">
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '13.5px' }}>
                      {p.fromMemberName} → {p.toMemberName}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                      {p.status === 'confirmed'
                        ? `Confirmed ${formatShortDate(p.confirmedAt ?? p.createdAt)}`
                        : `Awaiting confirmation · ${formatShortDate(p.createdAt)}`}
                    </div>
                  </div>
                  <span className="tabular-nums" style={{ fontWeight: 700 }}>
                    {formatMinorCurrency(p.amountMinor, currency)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    );
  }

  // MAIN VIEW: Settlement Overview
  const signedNetCenterText =
    myOverallNetMinor > 0
      ? `+${formatMinorCurrency(myOverallNetMinor, currency)}`
      : myOverallNetMinor < 0
        ? `-${formatMinorCurrency(Math.abs(myOverallNetMinor), currency)}`
        : formatMinorCurrency(0, currency);

  return (
    <section
      className={embedded ? '' : `screen-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label="Settlement"
    >
      {!embedded && (
        <>
          <div className="subscreen-topbar">
            <button type="button" className="back-btn" onClick={onBackToTrip}>
              <ArrowLeft size={16} />
              <span>Back</span>
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span
                className="preview-badge"
                style={{ display: 'inline-block', maxWidth: '132px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                {trip.name} · {currency}
              </span>
              {trip.status === 'completed' ? (
                <span className="status-pill status-pill--completed">
                  <Lock size={11} />
                  Closed
                </span>
              ) : isAdmin ? (
                <button
                  type="button"
                  className="back-btn"
                  style={{ minHeight: '30px', padding: '4px 10px', fontSize: '12px', fontWeight: 700 }}
                  onClick={() => setCloseConfirmOpen(true)}
                >
                  Close Trip
                </button>
              ) : null}
            </div>
          </div>

          <h1 className="page-title-serif" style={{ margin: '0 0 10px' }}>
            Settlement
          </h1>
        </>
      )}

      <div
        className="spending-tabs"
        role="tablist"
        aria-label="Settlement views"
        style={{ marginBottom: '12px', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '6px' }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={overviewTab === 'overview'}
          className={`spending-tab-btn ${overviewTab === 'overview' ? 'spending-tab-btn--active' : ''}`}
          style={{ fontSize: '12.5px', padding: '0 6px' }}
          onClick={() => setOverviewTab('overview')}
        >
          Overview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={overviewTab === 'simplified'}
          className={`spending-tab-btn ${overviewTab === 'simplified' ? 'spending-tab-btn--active' : ''}`}
          style={{ fontSize: '12.5px', padding: '0 6px' }}
          onClick={() => setOverviewTab('simplified')}
        >
          Simplified Plan
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={overviewTab === 'analysis'}
          className={`spending-tab-btn ${overviewTab === 'analysis' ? 'spending-tab-btn--active' : ''}`}
          style={{ fontSize: '12.5px', padding: '0 6px' }}
          onClick={() => setOverviewTab('analysis')}
        >
          Trip Analysis
        </button>
      </div>

      {overviewTab === 'simplified' && (
        <div className="form-card" style={{ marginBottom: '14px' }}>
          <h2 className="settle-section-heading" style={{ marginTop: 0 }}>
            Minimised Settlement Plan
          </h2>
          <p style={{ margin: '0 0 12px', fontSize: '13px', color: 'var(--ink-muted)' }}>
            Collapses circular debts (A → B → C → A) into the fewest transfers needed to settle everyone.
          </p>
          {snapshot.simplifiedTransfers.length === 0 ? (
            <div className="outstanding-all-settled settle-text-purple">
              <CheckCircle2 size={20} />
              <span>All settled! Zero transfers needed.</span>
            </div>
          ) : (
            <div className="settle-pair-list">
              {snapshot.simplifiedTransfers.map((tr, i) => (
                <div key={`${tr.fromMember.id}-${tr.toMember.id}-${i}`} className="settle-pair-row" style={{ cursor: 'default' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', fontWeight: 600 }}>
                    <span className="lend-text-red">{tr.fromMember.name}</span>
                    <ArrowRight size={14} color="var(--ink-muted)" />
                    <span className="lend-text-green">{tr.toMember.name}</span>
                  </div>
                  <strong className="tabular-nums">{formatMinorCurrency(tr.amountMinor, currency)}</strong>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {overviewTab === 'analysis' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '14px' }}>
          <div className="my-totals-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div className="my-total-box my-total-box--highlight">
              <span className="my-total-label">Total Trip Cost</span>
              <strong className="my-total-val tabular-nums">
                {formatMinorCurrency(analysis.totalCostMinor, currency)}
              </strong>
            </div>
            <div className="my-total-box">
              <span className="my-total-label">Avg / Traveller</span>
              <strong className="my-total-val tabular-nums">
                {formatMinorCurrency(analysis.perPersonAvgMinor, currency)}
              </strong>
            </div>
          </div>

          <div className="form-card">
            <h2 className="settle-section-heading" style={{ marginTop: 0 }}>
              Category-wise Breakdown
            </h2>
            {analysis.categoryBreakdown.length === 0 ? (
              <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--ink-muted)' }}>
                No group expenses recorded yet.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {analysis.categoryBreakdown.map((cat) => (
                  <div key={cat.category} className="compare-bar-row">
                    <span className="compare-bar-label" style={{ minWidth: '82px' }}>
                      {cat.category}
                    </span>
                    <div className="compare-bar-track">
                      <div
                        className="compare-bar-fill compare-bar-fill--paid"
                        style={{ width: `${Math.max(4, cat.percent)}%` }}
                      />
                    </div>
                    <span className="compare-bar-val tabular-nums" style={{ minWidth: '88px', textAlign: 'right' }}>
                      {formatMinorCurrency(cat.amountMinor, currency)} ({cat.percent}%)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="form-card">
            <h2 className="settle-section-heading" style={{ marginTop: 0 }}>
              Day-wise Spending Trend
            </h2>
            {analysis.dayWiseTrend.length === 0 ? (
              <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--ink-muted)' }}>
                No dated expenses recorded yet.
              </p>
            ) : (
              (() => {
                const maxDay = Math.max(1, ...analysis.dayWiseTrend.map((d) => d.amountMinor));
                return (
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px', height: '130px', paddingTop: '12px', overflowX: 'auto' }}>
                    {analysis.dayWiseTrend.map((day) => {
                      const pct = Math.max(10, Math.round((day.amountMinor / maxDay) * 100));
                      return (
                        <div
                          key={day.dateKey}
                          style={{
                            flex: '1 0 48px',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: '4px',
                            height: '100%',
                            justifyContent: 'flex-end',
                          }}
                        >
                          <span className="tabular-nums" style={{ fontSize: '10.5px', color: 'var(--ink-muted)' }}>
                            {formatMinorCurrency(day.amountMinor, currency)}
                          </span>
                          <div
                            style={{
                              width: '24px',
                              height: `${pct * 0.72}%`,
                              borderRadius: '6px 6px 2px 2px',
                              backgroundColor: 'var(--route)',
                            }}
                          />
                          <span style={{ fontSize: '11px', fontWeight: 600 }}>{day.label}</span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()
            )}
          </div>

          <div className="form-card">
            <h2 className="settle-section-heading" style={{ marginTop: 0 }}>
              Minimised Settlement Plan
            </h2>
            {snapshot.simplifiedTransfers.length === 0 ? (
              <p style={{ margin: '0 0 10px', fontSize: '13.5px', color: 'var(--ink-muted)' }}>
                All settled! Zero transfers needed.
              </p>
            ) : (
              <div className="settle-pair-list" style={{ marginBottom: '10px' }}>
                {snapshot.simplifiedTransfers.map((tr, i) => (
                  <div key={`an-${tr.fromMember.id}-${tr.toMember.id}-${i}`} className="settle-pair-row" style={{ cursor: 'default' }}>
                    <span>
                      <strong className="lend-text-red">{tr.fromMember.name}</strong> pays{' '}
                      <strong className="lend-text-green">{tr.toMember.name}</strong>
                    </span>
                    <strong className="tabular-nums">{formatMinorCurrency(tr.amountMinor, currency)}</strong>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="secondary-btn"
                style={{ flex: 1, minHeight: '38px', fontSize: '13px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                onClick={() => {
                  const lines = [
                    `${trip.name} (${trip.startLocation} -> ${trip.endLocation})`,
                    `Total Cost: ${formatMinorCurrency(analysis.totalCostMinor, currency)} | Avg/Person: ${formatMinorCurrency(analysis.perPersonAvgMinor, currency)}`,
                    '',
                    'Settlement Plan:',
                    ...(snapshot.simplifiedTransfers.length === 0
                      ? ['All settled!']
                      : snapshot.simplifiedTransfers.map(
                          (t) =>
                            `- ${t.fromMember.name} pays ${t.toMember.name}: ${formatMinorCurrency(t.amountMinor, currency)}`
                        )),
                  ];
                  void navigator.clipboard?.writeText(lines.join('\n'));
                  setCopiedSummary(true);
                  window.setTimeout(() => setCopiedSummary(false), 1800);
                }}
              >
                {copiedSummary ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedSummary ? 'Copied Summary!' : 'Copy Summary'}</span>
              </button>

              <button
                type="button"
                className="secondary-btn"
                style={{ flex: 1, minHeight: '38px', fontSize: '13px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                onClick={() => {
                  const rows = [
                    ['Type', 'Title/From', 'Category/To', 'Amount', 'Currency', 'Date'],
                    ...groupExpenses.map((e) => [
                      e.scope,
                      `"${e.title.replace(/"/g, '""')}"`,
                      e.category,
                      (e.amountMinor / 100).toFixed(2),
                      e.currency ?? currency,
                      e.occurredAt,
                    ]),
                    ...snapshot.simplifiedTransfers.map((t) => [
                      'settlement',
                      t.fromMember.name,
                      t.toMember.name,
                      (t.amountMinor / 100).toFixed(2),
                      currency,
                      '',
                    ]),
                  ];
                  const csv = rows.map((r) => r.join(',')).join('\n');
                  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${trip.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-settlement.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
              >
                <Download size={14} />
                <span>Export CSV</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {overviewTab === 'overview' && (
      <>

      {/* Recipient Awaiting Settlement Banner (shown prominently when viewer has incoming payments to confirm) */}
      {incomingAwaiting.length > 0 && (
        <div className="awaiting-banner-wrap" aria-label="Needs your confirmation">
          <h2 className="settle-section-heading" style={{ marginBottom: '8px' }}>
            Awaiting your confirmation
          </h2>
          <div className="confirm-receipt-list">
            {incomingAwaiting.map((p) => (
              <div key={p.id} className="confirm-receipt-card">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                    <Clock size={14} color="var(--route)" />
                    <span>
                      {p.fromMemberName} paid you{' '}
                      <span className="tabular-nums">
                        {formatMinorCurrency(p.amountMinor, currency)}
                      </span>
                    </span>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                    Recorded {formatShortDate(p.createdAt)} · Confirm once received
                  </div>
                </div>
                <button
                  type="button"
                  className="confirm-received-btn"
                  data-sound="none"
                  onClick={() => handleConfirmReceipt(p.id)}
                >
                  I received it
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 1. Tappable "My outstanding settlement" Card */}
      <button
        type="button"
        className="outstanding-hero-card"
        onClick={() => setSubView({ kind: 'total-breakdown' })}
        aria-label="Open person-by-person outstanding breakdown"
      >
        <div className="outstanding-hero-top">
          <span className="outstanding-hero-eyebrow">My outstanding settlement</span>
          <ChevronRight size={18} color="var(--ink-muted)" />
        </div>

        {isAllSettled ? (
          <div className="outstanding-all-settled settle-text-purple">
            <CheckCircle2 size={24} />
            <span className="tabular-nums">{formatMinorCurrency(0, currency)} · All settled</span>
          </div>
        ) : (
          <>
            <div className="outstanding-hero-total tabular-nums">
              {formatMinorCurrency(totalOutstandingMinor, currency)}{' '}
              <span className="outstanding-hero-total-label">total outstanding</span>
            </div>

            <div className="outstanding-hero-split">
              <div className="outstanding-dir-box">
                <span className="outstanding-dir-label lend-text-red" style={{ fontWeight: 600 }}>
                  You owe
                </span>
                <strong className="tabular-nums">
                  {formatMinorCurrency(totalYouOweMinor, currency)}
                </strong>
              </div>
              <div className="outstanding-dir-box">
                <span className="outstanding-dir-label lend-text-green" style={{ fontWeight: 600 }}>
                  You’re owed
                </span>
                <strong className="tabular-nums">
                  {formatMinorCurrency(totalYouAreOwedMinor, currency)}
                </strong>
              </div>
            </div>

            <div className="outstanding-hero-sub tabular-nums">
              <span className="lend-text-red">You pay</span>{' '}
              {formatMinorCurrency(totalYouOweMinor, currency)} ·{' '}
              <span className="lend-text-green">You receive</span>{' '}
              {formatMinorCurrency(totalYouAreOwedMinor, currency)}
            </div>
          </>
        )}
      </button>

      {/* 2. Three Personal Donut Charts: I owe & I'm owed in same horizontal row, Net by crewmate below */}
      <h2 className="settle-section-heading">My settlement breakdown</h2>
      <div className="settle-charts-row-2">
        <SettlementDonutChart
          title="I owe"
          currency={currency}
          segments={oweSegments}
          centerAmountText={formatMinorCurrency(totalYouOweMinor, currency)}
          centerSubText="You pay"
          centerTone="red"
          emptyMessage={`${formatMinorCurrency(0, currency)} · Clear`}
          compact
          onSelectMember={(memberId) => openMyPairDetail(memberId, 'overview')}
        />

        <SettlementDonutChart
          title="I’m owed"
          currency={currency}
          segments={owedSegments}
          centerAmountText={formatMinorCurrency(totalYouAreOwedMinor, currency)}
          centerSubText="You receive"
          centerTone="green"
          emptyMessage={`${formatMinorCurrency(0, currency)} · Clear`}
          compact
          onSelectMember={(memberId) => openMyPairDetail(memberId, 'overview')}
        />
      </div>

      {/* Chart 3: Net by crewmate (each person once: +, -, or 0) */}
      <div style={{ marginTop: '12px' }}>
        <SettlementDonutChart
          title="My net by crewmate"
          currency={currency}
          segments={netSegments}
          centerAmountText={signedNetCenterText}
          centerSubText={
            isAllSettled
              ? 'All settled'
              : myOverallNetMinor === 0
                ? 'Balanced overall'
                : 'Net balance'
          }
          centerTone={
            myOverallNetMinor > 0
              ? 'green'
              : myOverallNetMinor < 0
                ? 'red'
                : 'purple'
          }
          emptyMessage={`${formatMinorCurrency(0, currency)} · All settled`}
          emptyRingPurple
          onSelectMember={(memberId) => openMyPairDetail(memberId, 'overview')}
        />

        {zeroNetPairs.length > 0 && netSegments.length > 0 && (
          <div className="zero-net-row">
            {zeroNetPairs.map((z) => (
              <button
                key={`zero-${z.otherMember.id}`}
                type="button"
                className="zero-net-chip"
                onClick={() => openMyPairDetail(z.otherMember.id, 'overview')}
              >
                <span>{z.otherMember.name}</span>
                <span className="settle-text-purple" style={{ fontWeight: 600 }}>
                  Settled
                </span>
                <span className="tabular-nums">{formatMinorCurrency(0, currency)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 3. Crew Comparison (matching Crew parallelogram bars + Paid vs. Share Consumed) */}
      <h2 className="settle-section-heading" style={{ marginTop: '16px' }}>
        Paid vs. Share Consumed
      </h2>
      <div className="crew-compare-list">
        {snapshot.crewSummaries.map((summary) => {
          const paidPct = Math.round((summary.paidMinor / maxBarMinor) * 100);
          const consumedPct = Math.round((summary.consumedMinor / maxBarMinor) * 100);
          const colorSlot = summary.member.colorIndex % 5;

          return (
            <button
              key={summary.member.id}
              type="button"
              className="crew-compare-card"
              onClick={() =>
                setSubView({ kind: 'member', memberId: summary.member.id })
              }
            >
              {/* Same slanted Crew bar header */}
              <div className={`crew-bar crew-bar--color-${colorSlot} settle-crew-bar`}>
                <div className="crew-bar-inner">
                  <span className="crew-avatar" aria-hidden="true" style={{ width: '28px', height: '28px' }}>
                    <StickFigureAvatar />
                  </span>
                  <span className="crew-name" style={{ fontSize: '15px' }}>
                    {summary.member.name}
                  </span>
                  <span className="crew-compare-status tabular-nums">
                    {summary.totalToReceiveMinor === 0 && summary.totalToPayMinor === 0 ? (
                      <span className="settle-text-purple">Settled</span>
                    ) : (
                      <>
                        {summary.totalToReceiveMinor > 0 && (
                          <span>
                            <span className="lend-text-green">Receive</span>{' '}
                            {formatMinorCurrency(summary.totalToReceiveMinor, currency)}
                          </span>
                        )}
                        {summary.totalToReceiveMinor > 0 && summary.totalToPayMinor > 0 && ' · '}
                        {summary.totalToPayMinor > 0 && (
                          <span>
                            <span className="lend-text-red">Pay</span>{' '}
                            {formatMinorCurrency(summary.totalToPayMinor, currency)}
                          </span>
                        )}
                      </>
                    )}
                  </span>
                </div>
              </div>

              <div className="compare-bar-row">
                <span className="compare-bar-label">Paid</span>
                <div className="compare-bar-track">
                  <div
                    className="compare-bar-fill compare-bar-fill--paid"
                    style={{ width: `${paidPct}%` }}
                  />
                </div>
                <span className="compare-bar-val tabular-nums">
                  {formatMinorCurrency(summary.paidMinor, currency)}
                </span>
              </div>

              <div className="compare-bar-row">
                <span className="compare-bar-label">Consumed</span>
                <div className="compare-bar-track">
                  <div
                    className="compare-bar-fill compare-bar-fill--consumed"
                    style={{ width: `${consumedPct}%` }}
                  />
                </div>
                <span className="compare-bar-val tabular-nums">
                  {formatMinorCurrency(summary.consumedMinor, currency)}
                </span>
              </div>
            </button>
          );
        })}
      </div>
      </>
      )}

      {/* Close Trip Confirmation Modal */}
      {closeConfirmOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Close trip"
          onClick={() => setCloseConfirmOpen(false)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ margin: '0 0 8px', fontSize: '18px', fontWeight: 700 }}>
              Close “{trip.name}”?
            </h2>
            <p style={{ margin: '0 0 14px', fontSize: '14px', color: 'var(--ink-muted)' }}>
              Closing the trip locks new joins and new group expenses, and generates the final End-of-Trip Analysis and minimised settlement plan.
            </p>
            {closeError && (
              <div className="field-error" role="alert" style={{ marginBottom: '10px' }}>
                {closeError}
              </div>
            )}
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="secondary-btn"
                disabled={isClosing}
                onClick={() => {
                  setCloseConfirmOpen(false);
                  setCloseError('');
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-btn"
                style={{ marginTop: 0 }}
                disabled={isClosing}
                onClick={() => {
                  void (async () => {
                    setIsClosing(true);
                    setCloseError('');
                    const res = await tripRepository.closeTrip(trip.id, viewerId);
                    setIsClosing(false);
                    if (res.error) {
                      setCloseError(res.error);
                      return;
                    }
                    setCloseConfirmOpen(false);
                    setOverviewTab('analysis');
                    onTripClosed?.();
                  })();
                }}
              >
                {isClosing ? 'Closing…' : 'Close Trip'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
