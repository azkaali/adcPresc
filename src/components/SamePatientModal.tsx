import type { PatientSummary } from '../../shared/types.ts';
import { patientDetailsLine } from '../lib/patients';
import { Modal } from './Modal';

interface Props {
  name: string;
  /** Registered patients with the same name. */
  matches: PatientSummary[];
  onUse: (patient: PatientSummary) => void;
  onRegisterNew: () => void;
  onClose: () => void;
}

/** Asked before registering a new patient whose name is already registered. */
export function SamePatientModal({ name, matches, onUse, onRegisterNew, onClose }: Props) {
  const one = matches.length === 1;
  return (
    <Modal title="Is this a registered patient?" onClose={onClose}>
      <div className="modal-body stack">
        <p>
          {one ? 'A patient' : `${matches.length} patients`} named <strong>{name.trim()}</strong> {one ? 'is' : 'are'} already
          registered. If this is the same person, use their record so all their prescriptions stay under one MR #.
        </p>
        <ul className="list">
          {matches.map((p) => (
            <li key={p.id} className="list-row">
              <div className="list-main">
                <strong>
                  {p.name} <span className="muted">· MR # {p.mr_no}</span>
                </strong>
                <span className="muted small">{patientDetailsLine(p)}</span>
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onUse(p)}>
                Same patient
              </button>
            </li>
          ))}
        </ul>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn" onClick={onRegisterNew}>
            No, register a new patient
          </button>
        </div>
      </div>
    </Modal>
  );
}
