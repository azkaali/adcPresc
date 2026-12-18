import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, ExternalLink, Trash2 } from 'lucide-react';
import type { ScannedPrescription } from '../../shared/types.ts';
import { api } from '../api';
import { formatDate } from '../lib/format';
import { Modal } from './Modal';

interface Props {
  scans: ScannedPrescription[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
  onDeleted: (scan: ScannedPrescription) => void;
}

/** Shows one scanned page large, with previous / next (also ← →), open, download and delete. */
export function ScanViewer({ scans, index, onIndex, onClose, onDeleted }: Props) {
  const scan = scans[index];
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1);
      if (e.key === 'ArrowRight' && index < scans.length - 1) onIndex(index + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, scans.length, onIndex]);

  if (!scan) return null;
  const url = api.scans.fileUrl(scan.id);
  const date = formatDate(scan.document_date);

  const remove = async () => {
    if (!window.confirm(`Delete this scanned page (${date})? This cannot be undone.`)) return;
    try {
      await api.scans.remove(scan.id);
      onDeleted(scan);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <Modal wide title={`Scanned prescription · ${date}`} onClose={onClose}>
      <div className="modal-body stack">
        {scan.notes && <p>{scan.notes}</p>}
        <div className="scan-view">
          {scan.mime_type === 'application/pdf' ? (
            <iframe key={scan.id} src={url} title={`Scanned prescription, ${date}`} />
          ) : (
            <img key={scan.id} src={url} alt={`Scanned prescription, ${date}`} />
          )}
        </div>
        {error && <p className="form-error">{error}</p>}
        <div className="scan-view-bar">
          <div className="scan-view-nav">
            <button type="button" className="btn btn-sm" disabled={index === 0} onClick={() => onIndex(index - 1)}>
              <ChevronLeft size={16} /> Previous
            </button>
            <span className="muted small nowrap">
              {index + 1} of {scans.length}
            </span>
            <button type="button" className="btn btn-sm" disabled={index === scans.length - 1} onClick={() => onIndex(index + 1)}>
              Next <ChevronRight size={16} />
            </button>
          </div>
          <div className="scan-view-nav">
            <a className="btn btn-sm" href={url} target="_blank" rel="noreferrer">
              <ExternalLink size={15} /> Open full size
            </a>
            <a className="btn btn-sm" href={url} download={scan.file_name || `scan-${scan.id}`}>
              <Download size={15} /> Download
            </a>
            <button type="button" className="btn btn-sm btn-danger-ghost" onClick={remove}>
              <Trash2 size={15} /> Delete
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
