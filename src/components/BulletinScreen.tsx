import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Megaphone, Trash2 } from 'lucide-react';
import { tripRepository } from '../services/tripRepository';
import type { Trip, TripNotice } from '../types/trip';

function formatDayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatDaySeparator(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });
}

function formatNoticeTimestamp(iso: string): string {
  const d = new Date(iso);
  const datePart = d.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });
  const timePart = d
    .toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
    .toLowerCase();
  return `${datePart} · ${timePart}`;
}

interface BulletinScreenProps {
  trip: Trip;
  isExiting: boolean;
  forceScrollBottomKey?: number;
  onBackToTrip: () => void;
  onOpenComposer: () => void;
}

export function BulletinScreen({
  trip,
  isExiting,
  forceScrollBottomKey = 0,
  onBackToTrip,
  onOpenComposer,
}: BulletinScreenProps) {
  const viewerId = tripRepository.getCurrentViewerId();
  const [notices, setNotices] = useState<TripNotice[]>(() =>
    tripRepository.getNotices(trip.id)
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteErrorId, setDeleteErrorId] = useState<string | null>(null);

  const feedRef = useRef<HTMLDivElement>(null);
  const prevCountRef = useRef(notices.length);
  const wasNearBottomRef = useRef(true);

  useEffect(() => {
    setNotices(tripRepository.getNotices(trip.id));
    setConfirmDeleteId(null);
  }, [trip.id]);

  // Scroll to bottom on initial open or after publishing a notice
  useLayoutEffect(() => {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [trip.id, forceScrollBottomKey]);

  // Preserve scroll position if reading older notices when a new one arrives
  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;
    if (notices.length > prevCountRef.current && wasNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
    prevCountRef.current = notices.length;
  }, [notices.length]);

  function handleFeedScroll() {
    const el = feedRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    wasNearBottomRef.current = distanceFromBottom < 48;
  }

  async function handleConfirmDelete(noticeId: string) {
    try {
      const next = await tripRepository.deleteNotice(trip.id, noticeId, viewerId);
      setNotices(next);
      setConfirmDeleteId(null);
      setDeleteErrorId(null);
    } catch {
      setDeleteErrorId(noticeId);
    }
  }

  return (
    <section
      className={`screen-panel bulletin-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label="Bulletin"
    >
      <div className="subscreen-topbar">
        <button type="button" className="back-btn" onClick={onBackToTrip}>
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>
        <button
          type="button"
          className="bulletin-write-pill"
          onClick={onOpenComposer}
          aria-label="Write a notice"
        >
          <Megaphone size={14} />
          <span>New notice</span>
        </button>
      </div>

      <h1 className="page-title-serif" style={{ margin: '0 0 12px' }}>
        Bulletin
      </h1>

      {deleteErrorId && (
        <div className="field-error" role="alert" style={{ marginBottom: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Couldn’t save</span>
          <button
            type="button"
            className="back-btn"
            style={{ minHeight: '26px', padding: '2px 8px', fontSize: '12px' }}
            onClick={() => void handleConfirmDelete(deleteErrorId)}
          >
            Retry
          </button>
        </div>
      )}

      {notices.length === 0 ? (
        <div className="form-card" style={{ textAlign: 'center', padding: '28px 18px' }}>
          <p style={{ margin: '0 0 14px', fontSize: '15px', color: 'var(--ink-muted)' }}>
            No notices yet
          </p>
          <button type="button" className="primary-btn" onClick={onOpenComposer}>
            <Megaphone size={17} />
            <span>Write the first notice</span>
          </button>
        </div>
      ) : (
        <div
          ref={feedRef}
          className="bulletin-feed"
          onScroll={handleFeedScroll}
          aria-label="Trip announcements"
        >
          {notices.map((notice, index) => {
            const prev = index > 0 ? notices[index - 1] : null;
            const showDateSep =
              !prev || formatDayKey(prev.createdAt) !== formatDayKey(notice.createdAt);
            const isAuthor = notice.authorId === viewerId;

            return (
              <div key={notice.id}>
                {showDateSep && (
                  <div className="bulletin-date-sep">
                    <span>{formatDaySeparator(notice.createdAt)}</span>
                  </div>
                )}

                <article className="bulletin-bubble">
                  <span className="bulletin-dot" aria-hidden="true" />
                  <div className="bulletin-bubble-content">
                    <div className="bulletin-meta-row">
                      <span className="bulletin-meta-text">
                        @{tripRepository.resolveMemberDisplayName(trip.id, notice.authorId)} · {formatNoticeTimestamp(notice.createdAt)}
                      </span>

                      {isAuthor && confirmDeleteId !== notice.id && (
                        <button
                          type="button"
                          className="bulletin-delete-btn"
                          onClick={() => setConfirmDeleteId(notice.id)}
                          aria-label="Delete notice"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>

                    <p className="bulletin-body">{notice.body}</p>

                    {isAuthor && confirmDeleteId === notice.id && (
                      <div className="bulletin-confirm-bar">
                        <span>Remove this notice?</span>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            className="bulletin-confirm-cancel"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="bulletin-confirm-delete"
                            onClick={() => handleConfirmDelete(notice.id)}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </article>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
