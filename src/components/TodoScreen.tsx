import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Eye, EyeOff, Lock, Pencil, Trash2, Users, X } from 'lucide-react';
import { tripRepository } from '../services/tripRepository';
import type { Trip, TripCrewMember, TripTodoItem } from '../types/trip';
import { getCrewIdentityColor } from '../utils/crewColors';
import { formatJoinedDateTime } from '../utils/dateTime';
import { playSoundEvent } from '../utils/soundEffects';

type TodoTab = 'crew' | 'my';

interface TodoScreenProps {
  trip: Trip;
  isExiting: boolean;
  onBackToTrip: () => void;
}

export function TodoScreen({ trip, isExiting, onBackToTrip }: TodoScreenProps) {
  const viewerId = tripRepository.getCurrentViewerId();
  const currentTheme = tripRepository.getTheme();

  const [activeTab, setActiveTab] = useState<TodoTab>('crew');
  const [crew, setCrew] = useState<TripCrewMember[]>(() =>
    tripRepository.getActiveCrew(trip.id)
  );
  const [myItems, setMyItems] = useState<TripTodoItem[]>(() =>
    tripRepository.getMyTodos(trip.id, viewerId)
  );
  const [crewItems, setCrewItems] = useState<TripTodoItem[]>(() =>
    tripRepository.getCrewTodos(trip.id, viewerId)
  );

  const [draft, setDraft] = useState('');
  const [assigneeScope, setAssigneeScope] = useState<'everyone' | 'specific'>('everyone');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [visibility, setVisibility] = useState<'everyone' | 'assigned_only'>('everyone');

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editAssigneeScope, setEditAssigneeScope] = useState<'everyone' | 'specific'>('everyone');
  const [editMemberIds, setEditMemberIds] = useState<string[]>([]);
  const [editVisibility, setEditVisibility] = useState<'everyone' | 'assigned_only'>('everyone');

  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [retryAction, setRetryAction] = useState<(() => Promise<void>) | null>(null);

  const myCrewMember = useMemo(
    () => tripRepository.findCrewMemberForViewer(crew, viewerId),
    [crew, viewerId]
  );

  function reloadLists() {
    setCrew(tripRepository.getActiveCrew(trip.id));
    setMyItems(tripRepository.getMyTodos(trip.id, viewerId));
    setCrewItems(tripRepository.getCrewTodos(trip.id, viewerId));
  }

  useEffect(() => {
    reloadLists();
    setSaveState('idle');
    setErrorMsg('');
    setRetryAction(null);
    setEditingId(null);
  }, [trip.id, viewerId]);

  useEffect(() => {
    if (assigneeScope === 'specific' && selectedMemberIds.length === 0 && myCrewMember) {
      setSelectedMemberIds([myCrewMember.id]);
    }
  }, [assigneeScope, myCrewMember, selectedMemberIds.length]);

  async function runTodoSave(action: () => Promise<TripTodoItem[]>, onSuccess?: () => void) {
    setSaveState('saving');
    setErrorMsg('');
    try {
      await action();
      reloadLists();
      onSuccess?.();
      setSaveState('saved');
      setRetryAction(null);
    } catch (err: unknown) {
      setSaveState('error');
      setErrorMsg(err instanceof Error ? err.message : 'Couldn’t save');
      setRetryAction(() => () => runTodoSave(action, onSuccess));
    }
  }

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    const val = draft.trim();
    if (!val) return;
    if (activeTab === 'crew' && assigneeScope === 'specific' && selectedMemberIds.length === 0) {
      setSaveState('error');
      setErrorMsg('Select at least one crew member for this to-do.');
      return;
    }

    void runTodoSave(
      () =>
        tripRepository.addTodo(trip.id, {
          text: val,
          scope: activeTab === 'my' ? 'personal' : 'group',
          assigneeScope: activeTab === 'crew' ? assigneeScope : undefined,
          assignedMemberIds:
            activeTab === 'crew' && assigneeScope === 'specific'
              ? selectedMemberIds
              : undefined,
          visibility:
            activeTab === 'crew' && assigneeScope === 'specific' ? visibility : 'everyone',
        }),
      () => {
        setDraft('');
        playSoundEvent('todo_added');
      }
    );
  }

  function handleToggle(todoId: string) {
    const existing = [...crewItems, ...myItems].find((t) => t.id === todoId);
    const willComplete = existing ? !existing.completed : true;
    void runTodoSave(
      () => tripRepository.toggleTodo(trip.id, todoId),
      () => {
        playSoundEvent(willComplete ? 'todo_completed' : 'tap_soft');
      }
    );
  }

  function handleDelete(todoId: string) {
    void runTodoSave(() => tripRepository.deleteTodo(trip.id, todoId));
  }

  function startEdit(item: TripTodoItem) {
    setEditingId(item.id);
    setEditDraft(item.text);
    setEditAssigneeScope(item.assigneeScope ?? 'everyone');
    setEditMemberIds(
      item.assignedMemberIds && item.assignedMemberIds.length > 0
        ? item.assignedMemberIds
        : myCrewMember
          ? [myCrewMember.id]
          : []
    );
    setEditVisibility(item.visibility ?? 'everyone');
  }

  function handleSaveEdit(e: FormEvent, item: TripTodoItem) {
    e.preventDefault();
    if (!editDraft.trim()) return;
    if (
      item.scope !== 'personal' &&
      editAssigneeScope === 'specific' &&
      editMemberIds.length === 0
    ) {
      setSaveState('error');
      setErrorMsg('Select at least one crew member.');
      return;
    }

    void runTodoSave(
      () =>
        tripRepository.editTodo(trip.id, item.id, {
          text: editDraft,
          assigneeScope: item.scope !== 'personal' ? editAssigneeScope : undefined,
          assignedMemberIds:
            item.scope !== 'personal' && editAssigneeScope === 'specific'
              ? editMemberIds
              : undefined,
          visibility:
            item.scope !== 'personal' && editAssigneeScope === 'specific'
              ? editVisibility
              : 'everyone',
        }),
      () => setEditingId(null)
    );
  }

  function toggleMemberSelection(id: string, list: string[], setter: (next: string[]) => void) {
    if (list.includes(id)) {
      setter(list.filter((m) => m !== id));
    } else {
      setter([...list, id]);
    }
  }

  function resolveCreatorColor(item: TripTodoItem): string {
    const member =
      (item.createdByMemberId ? crew.find((c) => c.id === item.createdByMemberId) : undefined) ??
      (item.createdByName ? crew.find((c) => c.name === item.createdByName) : undefined);
    const slot = member?.colorIndex ?? item.createdByColorIndex ?? 0;
    return getCrewIdentityColor(slot, currentTheme);
  }

  const displayedItems = activeTab === 'my' ? myItems : crewItems;

  return (
    <section
      className={`screen-panel ${isExiting ? 'screen-panel--exit' : 'screen-panel--enter'}`}
      aria-label="To-do list"
    >
      <div className="subscreen-topbar">
        <button type="button" className="back-btn" onClick={onBackToTrip}>
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>
        {activeTab === 'my' ? (
          <span className="lock-pill" aria-label="Private to only you">
            <Lock size={12} />
            <span>Only you</span>
          </span>
        ) : (
          <span className="preview-badge">{trip.name}</span>
        )}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: '12px',
          marginBottom: '10px',
        }}
      >
        <h1 className="page-title-serif" style={{ margin: 0 }}>
          To-do
        </h1>
        {saveState === 'saving' && (
          <span className="saved-status" role="status" style={{ opacity: 0.75 }}>
            Saving…
          </span>
        )}
        {saveState === 'saved' && (
          <span className="saved-status" role="status">
            <Check size={13} />
            <span>Saved</span>
          </span>
        )}
        {saveState === 'error' && (
          <button
            type="button"
            className="saved-status"
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--accent)',
              cursor: retryAction ? 'pointer' : 'default',
              fontWeight: 600,
            }}
            onClick={() => retryAction && void retryAction()}
          >
            {errorMsg || 'Couldn’t save'}
            {retryAction ? ' · Retry' : ''}
          </button>
        )}
      </div>

      {/* Two Tabs: Crew & My */}
      <div className="spending-tabs" role="tablist" aria-label="To-do views" style={{ marginBottom: '12px' }}>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'crew'}
          className={`spending-tab-btn ${activeTab === 'crew' ? 'spending-tab-btn--active' : ''}`}
          onClick={() => {
            setActiveTab('crew');
            setEditingId(null);
          }}
        >
          Crew
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'my'}
          className={`spending-tab-btn ${activeTab === 'my' ? 'spending-tab-btn--active' : ''}`}
          onClick={() => {
            setActiveTab('my');
            setEditingId(null);
          }}
        >
          My
        </button>
      </div>

      <form className="todo-add-form" onSubmit={handleAdd} style={{ marginBottom: activeTab === 'crew' ? '8px' : undefined }}>
        <input
          type="text"
          className="field-input"
          placeholder={activeTab === 'my' ? 'Add a private task…' : 'Add a crew task…'}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="New task"
        />
        <button type="submit" className="todo-add-btn" disabled={!draft.trim()}>
          Add
        </button>
      </form>

      {/* Crew To-Do assignment & visibility options */}
      {activeTab === 'crew' && (
        <div
          className="form-card"
          style={{
            padding: '10px 12px',
            marginBottom: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--ink-muted)' }}>
              <Users size={12} style={{ verticalAlign: '-1px', marginRight: '4px' }} />
              Assign &amp; edit access:
            </span>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                className={`mini-seg-btn ${assigneeScope === 'everyone' ? 'mini-seg-btn--active' : ''}`}
                onClick={() => setAssigneeScope('everyone')}
              >
                Whole crew
              </button>
              <button
                type="button"
                className={`mini-seg-btn ${assigneeScope === 'specific' ? 'mini-seg-btn--active' : ''}`}
                onClick={() => setAssigneeScope('specific')}
              >
                Specific members
              </button>
            </div>
          </div>

          {assigneeScope === 'specific' && (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {crew.map((m) => {
                  const active = selectedMemberIds.includes(m.id);
                  const color = getCrewIdentityColor(m.colorIndex, currentTheme);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        toggleMemberSelection(m.id, selectedMemberIds, setSelectedMemberIds)
                      }
                      style={{
                        borderRadius: '999px',
                        padding: '4px 10px',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: `1.5px solid ${active ? color : 'var(--border-warm)'}`,
                        backgroundColor: active ? color : 'var(--bg-page)',
                        color: active ? '#FFFFFF' : 'var(--ink)',
                      }}
                    >
                      {m.name}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--ink-muted)' }}>
                  {visibility === 'assigned_only' ? (
                    <EyeOff size={12} style={{ verticalAlign: '-1px', marginRight: '4px' }} />
                  ) : (
                    <Eye size={12} style={{ verticalAlign: '-1px', marginRight: '4px' }} />
                  )}
                  Visibility:
                </span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    className={`mini-seg-btn ${visibility === 'everyone' ? 'mini-seg-btn--active' : ''}`}
                    onClick={() => setVisibility('everyone')}
                  >
                    Whole group
                  </button>
                  <button
                    type="button"
                    className={`mini-seg-btn ${visibility === 'assigned_only' ? 'mini-seg-btn--active' : ''}`}
                    onClick={() => setVisibility('assigned_only')}
                  >
                    Only assigned
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {displayedItems.length === 0 ? (
        <div className="form-card" style={{ textAlign: 'center', padding: '28px 16px' }}>
          <p style={{ margin: 0, fontSize: '15px', color: 'var(--ink-muted)' }}>
            {activeTab === 'my' ? 'No private tasks yet' : 'No crew tasks yet'}
          </p>
        </div>
      ) : (
        <ul className="todo-list" aria-label={activeTab === 'my' ? 'Private tasks' : 'Crew tasks'}>
          {displayedItems.map((item) => {
            const canEdit = tripRepository.canEditTodo(trip.id, item, viewerId);
            const creatorColor = resolveCreatorColor(item);
            const assignedNames =
              item.assigneeScope === 'specific'
                ? (item.assignedMemberIds ?? [])
                    .map((id) => crew.find((c) => c.id === id)?.name)
                    .filter(Boolean)
                    .join(', ')
                : null;

            return (
              <li
                key={item.id}
                className="todo-row"
                style={{ flexDirection: 'column', alignItems: 'stretch', gap: '6px' }}
              >
                {editingId === item.id ? (
                  <form
                    onSubmit={(e) => handleSaveEdit(e, item)}
                    style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
                  >
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <input
                        type="text"
                        className="field-input"
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        autoFocus
                      />
                      <button type="submit" className="todo-add-btn" style={{ minWidth: '64px' }}>
                        Save
                      </button>
                      <button
                        type="button"
                        className="todo-delete-btn"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel edit"
                      >
                        <X size={16} />
                      </button>
                    </div>

                    {item.scope !== 'personal' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className={`mini-seg-btn ${editAssigneeScope === 'everyone' ? 'mini-seg-btn--active' : ''}`}
                            onClick={() => setEditAssigneeScope('everyone')}
                          >
                            Whole crew
                          </button>
                          <button
                            type="button"
                            className={`mini-seg-btn ${editAssigneeScope === 'specific' ? 'mini-seg-btn--active' : ''}`}
                            onClick={() => setEditAssigneeScope('specific')}
                          >
                            Specific members
                          </button>
                        </div>
                        {editAssigneeScope === 'specific' && (
                          <>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                              {crew.map((m) => {
                                const active = editMemberIds.includes(m.id);
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() =>
                                      toggleMemberSelection(m.id, editMemberIds, setEditMemberIds)
                                    }
                                    style={{
                                      borderRadius: '999px',
                                      padding: '3px 9px',
                                      fontSize: '11.5px',
                                      fontWeight: 600,
                                      cursor: 'pointer',
                                      border: '1px solid var(--border-warm)',
                                      backgroundColor: active ? 'var(--route)' : 'var(--bg-page)',
                                      color: active ? '#FFFFFF' : 'var(--ink)',
                                    }}
                                  >
                                    {m.name}
                                  </button>
                                );
                              })}
                            </div>
                            <div style={{ display: 'flex', gap: '6px' }}>
                              <button
                                type="button"
                                className={`mini-seg-btn ${editVisibility === 'everyone' ? 'mini-seg-btn--active' : ''}`}
                                onClick={() => setEditVisibility('everyone')}
                              >
                                Whole group
                              </button>
                              <button
                                type="button"
                                className={`mini-seg-btn ${editVisibility === 'assigned_only' ? 'mini-seg-btn--active' : ''}`}
                                onClick={() => setEditVisibility('assigned_only')}
                              >
                                Only assigned
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </form>
                ) : (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <button
                        type="button"
                        className={`todo-checkbox ${item.completed ? 'todo-checkbox--checked' : ''}`}
                        disabled={!canEdit}
                        style={{ opacity: canEdit ? 1 : 0.45, cursor: canEdit ? 'pointer' : 'not-allowed' }}
                        onClick={() => canEdit && handleToggle(item.id)}
                        aria-label={item.completed ? `Reopen ${item.text}` : `Complete ${item.text}`}
                        aria-pressed={item.completed}
                      >
                        {item.completed && <Check size={14} strokeWidth={2.8} />}
                      </button>

                      <span className={`todo-text ${item.completed ? 'todo-text--done' : ''}`}>
                        {item.text}
                      </span>

                      {canEdit && (
                        <>
                          <button
                            type="button"
                            className="todo-delete-btn"
                            onClick={() => startEdit(item)}
                            aria-label={`Edit ${item.text}`}
                            title="Edit"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="todo-delete-btn"
                            onClick={() => handleDelete(item.id)}
                            aria-label={`Delete ${item.text}`}
                            title="Delete"
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                    </div>

                    {item.scope !== 'personal' && (
                      <div
                        style={{
                          paddingLeft: '32px',
                          fontSize: '11.5px',
                          lineHeight: '16px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '2px',
                        }}
                      >
                        <span style={{ color: creatorColor, fontWeight: 600 }}>
                          {item.createdByName || 'Crew'} · {formatJoinedDateTime(item.createdAt)}
                        </span>
                        {item.editedByName && item.editedAt && (
                          <span style={{ color: creatorColor }}>
                            Edited by {item.editedByName} · {formatJoinedDateTime(item.editedAt)}
                          </span>
                        )}
                        {item.completed && item.completedByName && item.completedAt && (
                          <span style={{ color: creatorColor }}>
                            Completed by {item.completedByName} · {formatJoinedDateTime(item.completedAt)}
                          </span>
                        )}
                        {assignedNames && (
                          <span style={{ color: 'var(--ink-muted)' }}>
                            Assigned: {assignedNames}
                            {item.visibility === 'assigned_only' ? ' · Visible only to assigned' : ' · Visible to group'}
                            {!canEdit ? ' · Read-only' : ''}
                          </span>
                        )}
                      </div>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
