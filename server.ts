import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  UPLOADS_DIR,
  db,
  getStorageMode,
  hashOtp,
  hashToken,
  initDatabase,
  sanitizeEmail,
  verifyHashedOtp,
  type StoredDocument,
} from './server/db.ts';
import {
  analyzeBloodReportDocument,
  analyzeMedicalScanDocument,
  analyzePrescriptionDocument,
  translateMedicalText,
} from './server/gemini.ts';
import { dispatchOtpEmail } from './server/mailer.ts';
import { isFirebaseAdminConfigured, verifyFirebaseIdToken } from './server/firebase.ts';
import {
  DOCUMENT_CATEGORIES,
  type AIAnalysisRecord,
  type DocumentCategory,
  type ImageEnhancementData,
  type PatientUser,
} from './src/types/index.ts';

const PORT = 3000;
const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
const OTP_RESEND_COOLDOWN_MS = 20 * 1000; // 20 seconds
const OTP_MAX_ATTEMPTS = 5;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

const ALLOWED_MIMES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
};

interface AuthedRequest extends Request {
  user?: PatientUser;
  bearerToken?: string;
}

// In-memory sliding window rate limiter for OTP endpoints
const rateLimitBuckets = new Map<string, number[]>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const timestamps = (rateLimitBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);
  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    rateLimitBuckets.set(key, timestamps);
    return { allowed: false, retryAfterSec };
  }
  timestamps.push(now);
  rateLimitBuckets.set(key, timestamps);
  return { allowed: true, retryAfterSec: 0 };
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 254;
}

function verifyMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === 'application/pdf') {
    return buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46; // %PDF
  }
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  return false;
}

function resolveConfinedUploadPath(storedFileName: string): string {
  const safeBase = path.basename(storedFileName);
  const resolved = path.resolve(UPLOADS_DIR, safeBase);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid file path reference.');
  }
  return resolved;
}

function toPublicDocument(doc: StoredDocument) {
  const { storedFileName: _, ...pub } = doc;
  return pub;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token || token.length < 32) {
    res.status(401).json({ error: 'Invalid session token.' });
    return;
  }
  const session = await db.findSessionByToken(token);
  if (!session) {
    res.status(401).json({ error: 'Session expired or revoked. Please sign in again.' });
    return;
  }
  const user = await db.findUserById(session.userId);
  if (!user) {
    res.status(401).json({ error: 'Patient account not found.' });
    return;
  }
  req.user = user;
  req.bearerToken = token;
  next();
}

