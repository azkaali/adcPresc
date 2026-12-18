import type { PatientSummary } from '../../shared/types.ts';
import { api } from '../api';
import { ageGender, formatDate } from './format';

const normalizeName = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Registered patients with exactly this name (ignoring case and spacing), to ask before registering the same
 * person twice. Returns none if the check fails: it is a safeguard, not a reason to block saving.
 */
export async function registeredWithName(name: string): Promise<PatientSummary[]> {
  const wanted = normalizeName(name);
  if (!wanted) return [];
  try {
    return (await api.patients.list(wanted, 50)).filter((p) => normalizeName(p.name) === wanted);
  } catch {
    return [];
  }
}

/** "0300-1234567 · 45 yrs / Male · last visit 8 Nov 2026", to tell patients with similar names apart. */
export function patientDetailsLine(p: PatientSummary): string {
  const lastVisit = p.last_visit ? `last visit ${formatDate(p.last_visit)}` : 'no visits yet';
  return [p.phone, ageGender(p.last_age, p.last_gender), lastVisit].filter(Boolean).join(' · ');
}
