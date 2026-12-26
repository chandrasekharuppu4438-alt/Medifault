# MediVault AI

**Your Health Records. One Secure Digital Home.**

MediVault AI is a full-stack, AI-powered digital medical records management platform built with React, TypeScript, Tailwind CSS, Node.js, Express, MongoDB Atlas (with automatic local persistent vault fallback), and the Google Gemini API.

---

## Core Capabilities

1. **Welcome & Secure Email OTP Authentication**
   - Sign In & Sign Up workflows with 6-digit OTP verification.
   - Salted `scrypt` hashed OTP storage, 20-second resend cooldown, 5-minute OTP expiration, attempt limits, and network/email rate limiting.
   - Supports real SMTP delivery via `nodemailer` when `SMTP_*` variables are configured, with an automatic preview delivery mode when SMTP credentials are not set.
2. **Patient Dashboard**
   - Live statistics for Total Medical Records, Prescriptions, Laboratory Reports, MRI & X-Ray Scans, and AI Analyses.
   - Six quick clinical actions including direct document upload and camera capture.
3. **Document Upload & Camera Capture**
   - Supports PDF, JPG, JPEG, and PNG files (up to 15 MB) with server-side magic-byte validation.
   - Includes Browse Files, Device Gallery picker, and live browser Camera capture with preview and retake.
4. **AI Prescription Reader**
   - Server-side Gemini multimodal OCR for handwritten and printed prescriptions.
   - Extracts medicine names, dosages, frequency, duration, instructions, and per-item confidence scores.
   - Flags uncertain or illegible regions explicitly rather than guessing, with inline Edit, Save, Translate, and Download controls.
5. **Blood Test & Lab Report Analyzer**
   - Extracts test names, measured values, units, report dates, and printed reference ranges into a structured table.
   - Flags out-of-range measurements and provides plain-language explanations without issuing medical diagnoses.
6. **MRI & X-Ray Image Enhancement**
   - Deterministic, non-destructive pixel processing: Laplacian variance blur detection, edge-preserving bilateral noise reduction, percentile contrast enhancement, unsharp masking, and quantitative before/after quality metrics.
   - Side-by-side and split-curtain comparison preserving the original image untouched, paired with a non-diagnostic safety notice.
7. **Multilingual Translation (54 Languages)**
   - Right-side language selector and full translation workspace covering English, Telugu, Hindi, Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi, Urdu, Odia, Assamese, Nepali, Spanish, French, German, Italian, Portuguese, Arabic, Chinese, Japanese, Korean, and 31 additional languages.
   - Preserves medicine names, numbers, dosages, units, and clinical terminology.
8. **Medical Records Vault, Medical History, AI Analysis History, Patient Profile & Security Controls**
   - Searchable & filterable vault with authenticated previews, chronological medical timeline, expandable AI analysis log, profile management, JSON data export, session revocation, and permanent account + file deletion.

---

## Architecture & Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Backend:** Node.js + Express (`server.ts`)
- **Database:** MongoDB Atlas (`MONGODB_URI`) with automatic atomic local file fallback (`./data/medivault-db.json`)
- **AI Processing:** Server-side `@google/genai` Interactions API (`gemini-helium`) for multimodal OCR, lab extraction, and multilingual medical translation
- **Imaging DSP:** Deterministic Canvas ImageData filters (Laplacian blur detection, bilateral denoising, adaptive contrast stretching, unsharp masking)

---

## Setup & Local Development

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and populate values as needed:
```bash
cp .env.example .env
```

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes (for AI OCR, Lab Analysis, Translation) | Google Gemini API key kept strictly server-side |
| `MONGODB_URI` | Optional | MongoDB Atlas connection string (uses local persistent store in `./data/` when omitted) |
| `MONGODB_DB_NAME` | Optional | MongoDB database name (defaults to `medivault_ai`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional | SMTP mail server credentials for emailing OTP codes |

### 3. Run in Development
```bash
npm run dev
```
The server starts on `http://localhost:3000`.

### 4. Build & Run for Production
```bash
npm run build
NODE_ENV=production npm start
```

---

## Clinical Safety Notice

MediVault AI is designed to help patients organize and understand their personal healthcare records. It does not provide medical diagnoses, does not invent unreadable prescription text, and does not guarantee diagnostic accuracy on visually enhanced medical images. Always consult a qualified physician or licensed pharmacist regarding medications, laboratory results, and diagnostic imaging.
