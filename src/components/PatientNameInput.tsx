import { useId, useRef, useState, type KeyboardEvent } from 'react';
import type { PatientSummary } from '../../shared/types.ts';
import { api } from '../api';
import { useDebouncedEffect } from '../lib/hooks';
import { patientDetailsLine } from '../lib/patients';
import { cx, TextInput } from './fields';

interface Props {
  id?: string;
  value: string;
  onValue: (name: string) => void;
  /** Suggests registered patients matching what is typed (name, phone or MR #). Off once a patient is chosen. */
  suggest: boolean;
  onPick: (patient: PatientSummary) => void;
  autoFocus?: boolean;
}

/**
 * The patient name field. While typing, registered patients that match appear below it; picking one makes
 * this a prescription for that patient. Nothing is picked unless chosen with the mouse or the arrow keys,
 * so a new patient's name can be typed straight through.
 */
export function PatientNameInput({ id, value, onValue, suggest, onPick, autoFocus }: Props) {
  const [matches, setMatches] = useState<PatientSummary[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const requestId = useRef(0);

  const query = suggest ? value.trim() : '';
  useDebouncedEffect(query, 200, (q) => {
    const current = ++requestId.current;
    if (q.length < 2) {
      setMatches([]);
      return;
    }
    api.patients
      .list(q, 8)
      .then((result) => {
        if (current !== requestId.current) return;
        setMatches(result);
        setActive(-1);
      })
      .catch(() => current === requestId.current && setMatches([]));
  });

  const showList = open && suggest && matches.length > 0;

  const choose = (patient: PatientSummary) => {
    onPick(patient);
    setOpen(false);
    setMatches([]);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!showList) {
      if (e.key === 'ArrowDown' && matches.length) setOpen(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, matches.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, -1));
    } else if (e.key === 'Enter' && matches[active]) {
      e.preventDefault();
      choose(matches[active]);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <div className="combo">
      <TextInput
        id={id}
        autoFocus={autoFocus}
        value={value}
        onValue={(v) => {
          onValue(v);
          setOpen(true);
        }}
        voice="replace"
        placeholder="Full name — or search by phone / MR #"
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && matches[active] ? `${listId}-${active}` : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {showList && (
        <ul className="combo-list" id={listId} role="listbox" aria-label="Registered patients">
          <li className="combo-heading" role="presentation">
            Registered patients — pick one, or keep typing for a new patient
          </li>
          {matches.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={cx('combo-option', i === active && 'active')}
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={() => i !== active && setActive(i)}
              onClick={() => choose(p)}
            >
              <div>
                <strong>{p.name}</strong>
                <div className="muted small ellipsis">{patientDetailsLine(p)}</div>
              </div>
              <span className="muted nowrap">MR # {p.mr_no}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
