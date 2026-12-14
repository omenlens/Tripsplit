import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Camera,
  Check,
  Film,
  Image as ImageIcon,
  Lock,
  MapPin,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { tripRepository } from '../services/tripRepository';
import type { MemoryShareScope, Trip, TripMemoryItem } from '../types/trip';
import { getCrewIdentityColor } from '../utils/crewColors';
import { formatJoinedDateTime } from '../utils/dateTime';
import { playSoundEvent } from '../utils/soundEffects';

interface MemoriesScreenProps {
  trip: Trip;
  isExiting: boolean;
  onBackToTrip: () => void;
}

interface PendingUploadFile {
  fileName: string;
  mediaKind: 'image' | 'video';
  mimeType: string;
  dataUrl: string;
}

const MAX_VIDEO_BYTES = 4 * 1024 * 1024;

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Empty image data.'));
        return;
      }
      const img = new window.Image();
      img.onload = () => {
        const maxDim = 1080;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => resolve(src);
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

function readVideoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_VIDEO_BYTES) {
      reject(new Error(`Video "${file.name}" is over 4 MB. Please choose a shorter clip.`));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read video file.'));
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read video data.'));
      }
    };
    reader.readAsDataURL(file);
  });
}

export function MemoriesScreen({ trip, isExiting, onBackToTrip }: MemoriesScreenProps) {
  const viewerId = tripRepository.getCurrentViewerId();
  const currentTheme = tripRepository.getTheme();
  const crew = tripRepository.getActiveCrew(trip.id);
  const otherCrew = useMemo(
    () =>
      crew.filter(
        (m) =>
          (m.userId ?? '').toLowerCase() !== viewerId.toLowerCase() &&
          m.name.replace(/^@+/, '').toLowerCase() !== viewerId.toLowerCase()
      ),
    [crew, viewerId]
  );

  const destinationOptions = useMemo(() => {
    const list: Array<{ key: string; name: string }> = [
      { key: 'start', name: trip.startLocation },
      ...(trip.stops ?? []).map((s, idx) => ({
        key: s.id || `stop-${idx}`,
        name: s.name,
      })),
      { key: 'finish', name: trip.endLocation },
      { key: 'general', name: 'General Trip' },
    ];
    const seen = new Set<string>();
    return list.filter((d) => {
      const k = d.key;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [trip.startLocation, trip.stops, trip.endLocation]);

  const [refreshTick, setRefreshTick] = useState(0);
  const [destFilter, setDestFilter] = useState<string>('all');
  const [senderFilter, setSenderFilter] = useState<string>('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'personal' | 'shared'>('all');

  // Import modal state
  const [importOpen, setImportOpen] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<PendingUploadFile[]>([]);
  const [selectedDestKey, setSelectedDestKey] = useState<string>(destinationOptions[0]?.key ?? 'start');
  const [shareScope, setShareScope] = useState<MemoryShareScope>('everyone');
  const [targetMemberIds, setTargetMemberIds] = useState<string[]>([]);
  const [caption, setCaption] = useState('');
  const [importError, setImportError] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<TripMemoryItem | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const pendingOffers = useMemo(
    () => tripRepository.getPendingMemoryOffers(trip.id, viewerId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [trip.id, viewerId, refreshTick]
  );

  const visibleMemories = useMemo(
    () => tripRepository.getVisibleMemories(trip.id, viewerId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [trip.id, viewerId, refreshTick]
  );

  const uniqueSenders = useMemo(() => {
    const map = new Map<string, { userId: string; name: string; colorIndex: number }>();
    for (const m of visibleMemories) {
      if (!map.has(m.senderUserId)) {
        map.set(m.senderUserId, {
          userId: m.senderUserId,
          name: m.senderName,
          colorIndex: m.senderColorIndex,
        });
      }
    }
    return Array.from(map.values());
  }, [visibleMemories]);

  const filteredMemories = useMemo(() => {
    return visibleMemories.filter((m) => {
      if (destFilter !== 'all' && m.destinationKey !== destFilter) return false;
      if (senderFilter !== 'all' && m.senderUserId !== senderFilter) return false;
      if (scopeFilter === 'personal' && m.shareScope !== 'personal') return false;
      if (scopeFilter === 'shared' && m.shareScope === 'personal') return false;
      return true;
    });
  }, [visibleMemories, destFilter, senderFilter, scopeFilter]);

  // Group filtered memories by Destination box
  const groupedByDestination = useMemo(() => {
    const groups = new Map<string, { key: string; name: string; items: TripMemoryItem[] }>();
    for (const opt of destinationOptions) {
      groups.set(opt.key, { key: opt.key, name: opt.name, items: [] });
    }
    for (const item of filteredMemories) {
      const existing = groups.get(item.destinationKey);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(item.destinationKey, {
          key: item.destinationKey,
          name: item.destinationName,
          items: [item],
        });
      }
    }
    return Array.from(groups.values()).filter((g) => g.items.length > 0);
  }, [filteredMemories, destinationOptions]);

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setImportError('');
    const next: PendingUploadFile[] = [];
    try {
      for (const file of files) {
        if (file.type.startsWith('image/')) {
          const dataUrl = await compressImageToDataUrl(file);
          next.push({
            fileName: file.name,
            mediaKind: 'image',
            mimeType: 'image/jpeg',
            dataUrl,
          });
        } else if (file.type.startsWith('video/')) {
          const dataUrl = await readVideoToDataUrl(file);
          next.push({
            fileName: file.name,
            mediaKind: 'video',
            mimeType: file.type,
            dataUrl,
          });
        }
      }
      if (next.length === 0) {
        setImportError('Please select image or video files.');
        return;
      }
      setPendingFiles((prev) => [...prev, ...next]);
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Could not load selected media.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleSubmitImport(e: FormEvent) {
    e.preventDefault();
    if (pendingFiles.length === 0) {
      setImportError('Select at least one photo or video from your device.');
      return;
    }
    if (shareScope === 'specific' && targetMemberIds.length === 0) {
      setImportError('Select at least one crewmate to send this media to.');
      return;
    }
    const destObj =
      destinationOptions.find((d) => d.key === selectedDestKey) ?? destinationOptions[0];

    setIsImporting(true);
    setImportError('');
    try {
      for (const f of pendingFiles) {
        await tripRepository.addTripMemory(trip.id, {
          destinationKey: destObj.key,
          destinationName: destObj.name,
          mediaKind: f.mediaKind,
          mimeType: f.mimeType,
          dataUrl: f.dataUrl,
          caption,
          fileName: f.fileName,
          shareScope,
          targetMemberIds: shareScope === 'specific' ? targetMemberIds : undefined,
        });
      }
      playSoundEvent('page_open');
      setPendingFiles([]);
      setCaption('');
      setImportOpen(false);
      setRefreshTick((t) => t + 1);
    } catch (err: unknown) {
      setImportError(
        err instanceof Error
          ? err.message
          : 'Could not save media. Try fewer or smaller files.'
      );
    } finally {
      setIsImporting(false);
    }
  }

  async function handleOfferDecision(memoryId: string, decision: 'accepted' | 'declined') {
    await tripRepository.respondToMemoryOffer(trip.id, memoryId, decision, viewerId);
    playSoundEvent(decision === 'accepted' ? 'todo_completed' : 'tap_soft');
    setRefreshTick((t) => t + 1);
  }

  return (
    <section
      className={`screen-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label="Memories"
      style={{ paddingBottom: '110px' }}
    >
      <div className="subscreen-topbar">
        <button type="button" className="back-btn" onClick={onBackToTrip}>
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>
        <button
          type="button"
          className="primary-btn"
          style={{ width: 'auto', minHeight: '36px', padding: '0 14px', marginTop: 0, fontSize: '13px' }}
          onClick={() => {
            setImportError('');
            setImportOpen(true);
          }}
        >
          <Plus size={15} />
          <span>Import Media</span>
        </button>
      </div>

      <h1 className="page-title-serif" style={{ margin: '0 0 4px' }}>
        Memories
      </h1>
      <p style={{ margin: '0 0 12px', fontSize: '13px', color: 'var(--ink-muted)' }}>
        Photos &amp; videos organized by destination. Shared media appears for crewmates after they accept.
      </p>

      {/* Incoming Media Offers */}
      {pendingOffers.length > 0 && (
        <div
          className="form-card"
          style={{
            padding: '12px',
            marginBottom: '14px',
            border: '1.5px solid var(--accent)',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: '13.5px', marginBottom: '8px' }}>
            Incoming Media Offers ({pendingOffers.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {pendingOffers.map((offer) => {
              const color = getCrewIdentityColor(offer.senderColorIndex, currentTheme);
              return (
                <div
                  key={offer.id}
                  style={{
                    padding: '10px',
                    borderRadius: '12px',
                    backgroundColor: 'var(--bg-parchment)',
                    border: '1px solid var(--border-warm)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>
                      <span style={{ color }}>{offer.senderName}</span> wants to share a{' '}
                      {offer.mediaKind === 'video' ? 'video' : 'photo'}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--ink-muted)', marginTop: '2px' }}>
                      📍 {offer.destinationName}
                      {offer.caption ? ` · “${offer.caption}”` : ` · ${offer.fileName}`}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className="back-btn"
                      data-sound="none"
                      style={{ minHeight: '32px', padding: '4px 10px', fontSize: '12px' }}
                      onClick={() => void handleOfferDecision(offer.id, 'declined')}
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      className="primary-btn"
                      data-sound="none"
                      style={{ width: 'auto', minHeight: '32px', padding: '4px 12px', marginTop: 0, fontSize: '12px' }}
                      onClick={() => void handleOfferDecision(offer.id, 'accepted')}
                    >
                      <Check size={13} />
                      <span>Accept</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filters: Scope + Destination + Crewmate */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '14px' }}>
        {/* Scope tabs */}
        <div className="spending-tabs" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '6px', marginBottom: 0 }}>
          {(
            [
              ['all', 'All'],
              ['personal', 'My Only'],
              ['shared', 'Crew Shared'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`spending-tab-btn ${scopeFilter === key ? 'spending-tab-btn--active' : ''}`}
              style={{ minHeight: '36px', fontSize: '12.5px' }}
              onClick={() => setScopeFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Destination pills */}
        <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
          <button
            type="button"
            className="back-btn"
            style={{
              minHeight: '30px',
              padding: '3px 10px',
              fontSize: '12px',
              whiteSpace: 'nowrap',
              ...(destFilter === 'all'
                ? { background: 'var(--accent)', color: 'var(--accent-contrast)', borderColor: 'var(--accent)' }
                : {}),
            }}
            onClick={() => setDestFilter('all')}
          >
            All Destinations
          </button>
          {destinationOptions.map((d) => (
            <button
              key={d.key}
              type="button"
              className="back-btn"
              style={{
                minHeight: '30px',
                padding: '3px 10px',
                fontSize: '12px',
                whiteSpace: 'nowrap',
                ...(destFilter === d.key
                  ? { background: 'var(--accent)', color: 'var(--accent-contrast)', borderColor: 'var(--accent)' }
                  : {}),
              }}
              onClick={() => setDestFilter(d.key)}
            >
              <MapPin size={11} />
              <span>{d.name}</span>
            </button>
          ))}
        </div>

        {/* Crewmate filter pills */}
        {uniqueSenders.length > 0 && (
          <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '2px' }}>
            <button
              type="button"
              className="back-btn"
              style={{
                minHeight: '28px',
                padding: '2px 10px',
                fontSize: '11.5px',
                whiteSpace: 'nowrap',
                ...(senderFilter === 'all'
                  ? { background: 'var(--ink)', color: 'var(--bg-card)', borderColor: 'var(--ink)' }
                  : {}),
              }}
              onClick={() => setSenderFilter('all')}
            >
              All Crewmates
            </button>
            {uniqueSenders.map((s) => {
              const color = getCrewIdentityColor(s.colorIndex, currentTheme);
              const active = senderFilter === s.userId;
              return (
                <button
                  key={s.userId}
                  type="button"
                  className="back-btn"
                  style={{
                    minHeight: '28px',
                    padding: '2px 10px',
                    fontSize: '11.5px',
                    whiteSpace: 'nowrap',
                    borderColor: color,
                    ...(active ? { background: color, color: '#ffffff' } : { color }),
                  }}
                  onClick={() => setSenderFilter(s.userId)}
                >
                  {s.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Destination-Segregated Media Boxes */}
      {groupedByDestination.length === 0 ? (
        <div className="form-card" style={{ textAlign: 'center', padding: '28px 18px' }}>
          <Camera size={28} color="var(--ink-muted)" style={{ marginBottom: '8px' }} />
          <div style={{ fontWeight: 700, fontSize: '15px', marginBottom: '4px' }}>
            No memories here yet
          </div>
          <p style={{ margin: '0 0 14px', fontSize: '13px', color: 'var(--ink-muted)' }}>
            Import photos or videos from your device and tag them to a destination box.
          </p>
          <button
            type="button"
            className="primary-btn"
            style={{ width: 'auto', margin: '0 auto', padding: '0 18px' }}
            onClick={() => setImportOpen(true)}
          >
            <Plus size={15} />
            <span>Import Media</span>
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {groupedByDestination.map((group) => (
            <div key={group.key} className="form-card" style={{ padding: '12px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '10px',
                }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700, fontSize: '14.5px' }}>
                  <MapPin size={15} color="var(--accent)" />
                  <span>{group.name}</span>
                </div>
                <span className="preview-badge">{group.items.length}</span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(145px, 1fr))',
                  gap: '10px',
                }}
              >
                {group.items.map((item) => {
                  const senderColor = getCrewIdentityColor(item.senderColorIndex, currentTheme);
                  const isMine = item.senderUserId.toLowerCase() === viewerId.toLowerCase();
                  return (
                    <article
                      key={item.id}
                      style={{
                        borderRadius: '12px',
                        overflow: 'hidden',
                        backgroundColor: 'var(--bg-parchment)',
                        border: '1px solid var(--border-warm)',
                        display: 'flex',
                        flexDirection: 'column',
                      }}
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setLightboxItem(item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setLightboxItem(item);
                          }
                        }}
                        style={{ position: 'relative', height: '124px', background: '#1c1510', cursor: 'pointer' }}
                      >
                        {item.mediaKind === 'video' ? (
                          <video
                            src={item.dataUrl}
                            muted
                            playsInline
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          <img
                            src={item.dataUrl}
                            alt={item.caption || item.fileName}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        )}
                        <span
                          style={{
                            position: 'absolute',
                            top: '6px',
                            right: '6px',
                            padding: '2px 6px',
                            borderRadius: '999px',
                            background: 'rgba(0,0,0,0.6)',
                            color: '#fff',
                            fontSize: '10px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                          }}
                        >
                          {item.mediaKind === 'video' ? <Film size={10} /> : <ImageIcon size={10} />}
                          {item.mediaKind === 'video' ? 'Video' : 'Photo'}
                        </span>
                      </div>

                      <div style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
                        {item.caption && (
                          <div style={{ fontSize: '12px', fontWeight: 600, lineHeight: '16px' }}>
                            {item.caption}
                          </div>
                        )}
                        <div style={{ fontSize: '11px', fontWeight: 700, color: senderColor }}>
                          Sent by {item.senderName}
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '4px',
                            marginTop: 'auto',
                            fontSize: '10.5px',
                            color: 'var(--ink-muted)',
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            {item.shareScope === 'personal' ? (
                              <>
                                <Lock size={10} />
                                Only you
                              </>
                            ) : item.shareScope === 'specific' ? (
                              <>
                                <Users size={10} />
                                Selected ({item.targetMemberIds?.length ?? 0})
                              </>
                            ) : (
                              <>
                                <Users size={10} />
                                Crew
                              </>
                            )}
                          </span>
                          {isMine && (
                            <button
                              type="button"
                              aria-label={`Delete ${item.fileName}`}
                              onClick={() => {
                                tripRepository.deleteTripMemory(trip.id, item.id, viewerId);
                                setRefreshTick((t) => t + 1);
                              }}
                              style={{
                                background: 'transparent',
                                border: 'none',
                                padding: '2px',
                                color: 'var(--ink-muted)',
                                cursor: 'pointer',
                              }}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Import Media Modal */}
      {importOpen &&
        createPortal(
          <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Import media">
            <form className="expense-sheet" onSubmit={handleSubmitImport} noValidate>
              <div className="expense-sheet-header">
                <div>
                  <h2 className="expense-sheet-title">Import Media</h2>
                  <p className="expense-sheet-sub">
                    Add photos or videos to a destination box
                  </p>
                </div>
                <button
                  type="button"
                  className="cloud-cancel-btn"
                  onClick={() => setImportOpen(false)}
                  aria-label="Close import media"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="expense-sheet-body">
                <div className="field-group">
                  <label className="field-label" htmlFor="memory-file-input">
                    Photos or videos from device
                  </label>
                  <input
                    ref={fileInputRef}
                    id="memory-file-input"
                    type="file"
                    accept="image/*,video/*"
                    multiple
                    className="field-input"
                    onChange={(e) => void handleFileSelect(e)}
                    disabled={isImporting}
                  />
                  {pendingFiles.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                      {pendingFiles.map((f, idx) => (
                        <span key={`${f.fileName}-${idx}`} className="preview-badge">
                          {f.mediaKind === 'video' ? <Film size={11} /> : <ImageIcon size={11} />}
                          <span>{f.fileName.slice(0, 18)}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${f.fileName}`}
                            onClick={() =>
                              setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
                            }
                            style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', color: 'inherit' }}
                          >
                            <X size={11} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="memory-dest">
                    Destination box
                  </label>
                  <select
                    id="memory-dest"
                    className="field-select"
                    value={selectedDestKey}
                    onChange={(e) => setSelectedDestKey(e.target.value)}
                    disabled={isImporting}
                  >
                    {destinationOptions.map((d) => (
                      <option key={d.key} value={d.key}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-group">
                  <label className="field-label">Who can receive this media?</label>
                  <div className="spending-tabs" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '6px', marginBottom: '6px' }}>
                    {(
                      [
                        ['personal', 'My only'],
                        ['everyone', 'Whole crew'],
                        ['specific', 'Specific'],
                      ] as const
                    ).map(([scopeKey, label]) => (
                      <button
                        key={scopeKey}
                        type="button"
                        className={`spending-tab-btn ${shareScope === scopeKey ? 'spending-tab-btn--active' : ''}`}
                        style={{ minHeight: '36px', fontSize: '12px' }}
                        onClick={() => setShareScope(scopeKey)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="field-hint">
                    {shareScope === 'personal'
                      ? 'Saved privately for your account only.'
                      : 'Crewmates will receive an offer and must click Accept before seeing this media.'}
                  </p>
                </div>

                {shareScope === 'specific' && (
                  <div className="field-group">
                    <label className="field-label">Select crewmates</label>
                    {otherCrew.length === 0 ? (
                      <p className="field-hint">No other active crewmates in this trip yet.</p>
                    ) : (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {otherCrew.map((m) => {
                          const selected = targetMemberIds.includes(m.id);
                          const color = getCrewIdentityColor(m.colorIndex, currentTheme);
                          return (
                            <button
                              key={m.id}
                              type="button"
                              className="back-btn"
                              style={{
                                minHeight: '32px',
                                padding: '4px 10px',
                                fontSize: '12px',
                                borderColor: color,
                                ...(selected ? { background: color, color: '#fff' } : { color }),
                              }}
                              onClick={() =>
                                setTargetMemberIds((prev) =>
                                  prev.includes(m.id)
                                    ? prev.filter((id) => id !== m.id)
                                    : [...prev, m.id]
                                )
                              }
                            >
                              {selected && <Check size={12} />}
                              <span>{m.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <div className="field-group">
                  <label className="field-label" htmlFor="memory-caption">
                    Caption (optional)
                  </label>
                  <input
                    id="memory-caption"
                    type="text"
                    className="field-input"
                    placeholder="e.g. Sunset at Hawa Mahal"
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    disabled={isImporting}
                  />
                </div>

                {importError && (
                  <div className="field-error" role="alert">
                    {importError}
                  </div>
                )}
              </div>

              <div className="expense-sheet-footer">
                <button
                  type="submit"
                  className="primary-btn"
                  data-sound="none"
                  style={{ marginTop: 0 }}
                  disabled={isImporting}
                >
                  {isImporting
                    ? 'Saving media…'
                    : shareScope === 'personal'
                      ? 'Save to My Memories'
                      : 'Send Media Offer'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Fullscreen Lightbox */}
      {lightboxItem &&
        createPortal(
          <div
            className="modal-overlay"
            role="dialog"
            aria-modal="true"
            aria-label="Memory preview"
            onClick={() => setLightboxItem(null)}
          >
            <div
              className="modal-sheet"
              style={{ maxWidth: '460px', padding: '12px' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <div style={{ fontSize: '13px', fontWeight: 700 }}>
                  📍 {lightboxItem.destinationName} · {lightboxItem.senderName}
                </div>
                <button type="button" className="icon-back-btn" onClick={() => setLightboxItem(null)} aria-label="Close preview">
                  <X size={16} />
                </button>
              </div>
              {lightboxItem.mediaKind === 'video' ? (
                <video
                  src={lightboxItem.dataUrl}
                  controls
                  autoPlay
                  playsInline
                  style={{ width: '100%', maxHeight: '60dvh', borderRadius: '12px', background: '#000' }}
                />
              ) : (
                <img
                  src={lightboxItem.dataUrl}
                  alt={lightboxItem.caption || lightboxItem.fileName}
                  style={{ width: '100%', maxHeight: '60dvh', objectFit: 'contain', borderRadius: '12px' }}
                />
              )}
              {lightboxItem.caption && (
                <p style={{ margin: '8px 0 2px', fontSize: '13.5px', fontWeight: 600 }}>
                  {lightboxItem.caption}
                </p>
              )}
              <div style={{ fontSize: '11.5px', color: 'var(--ink-muted)' }}>
                {formatJoinedDateTime(lightboxItem.createdAt)}
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