async function startServer() {
  await initDatabase();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  // Basic security headers (preserving iframe preview compatibility)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // --- Health / system info (non-sensitive) ---
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      storageMode: getStorageMode(),
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      smtpConfigured: Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim()),
    });
  });

  // --- AUTH: Request OTP (Sign In or Sign Up) ---
  app.post('/api/auth/request-otp', async (req: Request, res: Response) => {
    try {
      const { email, purpose } = req.body ?? {};
      if (typeof email !== 'string' || (purpose !== 'signin' && purpose !== 'signup')) {
        res.status(400).json({ error: 'Valid email and purpose (signin or signup) are required.' });
        return;
      }
      const cleanEmail = sanitizeEmail(email);
      if (!isValidEmail(cleanEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      const ip = req.ip || 'unknown';
      const rlIp = checkRateLimit(`otp-ip:${ip}`, 15, 15 * 60 * 1000);
      if (!rlIp.allowed) {
        res.status(429).json({
          error: `Too many OTP requests from this network. Please wait ${rlIp.retryAfterSec} seconds.`,
        });
        return;
      }
      const rlEmail = checkRateLimit(`otp-email:${cleanEmail}`, 8, 15 * 60 * 1000);
      if (!rlEmail.allowed) {
        res.status(429).json({
          error: `Too many OTP requests for this email. Please wait ${rlEmail.retryAfterSec} seconds.`,
        });
        return;
      }

      const existingUser = await db.findUserByEmail(cleanEmail);
      if (purpose === 'signin' && !existingUser) {
        res.status(404).json({
          error: 'No patient account found for this email. Please switch to Sign Up to create an account.',
        });
        return;
      }
      if (purpose === 'signup' && existingUser) {
        res.status(409).json({
          error: 'An account with this email already exists. Please switch to Sign In.',
        });
        return;
      }

      const existingChallenge = await db.getOtpChallenge(cleanEmail, purpose);
      const now = Date.now();
      if (existingChallenge && now - existingChallenge.lastSentAt < OTP_RESEND_COOLDOWN_MS) {
        const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existingChallenge.lastSentAt)) / 1000);
        res.status(429).json({
          error: `Please wait ${waitSec} second(s) before requesting a new OTP.`,
          resendAfterSeconds: waitSec,
        });
        return;
      }

      const otpCode = String(crypto.randomInt(100000, 1000000));
      const salt = crypto.randomBytes(16).toString('hex');
      const otpHash = hashOtp(otpCode, salt);

      await db.upsertOtpChallenge({
        id: crypto.randomUUID(),
        email: cleanEmail,
        purpose,
        otpHash,
        salt,
        expiresAt: now + OTP_EXPIRY_MS,
        lastSentAt: now,
        attempts: 0,
        verified: false,
      });

      const dispatch = await dispatchOtpEmail(cleanEmail, otpCode, purpose);

      res.json({
        message:
          dispatch.deliveryMode === 'smtp'
            ? `A 6-digit verification code has been sent to ${cleanEmail}.`
            : `Verification code generated for ${cleanEmail}.`,
        expiresInSeconds: OTP_EXPIRY_MS / 1000,
        resendAfterSeconds: OTP_RESEND_COOLDOWN_MS / 1000,
        deliveryMode: dispatch.deliveryMode,
        previewOtp: dispatch.previewCode,
      });
    } catch (err) {
      console.error('OTP request error:', err);
      res.status(500).json({ error: 'Unable to generate verification code right now.' });
    }
  });

  // --- AUTH: Verify OTP ---
  app.post('/api/auth/verify-otp', async (req: Request, res: Response) => {
    try {
      const { email, otp, purpose } = req.body ?? {};
      if (
        typeof email !== 'string' ||
        typeof otp !== 'string' ||
        (purpose !== 'signin' && purpose !== 'signup')
      ) {
        res.status(400).json({ error: 'Email, 6-digit OTP, and purpose are required.' });
        return;
      }
      const cleanEmail = sanitizeEmail(email);
      const cleanOtp = otp.trim();
      if (!/^\d{6}$/.test(cleanOtp)) {
        res.status(400).json({ error: 'Enter a valid 6-digit numeric OTP.' });
        return;
      }

      const challenge = await db.getOtpChallenge(cleanEmail, purpose);
      if (!challenge) {
        res.status(400).json({ error: 'No active OTP found. Please generate a new OTP.' });
        return;
      }
      if (Date.now() > challenge.expiresAt) {
        await db.deleteOtpChallenge(cleanEmail, purpose);
        res.status(400).json({ error: 'This OTP has expired after 5 minutes. Please generate a new one.' });
        return;
      }
      if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
        await db.deleteOtpChallenge(cleanEmail, purpose);
        res.status(429).json({ error: 'Maximum verification attempts exceeded. Please request a fresh OTP.' });
        return;
      }

      const isValid = verifyHashedOtp(cleanOtp, challenge.salt, challenge.otpHash);
      if (!isValid) {
        challenge.attempts += 1;
        await db.upsertOtpChallenge(challenge);
        const remaining = Math.max(0, OTP_MAX_ATTEMPTS - challenge.attempts);
        res.status(401).json({
          error: `Incorrect OTP code. ${remaining} attempt(s) remaining.`,
        });
        return;
      }

      if (purpose === 'signin') {
        const user = await db.findUserByEmail(cleanEmail);
        if (!user) {
          res.status(404).json({ error: 'Account not found.' });
          return;
        }
        await db.deleteOtpChallenge(cleanEmail, 'signin');
        const updatedUser =
          (await db.updateUser(user.id, { lastLoginAt: new Date().toISOString() })) ?? user;
        const { token } = await db.createSession(updatedUser.id, req.headers['user-agent'] || 'Web Browser');
        res.json({ token, user: updatedUser });
        return;
      }

      // Sign-up OTP verified -> return short-lived verification token so user can finish Create Account
      const verificationToken = crypto.randomBytes(24).toString('hex');
      challenge.verified = true;
      challenge.verifiedTokenHash = hashToken(verificationToken);
      challenge.verifiedExpiresAt = Date.now() + 10 * 60 * 1000;
      await db.upsertOtpChallenge(challenge);

      res.json({
        verified: true,
        verificationToken,
        message: 'Email verified successfully. Complete your details to create your account.',
      });
    } catch (err) {
      console.error('OTP verify error:', err);
      res.status(500).json({ error: 'Unable to verify OTP.' });
    }
  });

  // --- AUTH: Complete Sign Up after OTP verification ---
  app.post('/api/auth/signup', async (req: Request, res: Response) => {
    try {
      const { fullName, email, mobileNumber, verificationToken, preferredLanguage } = req.body ?? {};
      if (
        typeof fullName !== 'string' ||
        typeof email !== 'string' ||
        typeof mobileNumber !== 'string' ||
        typeof verificationToken !== 'string'
      ) {
        res.status(400).json({ error: 'Full name, verified email, and mobile number are required.' });
        return;
      }

      const cleanName = fullName.trim();
      const cleanEmail = sanitizeEmail(email);
      const cleanMobile = mobileNumber.trim();

      if (cleanName.length < 2 || cleanName.length > 100) {
        res.status(400).json({ error: 'Please enter your full name (2–100 characters).' });
        return;
      }
      if (!isValidEmail(cleanEmail)) {
        res.status(400).json({ error: 'Invalid email address.' });
        return;
      }
      if (!/^[+\d][\d\s\-()]{6,20}$/.test(cleanMobile)) {
        res.status(400).json({ error: 'Please enter a valid mobile number.' });
        return;
      }

      const existing = await db.findUserByEmail(cleanEmail);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const challenge = await db.getOtpChallenge(cleanEmail, 'signup');
      if (
        !challenge ||
        !challenge.verified ||
        !challenge.verifiedTokenHash ||
        !challenge.verifiedExpiresAt ||
        Date.now() > challenge.verifiedExpiresAt
      ) {
        res.status(401).json({ error: 'Email OTP verification is required before creating an account.' });
        return;
      }

      const suppliedHash = hashToken(verificationToken);
      const match =
        suppliedHash.length === challenge.verifiedTokenHash.length &&
        crypto.timingSafeEqual(Buffer.from(suppliedHash), Buffer.from(challenge.verifiedTokenHash));
      if (!match) {
        res.status(401).json({ error: 'Invalid verification token. Please verify your OTP again.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const newUser: PatientUser = {
        id: crypto.randomUUID(),
        fullName: cleanName,
        email: cleanEmail,
        mobileNumber: cleanMobile,
        preferredLanguage: typeof preferredLanguage === 'string' && preferredLanguage.trim() ? preferredLanguage.trim() : 'en',
        createdAt: nowIso,
        lastLoginAt: nowIso,
      };

      await db.createUser(newUser);
      await db.deleteOtpChallenge(cleanEmail, 'signup');
      const { token } = await db.createSession(newUser.id, req.headers['user-agent'] || 'Web Browser');

      res.status(201).json({ token, user: newUser });
    } catch (err) {
      console.error('Signup error:', err);
      res.status(500).json({ error: 'Unable to create patient account.' });
    }
  });

  // --- AUTH: Firebase Authentication (Google Sign-In & Email/Password) ---
  app.post('/api/auth/firebase', async (req: Request, res: Response) => {
    try {
      if (!isFirebaseAdminConfigured()) {
        res.status(503).json({
          error: 'Firebase authentication is not configured on the server. Set VITE_FIREBASE_PROJECT_ID.',
        });
        return;
      }

      const { idToken, fullName, mobileNumber, preferredLanguage } = req.body ?? {};
      if (typeof idToken !== 'string' || !idToken.trim()) {
        res.status(400).json({ error: 'Firebase ID token is required.' });
        return;
      }

      const decoded = await verifyFirebaseIdToken(idToken.trim());
      const cleanEmail = sanitizeEmail(decoded.email || '');
      if (!cleanEmail || !isValidEmail(cleanEmail)) {
        res.status(400).json({ error: 'Verified email address is required from Firebase.' });
        return;
      }

      const nowIso = new Date().toISOString();
      let user = await db.findUserByEmail(cleanEmail);
      if (!user) {
        const fallbackName = cleanEmail.split('@')[0] || 'Patient';
        const candidateName =
          (typeof fullName === 'string' && fullName.trim()) ||
          (typeof decoded.name === 'string' && decoded.name.trim()) ||
          fallbackName;

        user = {
          id: crypto.randomUUID(),
          fullName: candidateName.slice(0, 120),
          email: cleanEmail,
          mobileNumber: typeof mobileNumber === 'string' ? mobileNumber.trim().slice(0, 30) : '',
          preferredLanguage:
            typeof preferredLanguage === 'string' && preferredLanguage.trim()
              ? preferredLanguage.trim()
              : 'en',
          createdAt: nowIso,
          lastLoginAt: nowIso,
        };
        await db.createUser(user);
      } else {
        user = (await db.updateUser(user.id, { lastLoginAt: nowIso })) ?? user;
      }

      const { token } = await db.createSession(user.id, req.headers['user-agent'] || 'Web Browser');
      res.json({ token, user });
    } catch (err) {
      console.error('Firebase auth error:', err);
      res.status(401).json({ error: 'Unable to verify Firebase authentication token.' });
    }
  });

  // --- AUTH: Current session & logout ---
  app.get('/api/auth/me', requireAuth, async (req: AuthedRequest, res: Response) => {
    const sessions = await db.listUserSessions(req.user!.id);
    res.json({
      user: req.user,
      activeSessionsCount: sessions.length,
      storageMode: getStorageMode(),
    });
  });

  app.post('/api/auth/logout', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (req.bearerToken) {
      await db.deleteSessionByToken(req.bearerToken);
    }
    res.json({ ok: true });
  });

  app.post('/api/auth/logout-all', requireAuth, async (req: AuthedRequest, res: Response) => {
    await db.deleteAllUserSessions(req.user!.id);
    res.json({ ok: true });
  });

  // --- PROFILE ---
  app.patch('/api/profile', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { fullName, mobileNumber, address, preferredLanguage } = req.body ?? {};
      const patch: Partial<PatientUser> = {};
      if (typeof fullName === 'string') {
        const clean = fullName.trim();
        if (clean.length < 2 || clean.length > 100) {
          res.status(400).json({ error: 'Full name must be between 2 and 100 characters.' });
          return;
        }
        patch.fullName = clean;
      }
      if (typeof mobileNumber === 'string') {
        const clean = mobileNumber.trim();
        if (clean && !/^[+\d][\d\s\-()]{6,20}$/.test(clean)) {
          res.status(400).json({ error: 'Enter a valid mobile number.' });
          return;
        }
        patch.mobileNumber = clean;
      }
      if (typeof address === 'string') {
        patch.address = address.trim().slice(0, 300);
      }
      if (typeof preferredLanguage === 'string' && preferredLanguage.trim().length <= 16) {
        patch.preferredLanguage = preferredLanguage.trim();
      }
      const updated = await db.updateUser(req.user!.id, patch);
      res.json({ user: updated });
    } catch (err) {
      console.error('Profile update error:', err);
      res.status(500).json({ error: 'Unable to update patient profile.' });
    }
  });

  // --- DATA EXPORT & ACCOUNT DELETION ---
  app.get('/api/account/export', requireAuth, async (req: AuthedRequest, res: Response) => {
    const documents = (await db.listDocuments(req.user!.id)).map(toPublicDocument);
    const analyses = await db.listAnalyses(req.user!.id);
    res.json({
      exportedAt: new Date().toISOString(),
      patient: req.user,
      documents,
      analyses,
    });
  });

  app.delete('/api/account', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const removedDocs = await db.deleteEntireAccount(req.user!.id);
      for (const doc of removedDocs) {
        try {
          const fullPath = resolveConfinedUploadPath(doc.storedFileName);
          if (fs.existsSync(fullPath)) {
            fs.unlinkSync(fullPath);
          }
        } catch {
          // ignore already-removed files
        }
      }
      res.json({ deleted: true });
    } catch (err) {
      console.error('Account deletion error:', err);
      res.status(500).json({ error: 'Unable to delete account.' });
    }
  });

  // --- DASHBOARD STATS ---
  app.get('/api/dashboard', requireAuth, async (req: AuthedRequest, res: Response) => {
    const docs = await db.listDocuments(req.user!.id);
    const analyses = await db.listAnalyses(req.user!.id);
    res.json({
      stats: {
        totalRecords: docs.length,
        prescriptions: docs.filter((d) => d.category === 'Prescriptions').length,
        labReports: docs.filter((d) => d.category === 'Blood Reports').length,
        imagingScans: docs.filter((d) => d.category === 'MRI' || d.category === 'X-Ray' || d.category === 'CT Scan').length,
        aiAnalyses: analyses.length,
      },
      recentDocuments: docs.slice(0, 6).map(toPublicDocument),
      recentAnalyses: analyses.slice(0, 5),
    });
  });

  // --- DOCUMENTS: List, Upload, Get File, Update, Delete ---
  app.get('/api/documents', requireAuth, async (req: AuthedRequest, res: Response) => {
    const docs = await db.listDocuments(req.user!.id);
    res.json({ documents: docs.map(toPublicDocument) });
  });

  app.post('/api/documents', requireAuth, upload.single('file'), async (req: AuthedRequest, res: Response) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select a PDF, JPG, JPEG, or PNG file to upload.' });
        return;
      }
      const ext = ALLOWED_MIMES[file.mimetype.toLowerCase()];
      if (!ext) {
        res.status(400).json({ error: 'Unsupported file format. Only PDF, JPG, JPEG, and PNG files are accepted.' });
        return;
      }
      if (!verifyMagicBytes(file.buffer, file.mimetype.toLowerCase())) {
        res.status(400).json({ error: 'File contents do not match the declared PDF/JPEG/PNG format.' });
        return;
      }

      const rawCategory = typeof req.body?.category === 'string' ? req.body.category : 'Other Documents';
      const category: DocumentCategory = DOCUMENT_CATEGORIES.includes(rawCategory as DocumentCategory)
        ? (rawCategory as DocumentCategory)
        : 'Other Documents';

      const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const safeOriginalName = path.basename(file.originalname || `document.${ext}`).slice(0, 140);
      const title = rawTitle ? rawTitle.slice(0, 140) : safeOriginalName.replace(/\.[^.]+$/, '');
      const reportDate =
        typeof req.body?.reportDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.reportDate)
          ? req.body.reportDate
          : new Date().toISOString().slice(0, 10);
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) : '';

      const storedFileName = `${crypto.randomUUID()}.${ext}`;
      const destinationPath = resolveConfinedUploadPath(storedFileName);
      fs.writeFileSync(destinationPath, file.buffer);

      const newDoc: StoredDocument = {
        id: crypto.randomUUID(),
        userId: req.user!.id,
        title,
        category,
        originalFileName: safeOriginalName,
        storedFileName,
        mimeType: file.mimetype.toLowerCase() === 'image/jpg' ? 'image/jpeg' : file.mimetype.toLowerCase(),
        sizeBytes: file.size,
        reportDate,
        uploadedAt: new Date().toISOString(),
        notes,
      };

      await db.createDocument(newDoc);
      res.status(201).json({ document: toPublicDocument(newDoc) });
    } catch (err) {
      console.error('Document upload error:', err);
      res.status(500).json({ error: 'Failed to store medical document.' });
    }
  });

  app.get('/api/documents/:id/file', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const docId = String(req.params.id);
      const doc = await db.findDocument(req.user!.id, docId);
      if (!doc) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      const fullPath = resolveConfinedUploadPath(doc.storedFileName);
      if (!fs.existsSync(fullPath)) {
        res.status(404).json({ error: 'Stored file is no longer available.' });
        return;
      }
      res.setHeader('Content-Type', doc.mimeType);
      res.setHeader(
        'Content-Disposition',
        `inline; filename="${doc.originalFileName.replace(/["\\]/g, '_')}"`,
      );
      res.setHeader('Cache-Control', 'private, max-age=300');
      fs.createReadStream(fullPath).pipe(res);
    } catch (err) {
      console.error('Document fetch error:', err);
      res.status(500).json({ error: 'Failed to retrieve document file.' });
    }
  });

  app.delete('/api/documents/:id', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const docId = String(req.params.id);
      const removed = await db.deleteDocument(req.user!.id, docId);
      if (!removed) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      try {
        const fullPath = resolveConfinedUploadPath(removed.storedFileName);
        if (fs.existsSync(fullPath)) {
          fs.unlinkSync(fullPath);
        }
      } catch {
        // file already gone
      }
      res.json({ deleted: true, id: docId });
    } catch (err) {
      console.error('Document delete error:', err);
      res.status(500).json({ error: 'Failed to delete document.' });
    }
  });

  // --- AI: Prescription Reader ---
  app.post(
    '/api/ai/prescription',
    requireAuth,
    upload.single('file'),
    async (req: AuthedRequest, res: Response) => {
      try {
        let buffer: Buffer;
        let mimeType: string;
        let documentTitle = 'Uploaded Prescription';
        let documentId: string | undefined;

        if (req.file) {
          const mime = req.file.mimetype.toLowerCase();
          if (!ALLOWED_MIMES[mime] || !verifyMagicBytes(req.file.buffer, mime)) {
            res.status(400).json({ error: 'Upload a valid PDF, JPG, JPEG, or PNG prescription file.' });
            return;
          }
          buffer = req.file.buffer;
          mimeType = mime === 'image/jpg' ? 'image/jpeg' : mime;
          documentTitle = path.basename(req.file.originalname || 'Prescription').slice(0, 140);
        } else if (typeof req.body?.documentId === 'string') {
          const doc = await db.findDocument(req.user!.id, req.body.documentId);
          if (!doc) {
            res.status(404).json({ error: 'Selected prescription document not found in your vault.' });
            return;
          }
          const fullPath = resolveConfinedUploadPath(doc.storedFileName);
          buffer = fs.readFileSync(fullPath);
          mimeType = doc.mimeType;
          documentTitle = doc.title;
          documentId = doc.id;
        } else {
          res.status(400).json({ error: 'Provide either a vault documentId or upload a prescription file.' });
          return;
        }

        const analysisData = await analyzePrescriptionDocument(buffer, mimeType, documentTitle, documentId);
        const nowIso = new Date().toISOString();
        const record: AIAnalysisRecord = {
          id: crypto.randomUUID(),
          userId: req.user!.id,
          documentId,
          type: 'prescription',
          title: `Prescription OCR — ${documentTitle}`,
          summary: `${analysisData.medicines.length} medicine(s) extracted · ${analysisData.overallConfidence}% avg confidence`,
          createdAt: nowIso,
          updatedAt: nowIso,
          payload: analysisData,
        };
        await db.createAnalysis(record);
        res.json({ analysis: record });
      } catch (err) {
        console.error('Prescription AI error:', err);
        const message = err instanceof Error ? err.message : 'Prescription analysis failed.';
        res.status(502).json({ error: message });
      }
    },
  );

  // --- AI: Blood Test & Lab Report Analyzer ---
  app.post(
    '/api/ai/blood-report',
    requireAuth,
    upload.single('file'),
    async (req: AuthedRequest, res: Response) => {
      try {
        let buffer: Buffer;
        let mimeType: string;
        let documentTitle = 'Uploaded Lab Report';
        let documentId: string | undefined;

        if (req.file) {
          const mime = req.file.mimetype.toLowerCase();
          if (!ALLOWED_MIMES[mime] || !verifyMagicBytes(req.file.buffer, mime)) {
            res.status(400).json({ error: 'Upload a valid PDF, JPG, JPEG, or PNG laboratory report.' });
            return;
          }
          buffer = req.file.buffer;
          mimeType = mime === 'image/jpg' ? 'image/jpeg' : mime;
          documentTitle = path.basename(req.file.originalname || 'Lab Report').slice(0, 140);
        } else if (typeof req.body?.documentId === 'string') {
          const doc = await db.findDocument(req.user!.id, req.body.documentId);
          if (!doc) {
            res.status(404).json({ error: 'Selected lab report not found in your vault.' });
            return;
          }
          const fullPath = resolveConfinedUploadPath(doc.storedFileName);
          buffer = fs.readFileSync(fullPath);
          mimeType = doc.mimeType;
          documentTitle = doc.title;
          documentId = doc.id;
        } else {
          res.status(400).json({ error: 'Provide either a vault documentId or upload a lab report file.' });
          return;
        }

        const analysisData = await analyzeBloodReportDocument(buffer, mimeType, documentTitle, documentId);
        const outOfRangeCount = analysisData.tests.filter(
          (t) => t.status === 'High' || t.status === 'Low' || t.status === 'Borderline',
        ).length;
        const nowIso = new Date().toISOString();
        const record: AIAnalysisRecord = {
          id: crypto.randomUUID(),
          userId: req.user!.id,
          documentId,
          type: 'blood-report',
          title: `Lab Analysis — ${documentTitle}`,
          summary: `${analysisData.tests.length} parameter(s) · ${outOfRangeCount} outside reference range`,
          createdAt: nowIso,
          updatedAt: nowIso,
          payload: analysisData,
        };
        await db.createAnalysis(record);
        res.json({ analysis: record });
      } catch (err) {
        console.error('Blood report AI error:', err);
        const message = err instanceof Error ? err.message : 'Laboratory report analysis failed.';
        res.status(502).json({ error: message });
      }
    },
  );

  // --- AI: Medical Scan (MRI / X-Ray / CT) Issue & Explanation ---
  app.post(
    '/api/ai/scan-analysis',
    requireAuth,
    upload.single('file'),
    async (req: AuthedRequest, res: Response) => {
      try {
        let buffer: Buffer;
        let mimeType: string;
        let documentTitle = 'Medical Scan';
        let documentId: string | undefined;

        if (req.file) {
          const mime = req.file.mimetype.toLowerCase();
          if (!ALLOWED_MIMES[mime] || !verifyMagicBytes(req.file.buffer, mime)) {
            res.status(400).json({ error: 'Upload a valid JPG, JPEG, or PNG medical scan.' });
            return;
          }
          buffer = req.file.buffer;
          mimeType = mime === 'image/jpg' ? 'image/jpeg' : mime;
          documentTitle = path.basename(req.file.originalname || 'Medical Scan').slice(0, 140);
        } else if (typeof req.body?.documentId === 'string') {
          const doc = await db.findDocument(req.user!.id, req.body.documentId);
          if (!doc) {
            res.status(404).json({ error: 'Selected scan not found in your vault.' });
            return;
          }
          const fullPath = resolveConfinedUploadPath(doc.storedFileName);
          buffer = fs.readFileSync(fullPath);
          mimeType = doc.mimeType;
          documentTitle = doc.title;
          documentId = doc.id;
        } else {
          res.status(400).json({ error: 'Provide either a vault documentId or upload a scan file.' });
          return;
        }

        const scanData = await analyzeMedicalScanDocument(buffer, mimeType, documentTitle, documentId);
        res.json({ scanAnalysis: scanData });
      } catch (err) {
        console.error('Scan analysis AI error:', err);
        const message = err instanceof Error ? err.message : 'Medical scan analysis failed.';
        res.status(502).json({ error: message });
      }
    },
  );

  // --- AI: Save Image Enhancement Assessment ---
  app.post('/api/ai/enhancement', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { documentId, documentTitle, metrics } = req.body ?? {};
      if (typeof documentTitle !== 'string' || !metrics || typeof metrics !== 'object') {
        res.status(400).json({ error: 'Document title and enhancement metrics are required.' });
        return;
      }
      const payload: ImageEnhancementData = {
        documentId: typeof documentId === 'string' ? documentId : undefined,
        documentTitle: documentTitle.slice(0, 140),
        metrics,
        disclaimer:
          'Visual enhancement improves display legibility only. It does not guarantee diagnostic accuracy, never creates anatomical detail not present in the original capture, and must not be treated as a confirmed medical diagnosis.',
      };
      const nowIso = new Date().toISOString();
      const record: AIAnalysisRecord = {
        id: crypto.randomUUID(),
        userId: req.user!.id,
        documentId: payload.documentId,
        type: 'image-enhancement',
        title: `Image Enhancement — ${payload.documentTitle}`,
        summary: `${metrics.blurAssessment} · Sharpness ${metrics.originalBlurScore} → ${metrics.enhancedBlurScore}`,
        createdAt: nowIso,
        updatedAt: nowIso,
        payload,
      };
      await db.createAnalysis(record);
      res.status(201).json({ analysis: record });
    } catch (err) {
      console.error('Enhancement save error:', err);
      res.status(500).json({ error: 'Unable to save image enhancement report.' });
    }
  });

  // --- AI: Multilingual Translation (50+ languages) ---
  app.post('/api/ai/translate', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { text, targetLanguageCode, targetLanguageName, documentTitle, saveToHistory } = req.body ?? {};
      if (
        typeof text !== 'string' ||
        text.trim().length === 0 ||
        typeof targetLanguageCode !== 'string' ||
        typeof targetLanguageName !== 'string'
      ) {
        res.status(400).json({ error: 'Medical text and target language are required.' });
        return;
      }
      if (text.length > 20000) {
        res.status(400).json({ error: 'Text exceeds 20,000-character translation limit.' });
        return;
      }

      const translated = await translateMedicalText(
        text.trim(),
        targetLanguageName.trim(),
        targetLanguageCode.trim(),
        typeof documentTitle === 'string' ? documentTitle.slice(0, 140) : undefined,
      );

      let savedRecord: AIAnalysisRecord | undefined;
      if (saveToHistory !== false) {
        const nowIso = new Date().toISOString();
        savedRecord = {
          id: crypto.randomUUID(),
          userId: req.user!.id,
          type: 'translation',
          title: `Translation (${translated.targetLanguageName})${translated.documentTitle ? ` — ${translated.documentTitle}` : ''}`,
          summary: `${translated.sourceLanguage} → ${translated.targetLanguageName} · ${translated.preservedTerms.length} clinical terms preserved`,
          createdAt: nowIso,
          updatedAt: nowIso,
          payload: translated,
        };
        await db.createAnalysis(savedRecord);
      }

      res.json({ translation: translated, analysis: savedRecord });
    } catch (err) {
      console.error('Translation AI error:', err);
      const message = err instanceof Error ? err.message : 'Medical translation failed.';
      res.status(502).json({ error: message });
    }
  });

  // --- AI: Analysis History CRUD ---
  app.get('/api/analyses', requireAuth, async (req: AuthedRequest, res: Response) => {
    const analyses = await db.listAnalyses(req.user!.id);
    res.json({ analyses });
  });

  app.patch('/api/analyses/:id', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const analysisId = String(req.params.id);
      const { payload, summary, title } = req.body ?? {};
      const updated = await db.updateAnalysis(req.user!.id, analysisId, {
        ...(payload ? { payload } : {}),
        ...(typeof summary === 'string' ? { summary: summary.slice(0, 200) } : {}),
        ...(typeof title === 'string' ? { title: title.slice(0, 140) } : {}),
        updatedAt: new Date().toISOString(),
      });
      if (!updated) {
        res.status(404).json({ error: 'Analysis record not found.' });
        return;
      }
      res.json({ analysis: updated });
    } catch (err) {
      console.error('Update analysis error:', err);
      res.status(500).json({ error: 'Unable to update analysis record.' });
    }
  });

  app.delete('/api/analyses/:id', requireAuth, async (req: AuthedRequest, res: Response) => {
    const analysisId = String(req.params.id);
    const deleted = await db.deleteAnalysis(req.user!.id, analysisId);
    if (!deleted) {
      res.status(404).json({ error: 'Analysis record not found.' });
      return;
    }
    res.json({ deleted: true, id: analysisId });
  });

  // Multer file-size error handler
  app.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'File exceeds the 15 MB maximum upload size.' });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    next(err);
  });

  // --- Vite dev middleware or production static assets ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[MediVault AI] Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
