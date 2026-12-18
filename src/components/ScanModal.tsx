import { useEffect, useRef, useState, type DragEvent } from 'react';
import { FileText, Upload, X } from 'lucide-react';
import type { Patient, PhoneLink, ScannedPrescription } from '../../shared/types.ts';
import { api } from '../api';
import { todayISO } from '../lib/format';
import { formatSize, MAX_SCAN_BYTES, prepareScan, SCAN_ACCEPT } from '../lib/scans';
import { Loading } from '../pages/states';
import { cx, Field, TextInput } from './fields';
import { Modal } from './Modal';

interface Props {
  patient: Patient;
  onClose: () => void;
  /** Called with the patient's updated record whenever scans are added. */
  onChanged: (patient: Patient) => void;
}

/** Adds scanned paper prescriptions to a patient, from a phone (QR code) or from files on this computer. */
export function ScanModal({ patient, onClose, onChanged }: Props) {
  const [mode, setMode] = useState<'phone' | 'computer'>('phone');
  return (
    <Modal title={`Scan prescription · ${patient.name}, MR # ${patient.mr_no}`} onClose={onClose}>
      <div className="modal-body stack">
        <div className="segmented segmented-fill" role="group" aria-label="How to scan">
          {(['phone', 'computer'] as const).map((m) => (
            <button key={m} type="button" className={cx(mode === m && 'active')} aria-pressed={mode === m} onClick={() => setMode(m)}>
              {m === 'phone' ? 'With phone camera' : 'From this computer'}
            </button>
          ))}
        </div>
        {mode === 'phone' ? (
          <PhoneScan patient={patient} onChanged={onChanged} onDone={onClose} />
        ) : (
          <ComputerUpload patient={patient} onChanged={onChanged} onDone={onClose} />
        )}
      </div>
    </Modal>
  );
}

interface PartProps {
  patient: Patient;
  onChanged: (patient: Patient) => void;
  onDone: () => void;
}

