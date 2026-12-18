// Scanned paper prescriptions: photos or PDFs stored against a patient.
import type { Response } from 'express';
import type { ScannedPrescription } from '../shared/types.ts';
import { get, run } from './db.ts';
import { HttpError } from './errors.ts';

export const MAX_SCAN_BYTES = 20 * 1024 * 1024;

/** Every column except the file itself. */
export const SCAN_COLUMNS = 'id, patient_id, document_date, notes, file_name, mime_type, size, created_at';

// The file type is read from the content, not taken from the request.
const SIGNATURES: [mimeType: string, matches: (b: Buffer) => boolean][] = [
  ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/png', (b) => b.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n'],
  ['image/webp', (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'],
  ['image/gif', (b) => b.toString('latin1', 0, 4) === 'GIF8'],
  ['application/pdf', (b) => b.toString('latin1', 0, 5) === '%PDF-'],
];

type ScanMeta = Pick<ScannedPrescription, 'document_date' | 'notes' | 'file_name'>;

const str = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Date, notes and file name, sent as query parameters alongside the file. */
export function scanMeta(query: Record<string, unknown>): ScanMeta {
  const date = str(query.document_date, 10);
  return {
    document_date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : get<{ d: string }>(`SELECT date('now', 'localtime') AS d`)!.d,
    notes: str(query.notes, 500),
    file_name: str(query.file_name, 200),
  };
}

export function saveScan(patientId: number, content: unknown, meta: ScanMeta): ScannedPrescription {
  if (!Buffer.isBuffer(content) || content.length === 0) throw new HttpError(400, 'No file was received');
  const mimeType = SIGNATURES.find(([, matches]) => matches(content))?.[0];
  if (!mimeType) throw new HttpError(415, 'Only photos (JPEG, PNG, WebP) and PDF files can be saved');
  if (!get('SELECT 1 FROM patients WHERE id = ?', patientId)) throw new HttpError(404, 'Patient not found');
  const { lastInsertRowid } = run(
    `INSERT INTO scanned_prescriptions (patient_id, document_date, notes, file_name, mime_type, size, content)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    patientId, meta.document_date, meta.notes, meta.file_name, mimeType, content.length, content,
  );
  return get<ScannedPrescription>(`SELECT ${SCAN_COLUMNS} FROM scanned_prescriptions WHERE id = ?`, lastInsertRowid)!;
}

export function sendScan(res: Response, id: number) {
  const scan = get<{ mime_type: string; file_name: string; content: Uint8Array }>(
    'SELECT mime_type, file_name, content FROM scanned_prescriptions WHERE id = ?',
    id,
  );
  if (!scan) throw new HttpError(404, 'Scan not found');
  res.set({
    'Content-Type': scan.mime_type,
    'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(scan.file_name || `scan-${id}`)}`,
    'X-Content-Type-Options': 'nosniff',
    // A scan never changes, and ids are never reused.
    'Cache-Control': 'private, max-age=31536000, immutable',
  });
  res.send(Buffer.from(scan.content.buffer, scan.content.byteOffset, scan.content.byteLength));
}
