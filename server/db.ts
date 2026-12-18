import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';

const DATA_DIR = process.env.DATA_DIR ?? path.join(import.meta.dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const DB_PATH = path.join(DATA_DIR, 'clinic.db');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS medicines (
    id            INTEGER PRIMARY KEY,
    brand_name    TEXT NOT NULL,
    generic_name  TEXT NOT NULL DEFAULT '',
    strength      TEXT NOT NULL DEFAULT '',
    form          TEXT NOT NULL DEFAULT '',
    manufacturer  TEXT NOT NULL DEFAULT '',
    usage_count   INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at    TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE UNIQUE INDEX IF NOT EXISTS medicines_unique
    ON medicines (brand_name COLLATE NOCASE, strength COLLATE NOCASE, form COLLATE NOCASE);

  CREATE TABLE IF NOT EXISTS diagnoses (
    id              INTEGER PRIMARY KEY,
    disease_name    TEXT NOT NULL,
    condition       TEXT NOT NULL DEFAULT '',
    lab_conclusion  TEXT NOT NULL DEFAULT '',
    advice_en       TEXT NOT NULL DEFAULT '',
    advice_ur       TEXT NOT NULL DEFAULT '',
    usage_count     INTEGER NOT NULL DEFAULT 0,
    last_used_at    TEXT,
    created_at      TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS diagnosis_medications (
    id            INTEGER PRIMARY KEY,
    diagnosis_id  INTEGER NOT NULL REFERENCES diagnoses(id) ON DELETE CASCADE,
    position      INTEGER NOT NULL,
    medicine_id   INTEGER REFERENCES medicines(id) ON DELETE SET NULL,
    brand_name    TEXT NOT NULL DEFAULT '',
    generic_name  TEXT NOT NULL DEFAULT '',
    form          TEXT NOT NULL DEFAULT '',
    potency       TEXT NOT NULL DEFAULT '',
    dosage_en     TEXT NOT NULL DEFAULT '',
    dosage_ur     TEXT NOT NULL DEFAULT '',
    duration_en   TEXT NOT NULL DEFAULT '',
    duration_ur   TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS diagnosis_medications_owner ON diagnosis_medications (diagnosis_id);

  -- The MR number is generated from the id when the patient is registered (registerPatient in api.ts).
  -- AUTOINCREMENT means an id, and so an MR number, is never handed out twice.
  CREATE TABLE IF NOT EXISTS patients (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    mr_no       TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL,
    phone       TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  -- Prescriptions keep their own copy of the patient's name, phone and MR number as issued.
  CREATE TABLE IF NOT EXISTS prescriptions (
    id              INTEGER PRIMARY KEY,
    patient_id      INTEGER REFERENCES patients(id) ON DELETE SET NULL,
    patient_name    TEXT NOT NULL,
    patient_age     TEXT NOT NULL DEFAULT '',
    patient_gender  TEXT NOT NULL DEFAULT '',
    patient_phone   TEXT NOT NULL DEFAULT '',
    patient_mr_no   TEXT NOT NULL DEFAULT '',
    visit_date      TEXT NOT NULL,
    diagnosis_id    INTEGER REFERENCES diagnoses(id) ON DELETE SET NULL,
    disease_name    TEXT NOT NULL DEFAULT '',
    condition       TEXT NOT NULL DEFAULT '',
    lab_conclusion  TEXT NOT NULL DEFAULT '',
    advice_en       TEXT NOT NULL DEFAULT '',
    advice_ur       TEXT NOT NULL DEFAULT '',
    follow_up       TEXT NOT NULL DEFAULT '',
    created_at      TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE INDEX IF NOT EXISTS prescriptions_visit_date ON prescriptions (visit_date);

  CREATE TABLE IF NOT EXISTS prescription_medications (
    id               INTEGER PRIMARY KEY,
    prescription_id  INTEGER NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
    position         INTEGER NOT NULL,
    medicine_id      INTEGER REFERENCES medicines(id) ON DELETE SET NULL,
    brand_name       TEXT NOT NULL DEFAULT '',
    generic_name     TEXT NOT NULL DEFAULT '',
    form             TEXT NOT NULL DEFAULT '',
    potency          TEXT NOT NULL DEFAULT '',
    dosage_en        TEXT NOT NULL DEFAULT '',
    dosage_ur        TEXT NOT NULL DEFAULT '',
    duration_en      TEXT NOT NULL DEFAULT '',
    duration_ur      TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS prescription_medications_owner ON prescription_medications (prescription_id);
  CREATE INDEX IF NOT EXISTS prescription_medications_medicine ON prescription_medications (medicine_id);

  -- Photos and PDFs of paper prescriptions, kept in the database so that a backup includes them.
  -- AUTOINCREMENT: an id is never reused, so a scan's file URL can be cached.
  CREATE TABLE IF NOT EXISTS scanned_prescriptions (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id     INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    document_date  TEXT NOT NULL,
    notes          TEXT NOT NULL DEFAULT '',
    file_name      TEXT NOT NULL DEFAULT '',
    mime_type      TEXT NOT NULL,
    size           INTEGER NOT NULL,
    content        BLOB NOT NULL,
    created_at     TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );
  CREATE INDEX IF NOT EXISTS scanned_prescriptions_patient ON scanned_prescriptions (patient_id);

  CREATE TABLE IF NOT EXISTS settings (
    key    TEXT PRIMARY KEY,
    value  TEXT NOT NULL
  );
`);

// Databases created before patients were added. Their prescriptions are put into patient records on
// startup (registerEarlierPatients in api.ts).
if (!db.prepare(`SELECT 1 FROM pragma_table_info('prescriptions') WHERE name = 'patient_id'`).get()) {
  db.exec(`ALTER TABLE prescriptions ADD COLUMN patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL`);
}
db.exec(`CREATE INDEX IF NOT EXISTS prescriptions_patient ON prescriptions (patient_id)`);

const statements = new Map<string, StatementSync>();

function prepare(sql: string): StatementSync {
  let stmt = statements.get(sql);
  if (!stmt) {
    stmt = db.prepare(sql);
    statements.set(sql, stmt);
  }
  return stmt;
}

export function all<T>(sql: string, ...params: SQLInputValue[]): T[] {
  return prepare(sql).all(...params) as unknown as T[];
}

export function get<T>(sql: string, ...params: SQLInputValue[]): T | undefined {
  return prepare(sql).get(...params) as unknown as T | undefined;
}

export function run(sql: string, ...params: SQLInputValue[]) {
  const result = prepare(sql).run(...params);
  return { changes: Number(result.changes), lastInsertRowid: Number(result.lastInsertRowid) };
}

export function transaction<T>(fn: () => T): T {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
