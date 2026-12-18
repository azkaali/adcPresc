// Scanning with a phone. The app itself only accepts connections from this computer, so a phone gets a
// separate, minimal server on the clinic network: a camera page that can add scans to one patient, reached
// through a short-lived link shown as a QR code. Nothing else in the app is reachable from the network.
import crypto from 'node:crypto';
import os from 'node:os';
import express, { raw } from 'express';
import qrcode from 'qrcode-generator';
import type { PhoneLink } from '../shared/types.ts';
import { get } from './db.ts';
import { handleErrors, HttpError } from './errors.ts';
import { MAX_SCAN_BYTES, saveScan, scanMeta } from './scans.ts';

const PHONE_PORT = Number(process.env.PHONE_PORT) || 3001;
const LINK_MINUTES = 30;

const links = new Map<string, { patientId: number; expiresAt: number }>();

/** Creates a link that lets a phone add scans to this patient for the next half hour. */
export function issuePhoneToken(patientId: number): { token: string; expiresAt: number } {
  for (const [token, link] of links) if (link.expiresAt < Date.now()) links.delete(token);
  const token = crypto.randomBytes(18).toString('base64url');
  const expiresAt = Date.now() + LINK_MINUTES * 60_000;
  links.set(token, { patientId, expiresAt });
  return { token, expiresAt };
}

function patientFor(token: string) {
  const link = links.get(token);
  if (!link || link.expiresAt < Date.now()) return undefined;
  const patient = get<{ id: number; name: string; mr_no: string }>('SELECT id, name, mr_no FROM patients WHERE id = ?', link.patientId);
  return patient && { ...patient, expiresAt: link.expiresAt };
}

/** This computer's address on the clinic network, skipping virtual adapters (WSL, VPNs, VirtualBox, ...). */
function networkAddress(): string | undefined {
  if (process.env.PHONE_HOST) return process.env.PHONE_HOST;
  const virtual = /virtual|vethernet|vmware|vbox|hyper-v|wsl|docker|loopback|bluetooth|tailscale|zerotier|hamachi/i;
  const rank = ({ name, address }: { name: string; address: string }) =>
    (virtual.test(name) ? 10 : 0) +
    (address.startsWith('192.168.') ? 0 : address.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(address) ? 2 : 3);
  return Object.entries(os.networkInterfaces())
    .flatMap(([name, addresses]) =>
      (addresses ?? [])
        .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
        .map((a) => ({ name, address: a.address })),
    )
    .sort((a, b) => rank(a) - rank(b))[0]?.address;
}

let listening: Promise<void> | undefined;

function startPhoneServer(): Promise<void> {
  listening ??= new Promise<void>((resolve, reject) => {
    phoneApp().listen(PHONE_PORT, '0.0.0.0', (err?: Error) => (err ? reject(err) : resolve()));
  }).catch((err: NodeJS.ErrnoException) => {
    listening = undefined;
    throw err.code === 'EADDRINUSE'
      ? new HttpError(503, `Port ${PHONE_PORT} is used by another program. Set PHONE_PORT to a free port and restart the app.`)
      : err;
  });
  return listening;
}

export async function createPhoneLink(patientId: number): Promise<PhoneLink> {
  const address = networkAddress();
  if (!address) {
    throw new HttpError(503, 'This computer is not connected to a network, so a phone cannot reach it. Upload the file from this computer instead.');
  }
  await startPhoneServer();
  const { token, expiresAt } = issuePhoneToken(patientId);
  const url = `http://${address}:${PHONE_PORT}/s/${token}`;
  return { url, qr_code: qrCodeDataUrl(url), expires_at: new Date(expiresAt).toISOString() };
}

