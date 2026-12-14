import { useMemo, useState } from 'react';
import { Delete, Users, X } from 'lucide-react';

/**
 * Safe recursive-descent arithmetic parser (no eval / Function).
 * Supports +, -, *, /, %, decimals, parentheses, and unary +/-.
 */
export function evaluateSafeArithmetic(rawExpr: string): { ok: true; value: number } | { ok: false; error: string } {
  const cleaned = rawExpr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\s+/g, '');

  if (!cleaned) {
    return { ok: false, error: 'Enter an amount or expression' };
  }
  if (!/^[0-9+\-*/.%()]+$/.test(cleaned)) {
    return { ok: false, error: 'Invalid characters' };
  }

  let pos = 0;

  function parseExpression(): number {
    let left = parseTerm();
    while (pos < cleaned.length) {
      const ch = cleaned[pos];
      if (ch === '+' || ch === '-') {
        pos++;
        const right = parseTerm();
        left = ch === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseFactor();
    while (pos < cleaned.length) {
      const ch = cleaned[pos];
      if (ch === '*' || ch === '/') {
        pos++;
        const right = parseFactor();
        if (ch === '/') {
          if (right === 0) throw new Error('Cannot divide by zero');
          left = left / right;
        } else {
          left = left * right;
        }
      } else {
        break;
      }
    }
    return left;
  }

  function parseFactor(): number {
    let sign = 1;
    while (pos < cleaned.length && (cleaned[pos] === '+' || cleaned[pos] === '-')) {
      if (cleaned[pos] === '-') sign *= -1;
      pos++;
    }

    let val: number;
    if (cleaned[pos] === '(') {
      pos++;
      val = parseExpression();
      if (cleaned[pos] !== ')') throw new Error('Mismatched parentheses');
      pos++;
    } else {
      const start = pos;
      let dotSeen = false;
      while (pos < cleaned.length && (/[0-9]/.test(cleaned[pos]) || cleaned[pos] === '.')) {
        if (cleaned[pos] === '.') {
          if (dotSeen) throw new Error('Invalid decimal number');
          dotSeen = true;
        }
        pos++;
      }
      if (start === pos) throw new Error('Unexpected token');
      const num = Number(cleaned.slice(start, pos));
      if (!Number.isFinite(num)) throw new Error('Invalid number');
      val = num;
    }

    while (pos < cleaned.length && cleaned[pos] === '%') {
      pos++;
      val = val / 100;
    }

    return sign * val;
  }

  try {
    const result = parseExpression();
    if (pos !== cleaned.length) {
      return { ok: false, error: 'Invalid expression' };
    }
    if (!Number.isFinite(result)) {
      return { ok: false, error: 'Result out of range' };
    }
    const rounded = Math.round(result * 100) / 100;
    return { ok: true, value: rounded };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid operation',
    };
  }
}

interface CalculatorModalProps {
  initialValue?: string;
  peopleCount?: number;
  onClose: () => void;
  onUseAmount?: (formattedAmount: string) => void;
}

