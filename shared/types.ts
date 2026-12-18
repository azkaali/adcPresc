// Types shared by the API server and the web client.

/** The dosing details of one medication line, in English and Urdu. */
export interface DosageDetails {
  potency: string;
  dosage_en: string;
  dosage_ur: string;
  duration_en: string;
  duration_ur: string;
}

export interface Medicine {
  id: number;
  brand_name: string;
  generic_name: string;
  /** Default potency, e.g. "200 mg". */
  strength: string;
  /** Tablet, Capsule, Injection, ... */
  form: string;
  manufacturer: string;
  usage_count: number;
  /** How this medicine was dosed the last time it was prescribed, used to prefill new lines. */
  last_use: DosageDetails | null;
}

export type MedicineInput = Pick<Medicine, 'brand_name' | 'generic_name' | 'strength' | 'form' | 'manufacturer'>;

/** One medicine on a diagnosis template or a prescription. */
export interface MedicationLine extends DosageDetails {
  medicine_id: number | null;
  brand_name: string;
  generic_name: string;
  form: string;
}

export interface Diagnosis {
  id: number;
  disease_name: string;
  condition: string;
  lab_conclusion: string;
  advice_en: string;
  advice_ur: string;
  usage_count: number;
  last_used_at: string | null;
  created_at: string;
  updated_at: string;
  medications: MedicationLine[];
}

export type DiagnosisInput = Pick<
  Diagnosis,
  'disease_name' | 'condition' | 'lab_conclusion' | 'advice_en' | 'advice_ur' | 'medications'
>;

export interface DiagnosisSummary {
  id: number;
  disease_name: string;
  condition: string;
  usage_count: number;
  last_used_at: string | null;
  medication_count: number;
}

/**
 * A registered patient. Patients are registered on the Patients page or when their first prescription is
 * saved; the system generates their MR number then, and it never changes.
 */
export interface Patient {
  id: number;
  mr_no: string;
  name: string;
  phone: string;
  created_at: string;
  updated_at: string;
  /** Newest first. */
  prescriptions: PrescriptionSummary[];
  /** Scanned paper prescriptions, newest first (pages of one prescription in the order scanned). */
  scans: ScannedPrescription[];
}

/** A photo or PDF of a paper prescription, saved against a patient. The file is at /api/scans/:id/file. */
export interface ScannedPrescription {
  id: number;
  patient_id: number;
  /** YYYY-MM-DD: the date on the prescription. */
  document_date: string;
  notes: string;
  file_name: string;
  /** image/jpeg, image/png, image/webp, image/gif or application/pdf */
  mime_type: string;
  /** Bytes. */
  size: number;
  created_at: string;
}

/** A short-lived link that lets a phone on the clinic network add scans to one patient. */
export interface PhoneLink {
  url: string;
  /** The link as a QR code image (data URL). */
  qr_code: string;
  /** ISO timestamp. */
  expires_at: string;
}

export type PatientInput = Pick<Patient, 'name' | 'phone'>;

/** A patient as listed in search results, with details of their latest visit to tell similar names apart. */
export interface PatientSummary {
  id: number;
  mr_no: string;
  name: string;
  phone: string;
  visit_count: number;
  /** YYYY-MM-DD of the latest prescription, or null if there is none. */
  last_visit: string | null;
  /** Age and gender as recorded at the latest visit. */
  last_age: string;
  last_gender: string;
}

export interface Prescription {
  id: number;
  /** Every prescription belongs to a registered patient. */
  patient_id: number;
  patient_name: string;
  patient_age: string;
  patient_gender: string;
  patient_phone: string;
  /** The patient's MR number, copied from the patient record when the prescription is saved. */
  patient_mr_no: string;
  /** YYYY-MM-DD */
  visit_date: string;
  diagnosis_id: number | null;
  disease_name: string;
  condition: string;
  lab_conclusion: string;
  advice_en: string;
  advice_ur: string;
  follow_up: string;
  created_at: string;
  updated_at: string;
  medications: MedicationLine[];
}

/**
 * What to do with the diagnosis template when saving a prescription:
 * - "update": write this prescription's diagnosis details back to the chosen template
 * - "create": save them as a new template
 */
export type TemplateAction = 'none' | 'update' | 'create';

/**
 * With `patient_id` null, saving registers a new patient (and generates their MR number). Otherwise the
 * prescription is for that patient, and name or phone changes are saved to their record.
 */
export type PrescriptionInput = Omit<Prescription, 'id' | 'patient_id' | 'patient_mr_no' | 'created_at' | 'updated_at'> & {
  patient_id: number | null;
  template_action?: TemplateAction;
};

export interface PrescriptionSummary {
  id: number;
  patient_id: number;
  patient_name: string;
  patient_age: string;
  patient_gender: string;
  patient_phone: string;
  patient_mr_no: string;
  visit_date: string;
  disease_name: string;
  medication_count: number;
}

export interface DashboardData {
  counts: {
    prescriptions_today: number;
    prescriptions_month: number;
    prescriptions_total: number;
    diagnoses: number;
    medicines: number;
  };
  frequent_diagnoses: DiagnosisSummary[];
  recent_prescriptions: PrescriptionSummary[];
}

export interface Settings {
  clinic_name: string;
  clinic_address: string;
  clinic_phone: string;
  doctor_name: string;
  doctor_qualifications: string;
  doctor_specialty: string;
  doctor_registration: string;
  print_footer: string;
}
