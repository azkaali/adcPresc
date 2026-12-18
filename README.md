# adcPresc — Patient Diagnosis & Prescription System

A prescription system for a rheumatology clinic. Prescriptions print with instructions in both English and Urdu. It runs on the clinic computer and keeps all data on that machine.

## What it does

| Need | How the app handles it |
|---|---|
| Dashboard | Today's and this month's prescription counts, frequently used diagnoses (one click to prescribe), recent prescriptions. |
| Diagnosis options, frequently used on top | Diagnoses are always sorted by how often you use them. The most used appear as one-click chips on the prescription form and carry a ★ Frequent badge on the Diagnoses page. |
| Maintain and edit diagnoses | Each diagnosis stores disease name, condition, conclusion after lab, its usual medicines, and advice. Edit it on the Diagnoses page, or tick *"Also update the diagnosis"* while saving a prescription. |
| Medication in English and Urdu (dosage, potency) | Every medicine line has potency, dosage (English + Urdu) and duration (English + Urdu). The **Quick dose** pickers (amount, how often, when) write both languages at once, and you can still type freely. |
| Fast medicine search by brand or generic name | One search bar with a **Brand / Generic** switch (or `Alt+B` / `Alt+G`). The whole list is in memory, so results appear as you type. It ignores punctuation, tolerates missing letters (`plaqunil` finds Plaquenil), and ranks the medicines you prescribe most at the top. Use ↑ ↓ and Enter to add. |
| Add a medicine if it doesn't exist | The last option in the dropdown is always **Add "…" as a new medicine**, prefilled with what you typed. It is added and placed on the prescription in one step. |
| Patient records and MR numbers | Each patient is registered once, with a 6-digit **MR #** (`000001`, `000002`, …) that the app generates and never reuses. The **Patients** tab lists everyone (search by name, phone or MR #). From there you can register a patient before the visit, edit their name and phone, see all their prescriptions, and start a new one. As you type a name on the prescription form, matching registered patients appear. Pick one to keep their MR #, or keep typing and a new patient is registered when you save. *Repeat for follow-up* stays with the same patient. |
| All of a patient's prescriptions in one place | Every prescription belongs to one patient record, and the patient's page lists all of them under their MR #. Before registering a new patient whose name is already registered, the app asks if it is the same person. If someone was registered twice anyway, **Merge a duplicate** on their page moves the other record's prescriptions under this MR # and retires the other number. |
| Scanned prescriptions | **Scan prescription** on a patient's page saves photos or PDFs of paper prescriptions (from other doctors, or older visits) to their record, with the date and optional notes. Scan with a **phone camera** by pointing it at the QR code on the screen, or upload files from the computer (drag and drop works). See [Scanning with a phone](#scanning-with-a-phone). |
| Save the detailed prescription | Patient details, diagnosis, findings, lab conclusion, medicines, advice and follow-up are saved. You can print (A4, with your letterhead), edit, delete, or **Repeat for follow-up**. History is searchable by name, phone, MR no., diagnosis or Rx number. |
| Voice (advanced) | A 🎤 button on text fields and on every search. English fields listen in English; Urdu fields listen in Urdu. |
| AI medicine dictation | **Dictate medicines** on the prescription form: say *"Arcoxia 90, ایک گولی رات کو کھانے کے بعد"* and the line is added with the medicine in English and the dosage in Urdu and English. Several medicines can be said in one go. See [AI medicine dictation](#ai-medicine-dictation). |

Time-savers:
- When you add a medicine, the dosage you used **last time** is filled in automatically.
- `Ctrl+S` saves.
- The app warns you before you leave a page with unsaved changes.

## Starting the app (Windows)

1. Install **Node.js** (the LTS version from https://nodejs.org). This is needed once.
2. Double-click **`start.bat`**. The first run installs everything, which takes a minute. The app then opens in your browser at http://localhost:3000.
3. Keep the black window open while you use the app. Close it to stop the app.

Next, open **Settings** and enter the doctor's name, qualifications, PMDC number and clinic details. These print at the top of every prescription.

From a terminal, the same steps are `npm install` once, then `npm start`.

## Voice input

- Works in **Google Chrome** and **Microsoft Edge**. It does not work in Firefox.
- The browser asks for microphone permission the first time.
- Speech recognition is done by the browser's online service, so voice input needs an internet connection. Everything else works offline.

## AI medicine dictation

The browser can listen in only one language at a time, so on its own it cannot split *"Arcoxia 90, ایک گولی رات کو"* into an English name and an Urdu dose. **Dictate medicines** listens in Urdu, then sends the text to Google's Gemini AI, which:

- matches each medicine to your medicine list and writes its name in English;
- writes the dosage in Urdu as you said it, plus an English version;
- adds duration only if you said it, and never invents a dose.

Each dictated line is marked **dictated · please check**. A name that is not in your medicine list is also marked **not in medicine list**. Check every dictated line before printing.

**Setup (once):**

1. Get a Gemini API key at https://aistudio.google.com/apikey.
2. In the app folder (next to `start.bat`), copy `.env.example` to a new file named `.env`.
3. Put your key after `GEMINI_API_KEY=`, save, and restart the app.

**Cost and privacy:** The default model, `gemini-3.5-flash-lite`, is on Gemini's free tier, which limits requests per minute and per day. On the free tier, Google may use what is sent to improve its products. Only the dictated words and your medicine list are sent, never patient details, but before using it with real patients, switch the key to a paid Google AI Studio plan (well under a cent per dictation). To try a different Gemini model, set `GEMINI_MODEL` in `.env`.

## Scanning with a phone

1. Put the phone and the computer on the **same network**: either both on the clinic Wi-Fi, or the computer connected to the **phone's hotspot**.
2. On the computer, open the patient and click **Scan prescription**, then **With phone camera**. A QR code appears.
3. On the phone, point the camera at the code and open the link.
4. Take a photo of each page. Every page is saved to that patient straight away and appears on the computer.

The link works for 30 minutes and can only add scans to that one patient. The phone cannot see anything else in the app.

**Using the phone's hotspot** works without clinic Wi-Fi. The photos go straight from the phone to the computer and do not use mobile data. While connected, though, the computer's own internet use (for example Windows updates, or AI medicine dictation) goes over the phone's mobile data. Connect the computer to the hotspot *before* opening **Scan prescription**, because the QR code contains the computer's address on the current network.

**The first time**, Windows may ask whether to allow Node.js on the network. Choose **Allow**. If the phone still cannot open the page:
- check that the phone is not on mobile data or a guest Wi-Fi while the computer is on the clinic Wi-Fi: they must be on the same network;
- if you changed networks after opening the QR code, close it and open it again;
- search Windows for *Allow an app through Windows Firewall* and tick Node.js for the network type in use. A phone hotspot usually counts as **Public**.

The phone page uses port 3001. If another program uses that port, set `PHONE_PORT` (in `.env`) to a different one. If the QR code shows the wrong address for this computer, set `PHONE_HOST` to its address on the clinic network, e.g. `PHONE_HOST=192.168.1.20`.

## Your data and backups

- Everything is stored in one file: `data/clinic.db`, including scanned prescriptions. Photos are reduced to a readable size (usually a few hundred KB per page) before they are saved.
- **Settings → Download backup** saves a complete copy. Do this regularly and keep copies off the computer, for example on a USB drive or in cloud storage.
- **To restore:** close the app, replace `data/clinic.db` with the backup file (renamed to `clinic.db`), and start the app again.

## Upgrading from a version without patient records

On first start, prescriptions saved before patient records existed are filed under patients by the MR number typed on them. For example, `0001` and `1` become patient **MR # 000001**. Prescriptions with no MR number each get a new patient record. Check the Patients tab afterwards and use **Merge a duplicate** for anyone who ended up with two records.

## Starter data — please review

On first start, the app adds:
- about 45 common rheumatology medicines;
- six **sample** diagnoses: RA, gout, knee OA, ankylosing spondylitis, SLE and fibromyalgia.

These are examples to save setup time, not clinical recommendations. Review, edit or delete them, and add your own local brands. They are added only once and never come back after you delete them.

## Using it from other computers in the clinic

By default, only the computer running the app can open it. To let another computer on the same network (for example, reception) use it, start the app with `HOST` set. In PowerShell:

```powershell
$env:HOST = "0.0.0.0"; npm start
```

Then open `http://<this-computer's-IP>:3000` on the other computer. The app has **no login**, so only do this on a private clinic network you trust.

## For developers

```
npm run dev        # API on :3000 + Vite dev server on :5173 with hot reload
npm test           # API and search tests (node:test)
npm run typecheck  # client + server
npm run build      # production build into dist/
```

- **Stack:** React 19 + TypeScript + Vite front end; Express 5 API on Node's built-in SQLite (`node:sqlite`), so there are no native modules to compile; TypeScript is run directly by Node 22.18+.
- **Urdu font:** Noto Nastaliq Urdu is bundled, so printing works offline.
- `server/`: `db.ts` (schema), `api.ts` (all endpoints), `dictation.ts` (Gemini call for medicine dictation), `seed.ts` (starter data), `scans.ts` (scanned prescriptions), `phone.ts` (the phone camera page and its separate network server), `app.ts` / `index.ts`. `npm start` / `npm run dev` load `.env` if it exists.
- `src/`: `pages/` (screens), `components/` (`MedicineSearch`, `MedicationEditor`, `DiagnosisPicker`, `VoiceButton`, …), `lib/search.ts` (medicine ranking), `lib/dosage.ts` (English/Urdu phrase lists — add your own phrases here).
- `shared/types.ts`: types used by both sides.