export function CalculatorModal({
  initialValue = '',
  peopleCount = 2,
  onClose,
  onUseAmount,
}: CalculatorModalProps) {
  const [expr, setExpr] = useState(() => initialValue.trim());
  const [splitPeople, setSplitPeople] = useState(String(Math.max(2, peopleCount)));

  const evalResult = useMemo(() => evaluateSafeArithmetic(expr), [expr]);

  function appendToken(tok: string) {
    setExpr((prev) => `${prev}${tok}`);
  }

  function handleBackspace() {
    setExpr((prev) => prev.slice(0, -1));
  }

  function handleClear() {
    setExpr('');
  }

  function handleEquals() {
    if (evalResult.ok) {
      setExpr(String(evalResult.value));
    }
  }

  function handleDivideByPeople() {
    const n = Number(splitPeople);
    if (!Number.isFinite(n) || n <= 0) return;
    if (evalResult.ok) {
      const perPerson = Math.round((evalResult.value / n) * 100) / 100;
      setExpr(String(perPerson));
    } else if (expr.trim()) {
      setExpr((prev) => `(${prev})/${Math.floor(n)}`);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Expense calculator"
      onClick={onClose}
    >
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '10px',
          }}
        >
          <h2 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '22px', fontWeight: 700 }}>
            Calculator
          </h2>
          <button
            type="button"
            className="icon-back-btn"
            onClick={onClose}
            aria-label="Close calculator"
          >
            <X size={18} />
          </button>
        </div>

        <div className="calc-display" role="status" aria-live="polite">
          <div className="calc-expr">{expr || '0'}</div>
          <div className="calc-result">
            {expr.trim() === ''
              ? '0'
              : evalResult.ok
                ? evalResult.value
                : evalResult.error}
          </div>
        </div>

        {/* Divide between people quick bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '10px',
            padding: '6px 10px',
            borderRadius: '12px',
            backgroundColor: 'var(--bg-parchment)',
            border: '1px solid var(--border-warm)',
          }}
        >
          <Users size={15} color="var(--ink-muted)" />
          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--ink-muted)' }}>
            Divide by people:
          </span>
          <input
            type="number"
            min="1"
            step="1"
            value={splitPeople}
            onChange={(e) => setSplitPeople(e.target.value)}
            aria-label="Number of people"
            style={{
              width: '54px',
              padding: '4px 8px',
              borderRadius: '8px',
              border: '1px solid var(--border-warm)',
              backgroundColor: 'var(--bg-card)',
              color: 'var(--ink)',
              fontSize: '13px',
              fontWeight: 700,
              textAlign: 'center',
            }}
          />
          <button
            type="button"
            className="back-btn"
            style={{ minHeight: '30px', padding: '3px 10px', fontSize: '12px', marginLeft: 'auto' }}
            onClick={handleDivideByPeople}
          >
            ÷ {splitPeople || '1'}
          </button>
        </div>

        <div className="calc-grid">
          <button type="button" className="calc-key calc-key--op" onClick={handleClear}>
            C
          </button>
          <button
            type="button"
            className="calc-key calc-key--op"
            onClick={handleBackspace}
            aria-label="Backspace"
          >
            <Delete size={17} />
          </button>
          <button type="button" className="calc-key calc-key--op" onClick={() => appendToken('%')}>
            %
          </button>
          <button type="button" className="calc-key calc-key--op" onClick={() => appendToken('÷')}>
            ÷
          </button>

          <button type="button" className="calc-key" onClick={() => appendToken('7')}>
            7
          </button>
          <button type="button" className="calc-key" onClick={() => appendToken('8')}>
            8
          </button>
          <button type="button" className="calc-key" onClick={() => appendToken('9')}>
            9
          </button>
          <button type="button" className="calc-key calc-key--op" onClick={() => appendToken('×')}>
            ×
          </button>

          <button type="button" className="calc-key" onClick={() => appendToken('4')}>
            4
          </button>
          <button type="button" className="calc-key" onClick={() => appendToken('5')}>
            5
          </button>
          <button type="button" className="calc-key" onClick={() => appendToken('6')}>
            6
          </button>
          <button type="button" className="calc-key calc-key--op" onClick={() => appendToken('-')}>
            −
          </button>

          <button type="button" className="calc-key" onClick={() => appendToken('1')}>
            1
          </button>
          <button type="button" className="calc-key" onClick={() => appendToken('2')}>
            2
          </button>
          <button type="button" className="calc-key" onClick={() => appendToken('3')}>
            3
          </button>
          <button type="button" className="calc-key calc-key--op" onClick={() => appendToken('+')}>
            +
          </button>

          <button type="button" className="calc-key" onClick={() => appendToken('00')}>
            00
          </button>
          <button type="button" className="calc-key" onClick={() => appendToken('0')}>
            0
          </button>
          <button type="button" className="calc-key" onClick={() => appendToken('.')}>
            .
          </button>
          <button type="button" className="calc-key calc-key--eq" onClick={handleEquals}>
            =
          </button>
        </div>

        {onUseAmount && (
          <button
            type="button"
            className="primary-btn"
            style={{ marginTop: '12px' }}
            disabled={!evalResult.ok || evalResult.value <= 0}
            onClick={() => {
              if (evalResult.ok && evalResult.value > 0) {
                onUseAmount(String(evalResult.value));
                onClose();
              }
            }}
          >
            Use amount{evalResult.ok && evalResult.value > 0 ? ` (${evalResult.value})` : ''}
          </button>
        )}
      </div>
    </div>
  );
}
