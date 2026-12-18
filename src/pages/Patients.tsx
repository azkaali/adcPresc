import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Search, UserPlus, Users } from 'lucide-react';
import type { PatientSummary } from '../../shared/types.ts';
import { api } from '../api';
import { PatientFormModal } from '../components/PatientFormModal';
import { useToast } from '../components/Toast';
import { VoiceButton } from '../components/VoiceButton';
import { ageGender, formatDate } from '../lib/format';
import { useDebouncedEffect } from '../lib/hooks';
import { EmptyState, ErrorState, Loading } from './states';

const LIMIT = 200;

export default function Patients() {
  const navigate = useNavigate();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<PatientSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const requestId = useRef(0);

  useDebouncedEffect(query, 200, (q) => {
    const current = ++requestId.current;
    api.patients
      .list(q.trim(), LIMIT)
      .then((result) => current === requestId.current && setRows(result))
      .catch((err: Error) => setError(err.message));
  });

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Patients</h1>
          <p className="muted">Every registered patient, most recently seen first. Each has a system-generated MR #.</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={() => setRegistering(true)}>
            <UserPlus size={16} /> Register patient
          </button>
        </div>
      </header>

      <div className="search-box search-box-lg">
        <Search size={18} aria-hidden />
        <input
          className="search-box-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, phone or MR #…"
          aria-label="Search patients"
          autoFocus
        />
        <VoiceButton label="Say the patient name" onText={setQuery} />
      </div>

      {error ? (
        <ErrorState message={error} />
      ) : rows === null ? (
        <Loading />
      ) : rows.length === 0 ? (
        <EmptyState icon={<Users size={28} />} title={query ? 'No patients match your search' : 'No patients yet'}>
          {!query && <p className="muted">Patients are registered here, or automatically when their first prescription is saved.</p>}
        </EmptyState>
      ) : (
        <div className="card card-flush">
          <table className="table table-clickable">
            <thead>
              <tr>
                <th>MR #</th>
                <th>Patient</th>
                <th>Phone</th>
                <th>Age / Sex</th>
                <th>Last visit</th>
                <th className="num">Visits</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} onClick={() => navigate(`/patients/${p.id}`)}>
                  <td className="nowrap muted">{p.mr_no}</td>
                  <td>
                    <Link to={`/patients/${p.id}`} onClick={(e) => e.stopPropagation()}>
                      <strong>{p.name}</strong>
                    </Link>
                  </td>
                  <td className="nowrap">{p.phone || '—'}</td>
                  <td className="nowrap">{ageGender(p.last_age, p.last_gender) || '—'}</td>
                  <td className="nowrap">{p.last_visit ? formatDate(p.last_visit) : <span className="muted">—</span>}</td>
                  <td className="num">{p.visit_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === LIMIT && <p className="table-note muted">Showing the {LIMIT} most recent. Search to find others.</p>}
        </div>
      )}

      {registering && (
        <PatientFormModal
          onClose={() => setRegistering(false)}
          onSaved={(p) => {
            toast(`${p.name} registered — MR # ${p.mr_no}`);
            navigate(`/patients/${p.id}`);
          }}
        />
      )}
    </div>
  );
}
