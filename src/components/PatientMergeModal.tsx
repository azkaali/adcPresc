import { useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type { Patient, PatientSummary } from '../../shared/types.ts';
import { api } from '../api';
import { useDebouncedEffect } from '../lib/hooks';
import { patientDetailsLine } from '../lib/patients';
import { Modal } from './Modal';

interface Props {
  /** The record to keep. */
  patient: Patient;
  onClose: () => void;
  onMerged: (patient: Patient) => void;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** For a patient registered twice: moves the other record's prescriptions into this one. */
export function PatientMergeModal({ patient, onClose, onMerged }: Props) {
  const [query, setQuery] = useState(patient.name);
  const [results, setResults] = useState<PatientSummary[] | null>(null);
  const [merging, setMerging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  useDebouncedEffect(query.trim(), 200, (q) => {
    const current = ++requestId.current;
    if (!q) {
      setResults(null);
      return;
    }
    api.patients
      .list(q, 20)
      .then((found) => current === requestId.current && setResults(found.filter((p) => p.id !== patient.id)))
      .catch((err: Error) => setError(err.message));
  });

  const merge = async (duplicate: PatientSummary) => {
    const confirmed = window.confirm(
      `Move ${plural(duplicate.visit_count, 'prescription')} of ${duplicate.name} (MR # ${duplicate.mr_no}) into ` +
        `${patient.name} (MR # ${patient.mr_no})?\n\nMR # ${duplicate.mr_no} will be retired. This cannot be undone.`,
    );
    if (!confirmed) return;
    setMerging(true);
    setError(null);
    try {
      onMerged(await api.patients.merge(patient.id, duplicate.id));
    } catch (err) {
      setError((err as Error).message);
      setMerging(false);
    }
  };

  return (
    <Modal title={`Merge a duplicate into MR # ${patient.mr_no}`} onClose={onClose}>
      <div className="modal-body stack">
        <p className="muted">
          If {patient.name} was registered more than once, find the other record. Its prescriptions move here, under
          MR # {patient.mr_no}, and its own MR # is retired.
        </p>
        <div className="search-box">
          <Search size={16} aria-hidden />
          <input
            className="search-box-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={(e) => e.target.select()}
            placeholder="Search by name, phone or MR #…"
            aria-label="Find the duplicate record"
            autoFocus
          />
        </div>
        {results && results.length === 0 && <p className="muted">No other record matches.</p>}
        {results && results.length > 0 && (
          <ul className="list">
            {results.map((p) => (
              <li key={p.id} className="list-row">
                <div className="list-main">
                  <strong>
                    {p.name} <span className="muted">· MR # {p.mr_no}</span>
                  </strong>
                  <span className="muted small">
                    {patientDetailsLine(p)} · {plural(p.visit_count, 'visit')}
                  </span>
                </div>
                <button type="button" className="btn btn-sm" disabled={merging} onClick={() => merge(p)}>
                  Merge into this record
                </button>
              </li>
            ))}
          </ul>
        )}
        {error && <p className="form-error">{error}</p>}
      </div>
    </Modal>
  );
}
