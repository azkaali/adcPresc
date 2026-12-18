import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { Patient, PatientInput, PatientSummary } from '../../shared/types.ts';
import { api } from '../api';
import { patientDetailsLine, registeredWithName } from '../lib/patients';
import { Field, TextInput } from './fields';
import { Modal } from './Modal';

interface Props {
  /** The patient to edit; registers a new patient when omitted. */
  patient?: Patient;
  onClose: () => void;
  onSaved: (patient: Patient) => void;
}

export function PatientFormModal({ patient, onClose, onSaved }: Props) {
  const [form, setForm] = useState<PatientInput>({ name: patient?.name ?? '', phone: patient?.phone ?? '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Registered patients with the same name, shown once before registering someone new. */
  const [sameName, setSameName] = useState<PatientSummary[] | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // The modal renders in a portal, but React still bubbles events to the parent component tree.
    e.stopPropagation();
    setSaving(true);
    setError(null);
    if (!patient && !sameName) {
      const matches = await registeredWithName(form.name);
      if (matches.length) {
        setSameName(matches);
        setSaving(false);
        return;
      }
    }
    try {
      onSaved(patient ? await api.patients.update(patient.id, form) : await api.patients.create(form));
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  };

  return (
    <Modal title={patient ? `Edit patient · MR # ${patient.mr_no}` : 'Register patient'} onClose={onClose}>
      <form className="modal-body form-grid" onSubmit={submit}>
        <Field label="Patient name" required className="span-2">
          <TextInput
            autoFocus
            value={form.name}
            onValue={(name) => {
              setForm((f) => ({ ...f, name }));
              setSameName(null);
            }}
            voice="replace"
            placeholder="Full name"
          />
        </Field>
        <Field label="Phone" className="span-2">
          <TextInput value={form.phone} onValue={(phone) => setForm((f) => ({ ...f, phone }))} placeholder="03xx-xxxxxxx" inputMode="tel" />
        </Field>
        <p className="muted small span-2">
          {patient
            ? 'Used on new prescriptions from now on. Saved prescriptions keep the details they were issued with.'
            : 'The MR # is generated when you save.'}
        </p>
        {sameName && (
          <div className="form-warning span-2">
            <p>
              Already registered with this name. If it is the same person, open their record instead of registering them
              again:
            </p>
            <ul className="list">
              {sameName.map((p) => (
                <li key={p.id} className="list-row">
                  <div className="list-main">
                    <strong>
                      {p.name} <span className="muted">· MR # {p.mr_no}</span>
                    </strong>
                    <span className="muted small">{patientDetailsLine(p)}</span>
                  </div>
                  <Link className="btn btn-sm" to={`/patients/${p.id}`} onClick={onClose}>
                    Open record
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {error && <p className="form-error span-2">{error}</p>}
        <div className="modal-actions span-2">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || !form.name.trim()}>
            {saving ? 'Saving…' : patient ? 'Save changes' : sameName ? 'Register as a new patient' : 'Register patient'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