function PhoneScan({ patient, onChanged, onDone }: PartProps) {
  const [link, setLink] = useState<PhoneLink | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [received, setReceived] = useState<ScannedPrescription[]>([]);
  const onChangedRef = useRef(onChanged);
  useEffect(() => {
    onChangedRef.current = onChanged;
  });

  useEffect(() => {
    let cancelled = false;
    api.patients
      .phoneLink(patient.id)
      .then((l) => !cancelled && setLink(l))
      .catch((err: Error) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [patient.id]);

  // Pages taken on the phone show up here, and on the patient's page, as they arrive.
  useEffect(() => {
    if (!link) return;
    const before = new Set(patient.scans.map((s) => s.id));
    let count = 0;
    const timer = setInterval(async () => {
      if (Date.now() > Date.parse(link.expires_at)) clearInterval(timer);
      try {
        const fresh = await api.patients.get(patient.id);
        const added = fresh.scans.filter((s) => !before.has(s.id));
        if (added.length !== count) {
          count = added.length;
          setReceived(added);
          onChangedRef.current(fresh);
        }
      } catch {
        // Checking again in a moment.
      }
    }, 3000);
    return () => clearInterval(timer);
    // Restarted only for a new link: `patient` itself changes as pages arrive.
  }, [link]);

  if (error) {
    return (
      <>
        <p className="form-error">{error}</p>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onDone}>
            Close
          </button>
        </div>
      </>
    );
  }
  if (!link) return <Loading label="Preparing the phone link…" />;

  const until = new Date(link.expires_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return (
    <>
      <div className="phone-scan">
        <img className="qr-code" src={link.qr_code} alt="QR code that opens the camera page on the phone" />
        <ol className="steps">
          <li>
            Put the phone and this computer on the same network: the clinic Wi-Fi, or the phone's hotspot with this
            computer connected to it.
          </li>
          <li>Point the phone's camera at this code and open the link.</li>
          <li>Take a photo of each page. They are saved to this patient straight away.</li>
        </ol>
      </div>
      <p className="muted small">
        No QR reader? Type <code className="break-all">{link.url}</code> in the phone's browser. The link works until {until} and
        only for this patient.
      </p>
      {received.length > 0 && (
        <div className="received">
          <strong>
            {received.length} page{received.length === 1 ? '' : 's'} received
          </strong>
          <ScanThumbs scans={received} />
        </div>
      )}
      <details className="muted small">
        <summary>The phone cannot open the page?</summary>
        Check that the phone and this computer are on the same network: the phone on the clinic Wi-Fi (not on mobile
        data or a guest network), or this computer connected to the phone's hotspot. If you just changed networks,
        close this window and open it again for a new code. If Windows asked whether to allow Node.js, choose{' '}
        <strong>Allow</strong>. A phone hotspot usually counts as a <em>public</em> network, so tick Public too; to
        change it later, search Windows for “Allow an app through Windows Firewall”.
      </details>
      <div className="modal-actions">
        <button type="button" className="btn btn-primary" onClick={onDone}>
          Done
        </button>
      </div>
    </>
  );
}

function ScanThumbs({ scans }: { scans: ScannedPrescription[] }) {
  return (
    <div className="scan-strip">
      {scans.map((s) =>
        s.mime_type === 'application/pdf' ? (
          <span key={s.id} className="scan-strip-item scan-pdf">
            PDF
          </span>
        ) : (
          <img key={s.id} className="scan-strip-item" src={api.scans.fileUrl(s.id)} alt="" />
        ),
      )}
    </div>
  );
}

interface ChosenFile {
  key: number;
  file: File;
  preview: string | null;
}

function ComputerUpload({ patient, onChanged, onDone }: PartProps) {
  const [files, setFiles] = useState<ChosenFile[]>([]);
  const [date, setDate] = useState(todayISO);
  const [notes, setNotes] = useState('');
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const nextKey = useRef(0);
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const add = (list: Iterable<File>) => {
    const chosen = [...list];
    const usable = chosen.filter((f) => SCAN_ACCEPT.split(',').includes(f.type) && f.size <= MAX_SCAN_BYTES);
    setError(
      usable.length < chosen.length ? 'Some files were left out: only photos (JPEG, PNG, WebP) and PDFs up to 20 MB can be saved.' : null,
    );
    const entries = usable.map((file) => {
      const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
      if (preview) previews.current.push(preview);
      return { key: nextKey.current++, file, preview };
    });
    setFiles((current) => [...current, ...entries]);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    add(e.dataTransfer.files);
  };

  const refresh = () => api.patients.get(patient.id).then(onChanged, () => {});

  const save = async () => {
    setError(null);
    for (const [i, { file }] of files.entries()) {
      setProgress(`Saving ${i + 1} of ${files.length}…`);
      try {
        const { body, name } = await prepareScan(file);
        await api.scans.upload(patient.id, body, { document_date: date, notes: notes.trim(), file_name: name });
      } catch (err) {
        // Keep the files that were not saved, so they can be tried again.
        setFiles((current) => current.slice(i));
        setError(`${file.name}: ${(err as Error).message}`);
        setProgress(null);
        if (i > 0) await refresh();
        return;
      }
    }
    await refresh();
    onDone();
  };

  const saving = progress !== null;
  return (
    <>
      <label
        className={cx('drop-zone', dragging && 'dragging')}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <Upload size={22} aria-hidden />
        <strong>Choose scanned files</strong>
        <span className="muted small">or drag them here — photos or PDF, several pages at once</span>
        <input
          type="file"
          accept={SCAN_ACCEPT}
          multiple
          hidden
          onChange={(e) => {
            add(e.target.files ?? []);
            e.target.value = '';
          }}
        />
      </label>

      {files.length > 0 && (
        <ul className="scan-files">
          {files.map(({ key, file, preview }) => (
            <li key={key}>
              {preview ? <img src={preview} alt="" /> : <FileText size={20} className="muted" />}
              <span className="ellipsis">{file.name}</span>
              <span className="muted small nowrap">{formatSize(file.size)}</span>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove ${file.name}`}
                disabled={saving}
                onClick={() => setFiles((current) => current.filter((f) => f.key !== key))}
              >
                <X size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="form-grid">
        <Field label="Date on the prescription">
          <input type="date" className="input" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Notes (optional)">
          <TextInput value={notes} onValue={setNotes} placeholder="e.g. Dr. Ahmed, Mayo Hospital" maxLength={500} />
        </Field>
      </div>

      {error && <p className="form-error">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="btn" onClick={onDone} disabled={saving}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={save} disabled={saving || files.length === 0}>
          {progress ?? (files.length ? `Save ${files.length} page${files.length === 1 ? '' : 's'}` : 'Save')}
        </button>
      </div>
    </>
  );
}
