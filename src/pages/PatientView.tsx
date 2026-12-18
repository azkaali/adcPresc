import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, FilePlus2, FileText, Merge, Pencil, ScanLine, Trash2 } from 'lucide-react';
import type { Patient } from '../../shared/types.ts';
import { api } from '../api';
import { PatientFormModal } from '../components/PatientFormModal';
import { PatientMergeModal } from '../components/PatientMergeModal';
import { ScanModal } from '../components/ScanModal';
import { ScanViewer } from '../components/ScanViewer';
import { useToast } from '../components/Toast';
import { ageGender, formatDate, rxNumber } from '../lib/format';
import { ErrorState, Loading } from './states';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function PatientView() {
  const id = Number(useParams().id);
  const navigate = useNavigate();
  const toast = useToast();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [merging, setMerging] = useState(false);
  const [scanning, setScanning] = useState(false);
  /** Index of the scan open in the viewer. */
  const [viewing, setViewing] = useState<number | null>(null);

  useEffect(() => {
    setPatient(null);
    api.patients
      .get(id)
      .then(setPatient)
      .catch((err: Error) => setError(err.message));
  }, [id]);

  if (error) return <ErrorState message={error} />;
  if (!patient) return <Loading />;

  const { prescriptions, scans } = patient;
  const newPrescription = `/prescriptions/new?patient=${patient.id}`;

  const remove = async () => {
    if (!window.confirm(`Delete ${patient.name} (MR # ${patient.mr_no})? Their MR # will not be given to anyone else.`)) return;
    try {
      await api.patients.remove(patient.id);
      toast('Patient deleted');
      navigate('/patients', { replace: true });
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <Link to="/patients" className="back-link">
            <ArrowLeft size={14} /> All patients
          </Link>
          <h1>
            {patient.name} <span className="muted">· MR # {patient.mr_no}</span>
          </h1>
          <p className="muted">
            {[patient.phone, `registered ${formatDate(patient.created_at)}`].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="page-actions">
          {prescriptions.length + scans.length === 0 && (
            <button type="button" className="btn btn-danger-ghost" onClick={remove}>
              <Trash2 size={16} /> Delete
            </button>
          )}
          <button type="button" className="btn" onClick={() => setMerging(true)} title="Registered twice? Bring the other record's prescriptions here">
            <Merge size={16} /> Merge a duplicate
          </button>
          <button type="button" className="btn" onClick={() => setEditing(true)}>
            <Pencil size={16} /> Edit details
          </button>
          <button type="button" className="btn" onClick={() => setScanning(true)} title="Add a photo or PDF of a paper prescription">
            <ScanLine size={16} /> Scan prescription
          </button>
          <Link className="btn btn-primary" to={newPrescription}>
            <FilePlus2 size={16} /> New prescription
          </Link>
        </div>
      </header>

      <section className="card card-flush">
        <div className="card-head">
          <h2 className="card-title">
            <FileText size={18} /> Prescriptions
            {prescriptions.length > 0 && <span className="count-pill">{prescriptions.length}</span>}
          </h2>
        </div>
        {prescriptions.length === 0 ? (
          <p className="card-empty muted">
            No prescriptions written yet. <Link to={newPrescription}>Write their first prescription</Link>.
          </p>
        ) : (
          <>
            <table className="table table-clickable">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Rx #</th>
                  <th>Diagnosis</th>
                  <th>Age / Sex</th>
                  <th className="num">Medicines</th>
                </tr>
              </thead>
              <tbody>
                {prescriptions.map((r) => (
                  <tr key={r.id} onClick={() => navigate(`/prescriptions/${r.id}`)}>
                    <td className="nowrap">
                      <Link to={`/prescriptions/${r.id}`} onClick={(e) => e.stopPropagation()}>
                        {formatDate(r.visit_date)}
                      </Link>
                    </td>
                    <td className="nowrap muted">{rxNumber(r.id)}</td>
                    <td>{r.disease_name || <span className="muted">—</span>}</td>
                    <td className="nowrap">{ageGender(r.patient_age, r.patient_gender) || '—'}</td>
                    <td className="num">{r.medication_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="table-note muted">Each prescription keeps the name and phone it was issued with.</p>
          </>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2 className="card-title">
            <ScanLine size={18} /> Scanned prescriptions
            {scans.length > 0 && <span className="count-pill">{scans.length}</span>}
          </h2>
          <button type="button" className="btn btn-sm" onClick={() => setScanning(true)}>
            <ScanLine size={14} /> Scan prescription
          </button>
        </div>
        {scans.length === 0 ? (
          <p className="muted">
            Keep paper prescriptions with this record — from other doctors or earlier visits. Scan them with a phone
            camera, or upload photos or PDFs from this computer.
          </p>
        ) : (
          <ul className="scan-grid">
            {scans.map((s, i) => (
              <li key={s.id}>
                <button type="button" className="scan-thumb" onClick={() => setViewing(i)} title={s.notes || undefined}>
                  {s.mime_type === 'application/pdf' ? (
                    <span className="scan-thumb-image scan-pdf">
                      <FileText size={26} /> PDF
                    </span>
                  ) : (
                    <img className="scan-thumb-image" src={api.scans.fileUrl(s.id)} alt="" loading="lazy" />
                  )}
                  <span className="scan-thumb-date">{formatDate(s.document_date)}</span>
                  {s.notes && <span className="scan-thumb-notes muted small ellipsis">{s.notes}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {scanning && (
        <ScanModal
          patient={patient}
          onChanged={setPatient}
          onClose={() => setScanning(false)}
        />
      )}

      {viewing !== null && (
        <ScanViewer
          scans={scans}
          index={viewing}
          onIndex={setViewing}
          onClose={() => setViewing(null)}
          onDeleted={(deleted) => {
            const remaining = scans.filter((s) => s.id !== deleted.id);
            setPatient({ ...patient, scans: remaining });
            setViewing(remaining.length ? Math.min(viewing, remaining.length - 1) : null);
            toast('Scanned page deleted');
          }}
        />
      )}

      {merging && (
        <PatientMergeModal
          patient={patient}
          onClose={() => setMerging(false)}
          onMerged={(p) => {
            setPatient(p);
            setMerging(false);
            toast(`Merged: ${plural(p.prescriptions.length + p.scans.length, 'prescription')} now under MR # ${p.mr_no}`);
          }}
        />
      )}

      {editing && (
        <PatientFormModal
          patient={patient}
          onClose={() => setEditing(false)}
          onSaved={(p) => {
            setPatient(p);
            setEditing(false);
            toast('Patient details saved');
          }}
        />
      )}
    </div>
  );
}
