import { useId, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { newId } from './local-api';

export type PinMapRow = {
  id: string;
  gpio: number | null;
  signal: string;
  notes: string;
  shared: boolean;
};

export function hasPinAssignment(row: PinMapRow) {
  return row.gpio !== null || row.signal.trim() !== '' || row.notes.trim() !== '' || row.shared;
}

function hasValidGpio(row: PinMapRow): row is PinMapRow & { gpio: number } {
  return row.gpio !== null && Number.isInteger(row.gpio) && row.gpio >= 0 && row.gpio <= 63;
}

export function isCompletePin(row: PinMapRow): row is PinMapRow & { gpio: number } {
  return hasValidGpio(row) && row.signal.trim() !== '';
}

function arduinoDefinitions(rows: (PinMapRow & { gpio: number })[]) {
  const names = new Set<string>();
  return rows.map(row => {
    const signal = row.signal.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const base = `PIN_${signal || `GPIO${row.gpio}`}`;
    let name = base;
    for (let suffix = 2; names.has(name); suffix++) {
      name = `${base}_${suffix}`;
    }
    names.add(name);
    return `constexpr int ${name} = ${row.gpio};`;
  }).join('\n');
}

type Props = {
  rows: PinMapRow[];
  onChange: (rows: PinMapRow[]) => void;
  disabled: boolean;
};

export default function PinMap({ rows, onChange, disabled }: Props) {
  const [copyStatus, setCopyStatus] = useState('');
  const codeId = useId();
  const codeField = useRef<HTMLTextAreaElement>(null);
  const activeRows = rows.filter(hasPinAssignment);
  const code = activeRows.every(isCompletePin) ? arduinoDefinitions(activeRows) : '';
  const assignments = new Map<number, PinMapRow[]>();
  for (const row of rows.filter(hasValidGpio)) {
    const group = assignments.get(row.gpio) ?? [];
    group.push(row);
    assignments.set(row.gpio, group);
  }
  const conflicts = Array.from(assignments)
    .filter(([, group]) => group.length > 1 && group.some(row => !row.shared))
    .map(([gpio]) => gpio)
    .sort((a, b) => a - b);

  function change(nextRows: PinMapRow[]) {
    setCopyStatus('');
    onChange(nextRows);
  }

  function update(id: string, patch: Partial<Omit<PinMapRow, 'id'>>) {
    change(rows.map(row => row.id === id ? { ...row, ...patch } : row));
  }

  async function copy() {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(code);
        setCopyStatus('Arduino definitions copied.');
        return;
      } catch {
        // Clipboard access can be denied even when the API is available.
      }
    }
    codeField.current?.focus();
    codeField.current?.select();
    setCopyStatus('Copy the selected definitions.');
  }

  return (
    <fieldset className="pin-map wide" disabled={disabled}>
      <legend>Pin map</legend>
      <div className="pin-map-rows">
        {rows.map((row, index) => (
          <div key={row.id} className="pin-map-row" role="group" aria-label={`Pin ${index + 1}`}>
            <label>
              GPIO
              <input type="number" min={0} max={63} step={1} inputMode="numeric"
                value={row.gpio ?? ''}
                onChange={event => update(row.id, {
                  gpio: Number.isNaN(event.currentTarget.valueAsNumber) ? null : event.currentTarget.valueAsNumber,
                })}
              />
            </label>
            <label>
              Signal name
              <input maxLength={60} value={row.signal}
                onChange={event => update(row.id, { signal: event.currentTarget.value })} />
            </label>
            <label className="pin-map-notes">
              Notes
              <input maxLength={240} value={row.notes}
                onChange={event => update(row.id, { notes: event.currentTarget.value })} />
            </label>
            <label className="pin-map-shared">
              <input type="checkbox" checked={row.shared}
                onChange={event => update(row.id, { shared: event.currentTarget.checked })} />
              Shared
            </label>
            <button type="button" className="quiet pin-map-remove" aria-label={`Remove pin ${index + 1}`}
              onClick={() => change(rows.filter(pin => pin.id !== row.id))}>
              <Trash2 size={17} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
      {conflicts.length > 0 && (
        <p className="pin-map-warning" role="status">
          GPIO {conflicts.join(', ')} {conflicts.length === 1 ? 'is' : 'are'} assigned more than once.
          {' '}Mark every assignment on an intentionally shared pin as Shared.
        </p>
      )}
      <div className="pin-map-actions">
        <button type="button" className="quiet" disabled={rows.length >= 64}
          onClick={() => change([...rows, { id: newId(), gpio: null, signal: '', notes: '', shared: false }])}>
          <Plus size={17} aria-hidden="true" /> Add pin
        </button>
        {code && (
          <button type="button" className="quiet" onClick={copy}>Copy as Arduino definitions</button>
        )}
      </div>
      {code && (
        <div className="pin-map-export">
          <label htmlFor={codeId}>Arduino definitions</label>
          <textarea id={codeId} ref={codeField} value={code} rows={3} readOnly spellCheck={false} />
        </div>
      )}
      {copyStatus && <small role="status">{copyStatus}</small>}
    </fieldset>
  );
}
