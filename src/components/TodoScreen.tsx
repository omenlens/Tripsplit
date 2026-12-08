import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Trash2 } from 'lucide-react';
import { tripRepository } from '../services/tripRepository';
import type { Trip, TripTodoItem } from '../types/trip';

interface TodoScreenProps {
  trip: Trip;
  isExiting: boolean;
  onBackToTrip: () => void;
}

export function TodoScreen({ trip, isExiting, onBackToTrip }: TodoScreenProps) {
  const [items, setItems] = useState<TripTodoItem[]>(() => tripRepository.getTodos(trip.id));
  const [draft, setDraft] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [retryAction, setRetryAction] = useState<(() => Promise<void>) | null>(null);

  useEffect(() => {
    setItems(tripRepository.getTodos(trip.id));
    setSaveState('idle');
    setRetryAction(null);
  }, [trip.id]);

  async function runTodoSave(action: () => Promise<TripTodoItem[]>, clearDraft?: boolean) {
    setSaveState('saving');
    try {
      const next = await action();
      setItems(next);
      if (clearDraft) setDraft('');
      setSaveState('saved');
      setRetryAction(null);
    } catch {
      setSaveState('error');
      setRetryAction(() => () => runTodoSave(action, clearDraft));
    }
  }

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    const val = draft;
    if (!val.trim()) return;
    void runTodoSave(() => tripRepository.addTodo(trip.id, val), true);
  }

  function handleToggle(todoId: string) {
    void runTodoSave(() => tripRepository.toggleTodo(trip.id, todoId));
  }

  function handleDelete(todoId: string) {
    void runTodoSave(() => tripRepository.deleteTodo(trip.id, todoId));
  }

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
        <span className="preview-badge">{trip.name}</span>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: '12px',
          marginBottom: '12px',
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
        {saveState === 'error' && retryAction && (
          <button
            type="button"
            className="saved-status"
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--accent)',
              cursor: 'pointer',
              fontWeight: 600,
            }}
            onClick={() => void retryAction()}
          >
            Couldn’t save · Retry
          </button>
        )}
      </div>

      <form className="todo-add-form" onSubmit={handleAdd}>
        <input
          type="text"
          className="field-input"
          placeholder="Add a task…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="New task"
        />
        <button type="submit" className="todo-add-btn" disabled={!draft.trim()}>
          Add
        </button>
      </form>

      {items.length === 0 ? (
        <div className="form-card" style={{ textAlign: 'center', padding: '28px 16px' }}>
          <p style={{ margin: 0, fontSize: '15px', color: 'var(--ink-muted)' }}>
            No tasks yet
          </p>
        </div>
      ) : (
        <ul className="todo-list" aria-label="Trip tasks">
          {items.map((item) => (
            <li key={item.id} className="todo-row">
              <button
                type="button"
                className={`todo-checkbox ${item.completed ? 'todo-checkbox--checked' : ''}`}
                onClick={() => handleToggle(item.id)}
                aria-label={item.completed ? `Reopen ${item.text}` : `Complete ${item.text}`}
                aria-pressed={item.completed}
              >
                {item.completed && <Check size={14} strokeWidth={2.8} />}
              </button>

              <span className={`todo-text ${item.completed ? 'todo-text--done' : ''}`}>
                {item.text}
              </span>

              <button
                type="button"
                className="todo-delete-btn"
                onClick={() => handleDelete(item.id)}
                aria-label={`Delete ${item.text}`}
              >
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
