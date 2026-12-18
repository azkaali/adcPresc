import type {
  DashboardData,
  Diagnosis,
  DiagnosisInput,
  DiagnosisSummary,
  MedicationLine,
  Medicine,
  MedicineInput,
  Patient,
  PatientInput,
  PatientSummary,
  PhoneLink,
  Prescription,
  PrescriptionInput,
  PrescriptionSummary,
  ScannedPrescription,
  Settings,
} from '../shared/types.ts';

/** Sends `body` as JSON, or as-is when it is a file (Blob). */
async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const file = body instanceof Blob ? body : null;
  let res: Response;
  try {
    res = await fetch(`/api${url}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': file ? file.type || 'application/octet-stream' : 'application/json' },
      body: body === undefined ? undefined : (file ?? JSON.stringify(body)),
    });
  } catch {
    throw new Error('Cannot reach the server. Make sure the app is running.');
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? `Request failed (${res.status})`);
  return data as T;
}

export const api = {
  dashboard: () => request<DashboardData>('GET', '/dashboard'),

  medicines: {
    list: () => request<Medicine[]>('GET', '/medicines'),
    create: (input: MedicineInput) => request<Medicine>('POST', '/medicines', input),
    update: (id: number, input: MedicineInput) => request<Medicine>('PUT', `/medicines/${id}`, input),
    remove: (id: number) => request<null>('DELETE', `/medicines/${id}`),
  },

  diagnoses: {
    list: () => request<DiagnosisSummary[]>('GET', '/diagnoses'),
    get: (id: number) => request<Diagnosis>('GET', `/diagnoses/${id}`),
    create: (input: DiagnosisInput) => request<Diagnosis>('POST', '/diagnoses', input),
    update: (id: number, input: DiagnosisInput) => request<Diagnosis>('PUT', `/diagnoses/${id}`, input),
    remove: (id: number) => request<null>('DELETE', `/diagnoses/${id}`),
  },

  patients: {
    list: (q = '', limit = 200) => request<PatientSummary[]>('GET', `/patients?q=${encodeURIComponent(q)}&limit=${limit}`),
    get: (id: number) => request<Patient>('GET', `/patients/${id}`),
    create: (input: PatientInput) => request<Patient>('POST', '/patients', input),
    update: (id: number, input: PatientInput) => request<Patient>('PUT', `/patients/${id}`, input),
    remove: (id: number) => request<null>('DELETE', `/patients/${id}`),
    /** Moves the duplicate's prescriptions into patient `id` and retires the duplicate's MR #. */
    merge: (id: number, duplicateId: number) => request<Patient>('POST', `/patients/${id}/merge`, { duplicate_id: duplicateId }),
    phoneLink: (id: number) => request<PhoneLink>('POST', `/patients/${id}/phone-link`, {}),
  },

  scans: {
    upload: (patientId: number, file: Blob, meta: Pick<ScannedPrescription, 'document_date' | 'notes' | 'file_name'>) =>
      request<ScannedPrescription>('POST', `/patients/${patientId}/scans?${new URLSearchParams(meta)}`, file),
    remove: (id: number) => request<null>('DELETE', `/scans/${id}`),
    fileUrl: (id: number) => `/api/scans/${id}/file`,
  },

  prescriptions: {
    list: (q = '') => request<PrescriptionSummary[]>('GET', `/prescriptions?q=${encodeURIComponent(q)}`),
    get: (id: number) => request<Prescription>('GET', `/prescriptions/${id}`),
    create: (input: PrescriptionInput) => request<Prescription>('POST', '/prescriptions', input),
    update: (id: number, input: PrescriptionInput) => request<Prescription>('PUT', `/prescriptions/${id}`, input),
    remove: (id: number) => request<null>('DELETE', `/prescriptions/${id}`),
  },

  dictation: {
    medications: (transcript: string) =>
      request<{ medications: MedicationLine[] }>('POST', '/dictation/medications', { transcript }),
  },

  settings: {
    get: () => request<Settings>('GET', '/settings'),
    save: (settings: Settings) => request<Settings>('PUT', '/settings', settings),
  },
};