function qrCodeDataUrl(text: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  let path = '';
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) if (qr.isDark(row, col)) path += `M${col + 4} ${row + 4}h1v1h-1z`;
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size + 8} ${size + 8}" shape-rendering="crispEdges">` +
    `<rect width="100%" height="100%" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

/** The server phones connect to: the camera page and its upload, nothing else. */
export function phoneApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob:; connect-src 'self'; base-uri 'none'; form-action 'none'",
    });
    next();
  });

  app.get('/s/:token', (req, res) => {
    const patient = patientFor(req.params.token);
    res.type('html');
    if (!patient) {
      res.status(410).send(expiredPage);
      return;
    }
    res.send(cameraPage(patient));
  });

  app.post('/s/:token/scans', raw({ type: () => true, limit: MAX_SCAN_BYTES }), (req, res) => {
    const patient = patientFor(req.params.token);
    if (!patient) throw new HttpError(410, 'This link has expired. Open “Scan with phone” on the computer again.');
    const scan = saveScan(patient.id, req.body, scanMeta(req.query as Record<string, unknown>));
    res.status(201).json({ id: scan.id });
  });

  app.use((_req, res) => {
    res.status(404).type('text').send('Not found');
  });
  app.use(handleErrors);
  return app;
}

// ---------------------------------------------------------------------------
// Pages (plain HTML: they are served on their own, without the app's code)

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const STYLE = `
  * { box-sizing: border-box; }
  body { margin: 0; padding: 20px 16px 40px; background: #f4f6f8; color: #16212b;
         font: 16px/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
  main { display: flex; flex-direction: column; gap: 14px; max-width: 480px; margin: 0 auto; }
  h1 { margin: 0; font-size: 20px; }
  p { margin: 0; }
  .patient { padding: 12px 14px; border-radius: 10px; background: #e7f5f3; }
  .patient strong { display: block; font-size: 18px; }
  .field { display: flex; flex-direction: column; gap: 4px; color: #3f4d5a; font-size: 14px; }
  .field input { height: 44px; padding: 0 12px; border: 1px solid #cdd6df; border-radius: 8px; background: #fff;
                 color: #16212b; font: inherit; }
  .btn { display: flex; align-items: center; justify-content: center; height: 52px; border: 1px solid #cdd6df;
         border-radius: 10px; background: #fff; font-weight: 600; cursor: pointer; }
  .btn-primary { height: 64px; border-color: #0f766e; background: #0f766e; color: #fff; font-size: 18px; }
  .btn input { display: none; }
  ul { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
  li { display: flex; align-items: center; gap: 12px; padding: 8px; border: 1px solid #e2e8ee; border-radius: 10px;
       background: #fff; }
  .thumb { display: grid; place-items: center; flex: none; width: 48px; height: 64px; border-radius: 6px;
           background: #eef1f4; color: #6a7785; font-size: 12px; object-fit: cover; }
  .ok { color: #0f766e; font-weight: 600; }
  .error { color: #c62828; }
  .hint { color: #6a7785; font-size: 14px; }`;

const expiredPage = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Link expired</title><style>${STYLE}</style></head>
<body><main><h1>This link has expired</h1>
<p class="hint">On the computer, open the patient and choose “Scan prescription” → “With phone” again, then scan the new code.</p>
</main></body></html>`;

function cameraPage(patient: { name: string; mr_no: string; expiresAt: number }) {
  const today = new Date().toLocaleDateString('en-CA');
  const until = new Date(patient.expiresAt).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' });
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Scan prescription</title><style>${STYLE}</style></head>
<body><main>
  <h1>Scan prescription</h1>
  <div class="patient"><strong>${escapeHtml(patient.name)}</strong>MR # ${escapeHtml(patient.mr_no)}</div>
  <label class="field">Date on the prescription<input type="date" id="date" value="${today}" max="${today}"></label>
  <label class="field">Notes (optional)<input type="text" id="notes" maxlength="500" placeholder="e.g. Dr. Ahmed, Mayo Hospital"></label>
  <label class="btn btn-primary">Take a photo<input type="file" id="camera" accept="image/*" capture="environment"></label>
  <label class="btn">Choose photos or PDF<input type="file" id="files" accept="image/*,application/pdf" multiple></label>
  <ul id="pages"></ul>
  <p class="hint">Take one photo per page, flat and in good light. Each page is saved to this patient's record
  straight away. This link works until ${until}.</p>
</main>
<script>
  const token = location.pathname.split('/')[2];
  const pages = document.getElementById('pages');
  let count = 0;

  // Photos are scaled down to a size that is still easy to read (as in the app's own upload).
  async function prepare(file) {
    if (!/^image\\/(jpeg|png|webp)$/.test(file.type)) return { body: file, name: file.name };
    let bitmap;
    try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { return { body: file, name: file.name }; }
    const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.85));
    if (!blob || blob.size >= file.size) return { body: file, name: file.name };
    return { body: blob, name: (file.name || 'photo').replace(/\\.[^.]*$/, '') + '.jpg' };
  }

  async function upload(file) {
    count += 1;
    const row = document.createElement('li');
    const thumb = document.createElement(file.type.startsWith('image/') ? 'img' : 'div');
    thumb.className = 'thumb';
    if (thumb.tagName === 'IMG') thumb.src = URL.createObjectURL(file);
    else thumb.textContent = 'PDF';
    const label = document.createElement('div');
    const title = document.createElement('div');
    title.textContent = 'Page ' + count;
    const status = document.createElement('div');
    status.textContent = 'Saving…';
    label.append(title, status);
    row.append(thumb, label);
    pages.append(row);
    try {
      const { body, name } = await prepare(file);
      const params = new URLSearchParams({
        document_date: document.getElementById('date').value,
        notes: document.getElementById('notes').value,
        file_name: name || 'photo.jpg',
      });
      const res = await fetch('/s/' + token + '/scans?' + params, {
        method: 'POST',
        headers: { 'Content-Type': body.type || 'application/octet-stream' },
        body,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error((data && data.error) || 'Could not save (error ' + res.status + ')');
      }
      status.textContent = 'Saved ✓';
      status.className = 'ok';
    } catch (err) {
      status.textContent = err instanceof TypeError ? 'Could not reach the computer. Check the Wi-Fi and try again.' : err.message;
      status.className = 'error';
    }
  }

  for (const input of [document.getElementById('camera'), document.getElementById('files')]) {
    input.addEventListener('change', async () => {
      const chosen = [...input.files];
      input.value = '';
      for (const file of chosen) await upload(file);
    });
  }
</script>
</body></html>`;
}
