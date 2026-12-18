import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, mock, test } from 'node:test';

// The database location is read when the server modules load, so set it before importing them.
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'adcpresc-test-'));
process.env.DATA_DIR = dataDir;
const { createApp } = await import('../server/app.ts');
const { db } = await import('../server/db.ts');

let server: Server;
let base = '';

before(async () => {
  server = createApp().listen(0);
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

after(() => {
  server.close();
  db.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

async function call(method: string, url: string, body?: unknown): Promise<{ status: number; body: any }> {
  const res = await fetch(base + url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: res.status === 204 ? null : await res.json() };
}

const URDU_DOSE = 'ایک گولی دن میں ایک بار';

test('a fresh database starts with medicines and sample diagnoses', async () => {
  const medicines = await call('GET', '/medicines');
  const diagnoses = await call('GET', '/diagnoses');
  assert.ok(medicines.body.length > 30);
  assert.ok(diagnoses.body.some((d: { disease_name: string }) => d.disease_name === 'Rheumatoid Arthritis'));
});

test('a medicine that already exists cannot be added twice', async () => {
  const res = await call('POST', '/medicines', { brand_name: 'plaquenil', strength: '200 MG', form: 'tablet' });
  assert.equal(res.status, 409);
  assert.match(res.body.error, /already in the medicine list/);
});

test('a medicine can be added with only a generic name', async () => {
  const res = await call('POST', '/medicines', { generic_name: 'Apremilast', strength: '30 mg', form: 'Tablet' });
  assert.equal(res.status, 201);
  assert.equal(res.body.brand_name, 'Apremilast');
});

test('saving a prescription counts usage, remembers the dose and can save a new diagnosis', async () => {
  const medicine = (await call('POST', '/medicines', { brand_name: 'Testrex', generic_name: 'Testine', strength: '10 mg', form: 'Tablet' })).body;
  const line = {
    medicine_id: medicine.id,
    brand_name: 'Testrex',
    generic_name: 'Testine',
    form: 'Tablet',
    potency: '10 mg',
    dosage_en: '1 tablet once daily',
    dosage_ur: URDU_DOSE,
    duration_en: '1 month',
    duration_ur: 'ایک مہینہ',
  };
  const rx = await call('POST', '/prescriptions', {
    patient_name: 'Patient A',
    patient_age: '52',
    disease_name: 'Test Disease',
    condition: 'Joint pain',
    template_action: 'create',
    medications: [line],
  });
  assert.equal(rx.status, 201);
  assert.ok(rx.body.diagnosis_id, 'prescription is linked to the new diagnosis');
  assert.deepEqual(rx.body.medications, [line]);

  const diagnosis = (await call('GET', `/diagnoses/${rx.body.diagnosis_id}`)).body;
  assert.equal(diagnosis.usage_count, 1);
  assert.equal(diagnosis.medications[0].dosage_ur, URDU_DOSE);

  const diagnoses = (await call('GET', '/diagnoses')).body;
  assert.equal(diagnoses[0].id, rx.body.diagnosis_id, 'the used diagnosis is listed first');

  const saved = (await call('GET', '/medicines')).body.find((m: { id: number }) => m.id === medicine.id);
  assert.equal(saved.usage_count, 1);
  assert.equal(saved.last_use.dosage_ur, URDU_DOSE);

  const byRxNumber = (await call('GET', `/prescriptions?q=RX-${String(rx.body.id).padStart(5, '0')}`)).body;
  assert.deepEqual(byRxNumber.map((r: { id: number }) => r.id), [rx.body.id]);
  const byName = (await call('GET', '/prescriptions?q=patient%20a')).body;
  assert.equal(byName.length, 1);

  const dashboard = (await call('GET', '/dashboard')).body;
  assert.equal(dashboard.counts.prescriptions_today, 1);
  assert.equal(dashboard.frequent_diagnoses[0].id, rx.body.diagnosis_id);
});

test('editing a prescription can update its diagnosis without counting another use', async () => {
  const created = (await call('POST', '/prescriptions', { patient_name: 'Patient B', diagnosis_id: 1, disease_name: 'Rheumatoid Arthritis' })).body;
  const before = (await call('GET', '/diagnoses/1')).body;
  const updated = await call('PUT', `/prescriptions/${created.id}`, {
    ...created,
    lab_conclusion: 'Anti-CCP strongly positive',
    template_action: 'update',
  });
  assert.equal(updated.status, 200);
  const after = (await call('GET', '/diagnoses/1')).body;
  assert.equal(after.lab_conclusion, 'Anti-CCP strongly positive');
  assert.equal(after.usage_count, before.usage_count);
});

test('a new patient is registered with a system-generated MR number', async () => {
  const first = (await call('POST', '/prescriptions', { patient_name: 'Patient M', patient_phone: '0300-1234567', patient_mr_no: 'TYPED' })).body;
  assert.ok(first.patient_id);
  assert.match(first.patient_mr_no, /^\d{6}$/, 'the MR # is generated, not taken from the request');
  assert.equal(first.patient_mr_no, String(first.patient_id).padStart(6, '0'));

  const patient = (await call('GET', `/patients/${first.patient_id}`)).body;
  assert.deepEqual(
    { mr_no: patient.mr_no, name: patient.name, phone: patient.phone },
    { mr_no: first.patient_mr_no, name: 'Patient M', phone: '0300-1234567' },
  );

  const other = (await call('POST', '/prescriptions', { patient_name: 'Patient N' })).body;
  assert.notEqual(other.patient_mr_no, first.patient_mr_no);
  assert.ok(other.patient_mr_no > first.patient_mr_no, 'MR numbers go up');
});

test('a returning patient keeps their MR number and their record stays current', async () => {
  const first = (await call('POST', '/prescriptions', { patient_name: 'Patient R', patient_phone: '0311-0000001', patient_age: '40' })).body;
  const followUp = (await call('POST', '/prescriptions', {
    patient_id: first.patient_id,
    patient_name: 'Patient R',
    patient_phone: '0311-0000002',
    patient_age: '41',
  })).body;
  assert.equal(followUp.patient_id, first.patient_id);
  assert.equal(followUp.patient_mr_no, first.patient_mr_no);

  // Found by name, phone or MR #, with the latest visit's details.
  for (const q of ['patient r', '0311-0000002', first.patient_mr_no]) {
    const found = (await call('GET', `/patients?q=${encodeURIComponent(q)}`)).body;
    assert.deepEqual(found.map((p: { id: number }) => p.id), [first.patient_id], `search for ${q}`);
    assert.equal(found[0].phone, '0311-0000002');
    assert.equal(found[0].visit_count, 2);
    assert.equal(found[0].last_age, '41');
  }

  // Correcting the first visit does not bring back the old phone number...
  await call('PUT', `/prescriptions/${first.id}`, { ...first, follow_up: 'After 2 weeks' });
  assert.equal((await call('GET', `/patients/${first.patient_id}`)).body.phone, '0311-0000002');
  // ...but a change made on it is saved to the patient.
  await call('PUT', `/prescriptions/${first.id}`, { ...first, patient_name: 'Patient R. Khan' });
  assert.equal((await call('GET', `/patients/${first.patient_id}`)).body.name, 'Patient R. Khan');
  assert.equal((await call('GET', `/prescriptions/${followUp.id}`)).body.patient_name, 'Patient R', 'prescriptions keep the name as issued');

  // An unknown patient id registers a new patient rather than failing.
  const unknown = (await call('POST', '/prescriptions', { patient_id: 999999, patient_name: 'Patient S' })).body;
  assert.notEqual(unknown.patient_id, 999999);
  assert.equal(unknown.patient_mr_no, String(unknown.patient_id).padStart(6, '0'));
  assert.equal((await call('GET', '/patients/999999')).status, 404);
});

test('patients can be registered, edited and listed with their visits', async () => {
  const registered = await call('POST', '/patients', { name: 'Patient P', phone: '0322-7777777', mr_no: 'TYPED' });
  assert.equal(registered.status, 201);
  const patient = registered.body;
  assert.equal(patient.mr_no, String(patient.id).padStart(6, '0'));
  assert.deepEqual(patient.prescriptions, []);
  assert.equal((await call('POST', '/patients', { name: ' ' })).status, 400);

  // Newly registered patients are listed first, even before their first visit.
  const listed = (await call('GET', '/patients')).body;
  assert.equal(listed[0].id, patient.id);
  assert.equal(listed[0].last_visit, null);

  const rx = (await call('POST', '/prescriptions', { patient_id: patient.id, patient_name: 'Patient P', patient_phone: '0322-7777777' })).body;
  const edited = (await call('PUT', `/patients/${patient.id}`, { name: 'Patient P. Ahmed', phone: '0322-8888888' })).body;
  assert.equal(edited.mr_no, patient.mr_no);
  assert.equal(edited.phone, '0322-8888888');
  assert.deepEqual(edited.prescriptions.map((p: { id: number }) => p.id), [rx.id]);
  assert.equal(edited.prescriptions[0].patient_name, 'Patient P', 'the prescription keeps the name it was issued with');

  // Someone with prescriptions cannot be deleted; a patient registered by mistake can, and their MR # is not reused.
  const withVisits = await call('DELETE', `/patients/${patient.id}`);
  assert.equal(withVisits.status, 409);
  assert.match(withVisits.body.error, /1 prescription/);
  const mistake = (await call('POST', '/patients', { name: 'Typo Patient' })).body;
  assert.equal((await call('DELETE', `/patients/${mistake.id}`)).status, 204);
  assert.equal((await call('GET', `/patients/${mistake.id}`)).status, 404);
  const next = (await call('POST', '/patients', { name: 'Next Patient' })).body;
  assert.ok(next.mr_no > mistake.mr_no, 'the deleted MR # is not given out again');
});

test('a duplicate record can be merged so all prescriptions are under one MR number', async () => {
  const kept = (await call('POST', '/patients', { name: 'Patient D' })).body;
  const duplicate = (await call('POST', '/patients', { name: 'Patient D', phone: '0345-1212121' })).body;
  const rx1 = (await call('POST', '/prescriptions', { patient_id: kept.id, patient_name: 'Patient D' })).body;
  const rx2 = (await call('POST', '/prescriptions', { patient_id: duplicate.id, patient_name: 'Patient D', patient_phone: '0345-1212121' })).body;
  assert.equal((await call('POST', `/patients/${kept.id}/merge`, { duplicate_id: kept.id })).status, 400);
  assert.equal((await call('POST', `/patients/${kept.id}/merge`, {})).status, 400);

  const merged = (await call('POST', `/patients/${kept.id}/merge`, { duplicate_id: duplicate.id })).body;
  assert.deepEqual(merged.prescriptions.map((p: { id: number }) => p.id).sort(), [rx1.id, rx2.id].sort());
  assert.equal(merged.phone, '0345-1212121', 'a missing phone is taken from the duplicate');
  const moved = (await call('GET', `/prescriptions/${rx2.id}`)).body;
  assert.deepEqual([moved.patient_id, moved.patient_mr_no], [kept.id, kept.mr_no]);
  assert.equal((await call('GET', `/patients/${duplicate.id}`)).status, 404);
});

test('prescriptions from before patients were registered are grouped by the MR number typed on them', async () => {
  const { registerEarlierPatients } = await import('../server/api.ts');
  const lastId = Math.max(...(await call('GET', '/patients')).body.map((p: { id: number }) => p.id));
  const insert = db.prepare(
    `INSERT INTO prescriptions (patient_name, patient_phone, patient_mr_no, visit_date) VALUES (?, ?, ?, ?)`,
  );
  const legacy = (name: string, phone: string, mrNo: string, date: string) =>
    Number(insert.run(name, phone, mrNo, date).lastInsertRowid);
  const free = String(lastId + 100); // not yet used, so it is kept
  const a1 = legacy('Old A', '', `00${free}`, '2025-01-05');
  const a2 = legacy('Old A.', '0333-1000000', free, '2025-03-01');
  const b = legacy('Old B', '', '1', '2025-02-01'); // MR 000001 is taken: gets a new number
  const c1 = legacy('Old C', '', '', '2025-02-02');
  const c2 = legacy('Old C', '', '', '2025-02-03'); // no MR number: not merged by name alone

  registerEarlierPatients();
  registerEarlierPatients(); // nothing left to do the second time

  const rx = async (id: number) => (await call('GET', `/prescriptions/${id}`)).body;
  const [A1, A2, B, C1, C2] = await Promise.all([a1, a2, b, c1, c2].map(rx));
  assert.equal(A1.patient_id, Number(free));
  assert.equal(A2.patient_id, Number(free));
  assert.equal(A1.patient_mr_no, free.padStart(6, '0'));
  const a = (await call('GET', `/patients/${free}`)).body;
  assert.deepEqual([a.name, a.phone, a.prescriptions.length], ['Old A.', '0333-1000000', 2], 'details from the latest visit');

  assert.ok(B.patient_id > Number(free), 'new numbers are handed out above kept ones');
  assert.notEqual(B.patient_mr_no, '000001');
  assert.notEqual(C1.patient_id, C2.patient_id);
  assert.equal((await call('POST', '/patients', { name: 'After' })).body.id, Math.max(B.patient_id, C1.patient_id, C2.patient_id) + 1);
});

// A 1×1 PNG and the start of a PDF: the server identifies files by their first bytes.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n% test\n');

async function upload(url: string, file: Buffer, type = 'application/octet-stream'): Promise<{ status: number; body: any }> {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': type }, body: file });
  return { status: res.status, body: await res.json() };
}

test('scanned prescriptions are saved against a patient', async () => {
  const patient = (await call('POST', '/patients', { name: 'Scan Patient' })).body;
  const meta = new URLSearchParams({ document_date: '2020-03-04', notes: 'Dr. X, Lahore', file_name: 'page-1.png' });
  const png = await upload(`${base}/patients/${patient.id}/scans?${meta}`, PNG, 'image/png');
  assert.equal(png.status, 201);
  assert.deepEqual(
    [png.body.patient_id, png.body.document_date, png.body.notes, png.body.file_name, png.body.mime_type, png.body.size],
    [patient.id, '2020-03-04', 'Dr. X, Lahore', 'page-1.png', 'image/png', PNG.length],
  );
  const pdf = await upload(`${base}/patients/${patient.id}/scans`, PDF, 'image/png');
  assert.equal(pdf.body.mime_type, 'application/pdf', 'the type comes from the file, not the request');
  assert.match(pdf.body.document_date, /^\d{4}-\d{2}-\d{2}$/, 'the date defaults to today');

  const notAScan = await upload(`${base}/patients/${patient.id}/scans`, Buffer.from('<html>hi</html>'), 'image/png');
  assert.equal(notAScan.status, 415);
  assert.equal((await upload(`${base}/patients/999999/scans`, PNG)).status, 404);
  assert.equal((await upload(`${base}/patients/${patient.id}/scans`, Buffer.alloc(0))).status, 400);

  const file = await fetch(`${base}/scans/${png.body.id}/file`);
  assert.equal(file.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), PNG);

  const record = (await call('GET', `/patients/${patient.id}`)).body;
  assert.deepEqual(record.scans.map((s: { id: number }) => s.id), [pdf.body.id, png.body.id], 'newest first');
  assert.equal('content' in record.scans[0], false, 'files are not sent with the record');
  assert.equal((await call('DELETE', `/patients/${patient.id}`)).status, 409, 'a patient with scans is kept');

  const duplicate = (await call('POST', '/patients', { name: 'Scan Patient 2' })).body;
  const theirs = await upload(`${base}/patients/${duplicate.id}/scans`, PNG);
  const merged = (await call('POST', `/patients/${patient.id}/merge`, { duplicate_id: duplicate.id })).body;
  assert.ok(merged.scans.some((s: { id: number }) => s.id === theirs.body.id), 'merging brings the scans along');

  assert.equal((await call('DELETE', `/scans/${png.body.id}`)).status, 204);
  assert.equal((await fetch(`${base}/scans/${png.body.id}/file`)).status, 404);
});

test('a phone link can only add scans to its own patient, and expires', async () => {
  const { phoneApp, issuePhoneToken } = await import('../server/phone.ts');
  const phone = phoneApp().listen(0, '127.0.0.1');
  await once(phone, 'listening');
  const phoneBase = `http://127.0.0.1:${(phone.address() as AddressInfo).port}`;
  try {
    const patient = (await call('POST', '/patients', { name: 'Phone <Patient>' })).body;
    const { token } = issuePhoneToken(patient.id);
    const page = await fetch(`${phoneBase}/s/${token}`);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.ok(html.includes('Phone &lt;Patient&gt;') && html.includes(patient.mr_no));

    const saved = await upload(`${phoneBase}/s/${token}/scans?notes=From%20phone`, PNG, 'image/png');
    assert.equal(saved.status, 201);
    assert.deepEqual(Object.keys(saved.body), ['id'], 'the phone is told nothing else');
    assert.equal((await call('GET', `/patients/${patient.id}`)).body.scans[0].notes, 'From phone');

    assert.equal((await fetch(`${phoneBase}/api/patients`)).status, 404, 'the app is not reachable from the phone server');
    assert.equal((await fetch(`${phoneBase}/s/not-a-token`)).status, 410);
    assert.equal((await upload(`${phoneBase}/s/not-a-token/scans`, PNG)).status, 410);

    mock.timers.enable({ apis: ['Date'], now: Date.now() + 31 * 60_000 });
    assert.equal((await fetch(`${phoneBase}/s/${token}`)).status, 410, 'links stop working after 30 minutes');
    assert.equal((await upload(`${phoneBase}/s/${token}/scans`, PNG)).status, 410);
  } finally {
    mock.timers.reset();
    phone.close();
  }
});

test('deleting a medicine keeps its name on saved prescriptions', async () => {
  const medicine = (await call('POST', '/medicines', { brand_name: 'Gonex', strength: '5 mg', form: 'Tablet' })).body;
  const rx = (await call('POST', '/prescriptions', {
    patient_name: 'Patient C',
    medications: [{ medicine_id: medicine.id, brand_name: 'Gonex', potency: '5 mg' }],
  })).body;
  assert.equal((await call('DELETE', `/medicines/${medicine.id}`)).status, 204);
  const reloaded = (await call('GET', `/prescriptions/${rx.id}`)).body;
  assert.equal(reloaded.medications[0].brand_name, 'Gonex');
  assert.equal(reloaded.medications[0].medicine_id, null);
});

test('invalid requests get clear errors', async () => {
  assert.equal((await call('POST', '/prescriptions', { patient_name: '  ' })).status, 400);
  assert.equal((await call('POST', '/diagnoses', {})).status, 400);
  assert.equal((await call('GET', '/prescriptions/999999')).status, 404);
  assert.equal((await call('GET', '/diagnoses/abc')).status, 404);
  assert.equal((await call('GET', '/nothing-here')).status, 404);
});

test('dictation explains when the AI key is missing', async () => {
  const key = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    assert.equal((await call('POST', '/dictation/medications', { transcript: '  ' })).status, 400);
    const res = await call('POST', '/dictation/medications', { transcript: 'آرکوکسیا 90 ایک گولی رات کو' });
    assert.equal(res.status, 503);
    assert.match(res.body.error, /GEMINI_API_KEY/);
  } finally {
    if (key !== undefined) process.env.GEMINI_API_KEY = key;
  }
});

test('dictated lines only trust medicine ids that are on the list', async () => {
  const { toLines } = await import('../server/dictation.ts');
  const medicines = [{ id: 7, brand_name: 'Arcoxia', generic_name: 'Etoricoxib', strength: '90 mg', form: 'Tablet' }];
  const entry = { potency: '', dosage_ur: 'ایک گولی رات کو', dosage_en: '1 tablet at night', duration_ur: '', duration_en: '' };
  const lines = toLines(
    {
      medications: [
        { ...entry, medicine_id: 7, name: 'Arcoxia' },
        { ...entry, medicine_id: 999, name: 'Madeupine' },
        { ...entry, medicine_id: 0, name: '' },
      ],
    },
    medicines,
  );
  assert.deepEqual(lines, [
    {
      medicine_id: 7,
      brand_name: 'Arcoxia',
      generic_name: 'Etoricoxib',
      form: 'Tablet',
      potency: '90 mg',
      dosage_en: '1 tablet at night',
      dosage_ur: 'ایک گولی رات کو',
      duration_en: '',
      duration_ur: '',
    },
    {
      medicine_id: null,
      brand_name: 'Madeupine',
      generic_name: '',
      form: '',
      potency: '',
      dosage_en: '1 tablet at night',
      dosage_ur: 'ایک گولی رات کو',
      duration_en: '',
      duration_ur: '',
    },
  ]);
  assert.deepEqual(toLines({ nonsense: true }, medicines), []);
});

test('settings save only known keys', async () => {
  const res = await call('PUT', '/settings', { doctor_name: 'Dr. Test', unknown_key: 'x' });
  assert.equal(res.body.doctor_name, 'Dr. Test');
  assert.equal('unknown_key' in res.body, false);
});
