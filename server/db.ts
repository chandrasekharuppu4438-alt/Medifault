import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { MongoClient, type Db } from 'mongodb';
import type {
  AIAnalysisRecord,
  DocumentCategory,
  MedicalDocument,
  PatientUser,
} from '../src/types/index.ts';

export interface StoredDocument extends MedicalDocument {
  storedFileName: string;
}

export interface StoredSession {
  id: string;
  tokenHash: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  userAgent: string;
}

export interface OtpChallenge {
  id: string;
  email: string;
  purpose: 'signin' | 'signup';
  otpHash: string;
  salt: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
  verified: boolean;
  verifiedTokenHash?: string;
  verifiedExpiresAt?: number;
}

interface LocalDbSchema {
  users: PatientUser[];
  sessions: StoredSession[];
  otpChallenges: OtpChallenge[];
  documents: StoredDocument[];
  analyses: AIAnalysisRecord[];
}

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const LOCAL_DB_PATH = path.resolve(DATA_DIR, 'medivault-db.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

let mongoDb: Db | null = null;
let storageMode: 'mongodb' | 'local-file' = 'local-file';

const emptyStore = (): LocalDbSchema => ({
  users: [],
  sessions: [],
  otpChallenges: [],
  documents: [],
  analyses: [],
});

function readLocalDb(): LocalDbSchema {
  try {
    if (!fs.existsSync(LOCAL_DB_PATH)) {
      const initial = emptyStore();
      writeLocalDb(initial);
      return initial;
    }
    const raw = fs.readFileSync(LOCAL_DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalDbSchema>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      otpChallenges: Array.isArray(parsed.otpChallenges) ? parsed.otpChallenges : [],
      documents: Array.isArray(parsed.documents) ? parsed.documents : [],
      analyses: Array.isArray(parsed.analyses) ? parsed.analyses : [],
    };
  } catch {
    return emptyStore();
  }
}

function writeLocalDb(data: LocalDbSchema): void {
  const tmpPath = `${LOCAL_DB_PATH}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, LOCAL_DB_PATH);
}

export async function initDatabase(): Promise<'mongodb' | 'local-file'> {
  const uri = process.env.MONGODB_URI?.trim();
  if (uri) {
    try {
      const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
      await client.connect();
      const dbName = process.env.MONGODB_DB_NAME?.trim() || 'medivault_ai';
      mongoDb = client.db(dbName);
      await mongoDb.collection('users').createIndex({ email: 1 }, { unique: true });
      await mongoDb.collection('sessions').createIndex({ tokenHash: 1 }, { unique: true });
      await mongoDb.collection('documents').createIndex({ userId: 1, uploadedAt: -1 });
      await mongoDb.collection('analyses').createIndex({ userId: 1, createdAt: -1 });
      storageMode = 'mongodb';
      console.log(`[MediVault DB] Connected to MongoDB Atlas (${dbName})`);
      return storageMode;
    } catch (err) {
      console.warn('[MediVault DB] MongoDB connection unavailable, using persistent local store:', (err as Error).message);
      mongoDb = null;
    }
  }
  readLocalDb();
  storageMode = 'local-file';
  console.log('[MediVault DB] Persistent local vault initialized at ./data/medivault-db.json');
  return storageMode;
}

export function getStorageMode(): 'mongodb' | 'local-file' {
  return storageMode;
}

export function sanitizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function hashOtp(otp: string, salt: string): string {
  return crypto.scryptSync(otp, salt, 32).toString('hex');
}

export function verifyHashedOtp(otp: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(otp, salt, 32);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export const db = {
  async findUserByEmail(email: string): Promise<PatientUser | null> {
    const clean = sanitizeEmail(email);
    if (mongoDb) {
      const doc = await mongoDb.collection<PatientUser>('users').findOne({ email: clean });
      if (!doc) return null;
      const { _id: _, ...rest } = doc as PatientUser & { _id?: unknown };
      return rest;
    }
    const store = readLocalDb();
    return store.users.find((u) => u.email === clean) ?? null;
  },

  async findUserById(id: string): Promise<PatientUser | null> {
    if (mongoDb) {
      const doc = await mongoDb.collection<PatientUser>('users').findOne({ id });
      if (!doc) return null;
      const { _id: _, ...rest } = doc as PatientUser & { _id?: unknown };
      return rest;
    }
    const store = readLocalDb();
    return store.users.find((u) => u.id === id) ?? null;
  },

  async createUser(user: PatientUser): Promise<PatientUser> {
    if (mongoDb) {
      await mongoDb.collection<PatientUser>('users').insertOne({ ...user });
      return user;
    }
    const store = readLocalDb();
    store.users.push(user);
    writeLocalDb(store);
    return user;
  },

  async updateUser(id: string, patch: Partial<PatientUser>): Promise<PatientUser | null> {
    if (mongoDb) {
      await mongoDb.collection<PatientUser>('users').updateOne({ id }, { $set: patch });
      return this.findUserById(id);
    }
    const store = readLocalDb();
    const idx = store.users.findIndex((u) => u.id === id);
    if (idx === -1) return null;
    store.users[idx] = { ...store.users[idx], ...patch };
    writeLocalDb(store);
    return store.users[idx];
  },

  async upsertOtpChallenge(challenge: OtpChallenge): Promise<void> {
    if (mongoDb) {
      await mongoDb
        .collection<OtpChallenge>('otpChallenges')
        .replaceOne({ email: challenge.email, purpose: challenge.purpose }, challenge, { upsert: true });
      return;
    }
    const store = readLocalDb();
    const idx = store.otpChallenges.findIndex(
      (c) => c.email === challenge.email && c.purpose === challenge.purpose,
    );
    if (idx === -1) {
      store.otpChallenges.push(challenge);
    } else {
      store.otpChallenges[idx] = challenge;
    }
    writeLocalDb(store);
  },

  async getOtpChallenge(email: string, purpose: 'signin' | 'signup'): Promise<OtpChallenge | null> {
    const clean = sanitizeEmail(email);
    if (mongoDb) {
      const doc = await mongoDb
        .collection<OtpChallenge>('otpChallenges')
        .findOne({ email: clean, purpose });
      if (!doc) return null;
      const { _id: _, ...rest } = doc as OtpChallenge & { _id?: unknown };
      return rest;
    }
    const store = readLocalDb();
    return store.otpChallenges.find((c) => c.email === clean && c.purpose === purpose) ?? null;
  },

  async deleteOtpChallenge(email: string, purpose: 'signin' | 'signup'): Promise<void> {
    const clean = sanitizeEmail(email);
    if (mongoDb) {
      await mongoDb.collection('otpChallenges').deleteMany({ email: clean, purpose });
      return;
    }
    const store = readLocalDb();
    store.otpChallenges = store.otpChallenges.filter(
      (c) => !(c.email === clean && c.purpose === purpose),
    );
    writeLocalDb(store);
  },

  async createSession(userId: string, userAgent: string): Promise<{ token: string; session: StoredSession }> {
    const token = crypto.randomBytes(32).toString('hex');
    const now = new Date();
    const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const session: StoredSession = {
      id: crypto.randomUUID(),
      tokenHash: hashToken(token),
      userId,
      createdAt: now.toISOString(),
      expiresAt: expires.toISOString(),
      userAgent: userAgent.slice(0, 180),
    };
    if (mongoDb) {
      await mongoDb.collection<StoredSession>('sessions').insertOne({ ...session });
      return { token, session };
    }
    const store = readLocalDb();
    store.sessions.push(session);
    writeLocalDb(store);
    return { token, session };
  },

  async findSessionByToken(token: string): Promise<StoredSession | null> {
    const tokenHash = hashToken(token);
    const now = Date.now();
    if (mongoDb) {
      const doc = await mongoDb.collection<StoredSession>('sessions').findOne({ tokenHash });
      if (!doc) return null;
      if (new Date(doc.expiresAt).getTime() < now) {
        await mongoDb.collection('sessions').deleteOne({ tokenHash });
        return null;
      }
      const { _id: _, ...rest } = doc as StoredSession & { _id?: unknown };
      return rest;
    }
    const store = readLocalDb();
    const session = store.sessions.find((s) => s.tokenHash === tokenHash);
    if (!session) return null;
    if (new Date(session.expiresAt).getTime() < now) {
      store.sessions = store.sessions.filter((s) => s.tokenHash !== tokenHash);
      writeLocalDb(store);
      return null;
    }
    return session;
  },

  async listUserSessions(userId: string): Promise<StoredSession[]> {
    const now = Date.now();
    if (mongoDb) {
      const docs = await mongoDb.collection<StoredSession>('sessions').find({ userId }).toArray();
      return docs
        .filter((s) => new Date(s.expiresAt).getTime() >= now)
        .map(({ _id: _, ...rest }) => rest as StoredSession);
    }
    const store = readLocalDb();
    return store.sessions.filter((s) => s.userId === userId && new Date(s.expiresAt).getTime() >= now);
  },

  async deleteSessionByToken(token: string): Promise<void> {
    const tokenHash = hashToken(token);
    if (mongoDb) {
      await mongoDb.collection('sessions').deleteOne({ tokenHash });
      return;
    }
    const store = readLocalDb();
    store.sessions = store.sessions.filter((s) => s.tokenHash !== tokenHash);
    writeLocalDb(store);
  },

  async deleteAllUserSessions(userId: string): Promise<void> {
    if (mongoDb) {
      await mongoDb.collection('sessions').deleteMany({ userId });
      return;
    }
    const store = readLocalDb();
    store.sessions = store.sessions.filter((s) => s.userId !== userId);
    writeLocalDb(store);
  },

  async createDocument(doc: StoredDocument): Promise<StoredDocument> {
    if (mongoDb) {
      await mongoDb.collection<StoredDocument>('documents').insertOne({ ...doc });
      return doc;
    }
    const store = readLocalDb();
    store.documents.unshift(doc);
    writeLocalDb(store);
    return doc;
  },

  async listDocuments(userId: string): Promise<StoredDocument[]> {
    if (mongoDb) {
      const docs = await mongoDb
        .collection<StoredDocument>('documents')
        .find({ userId })
        .sort({ uploadedAt: -1 })
        .toArray();
      return docs.map(({ _id: _, ...rest }) => rest as StoredDocument);
    }
    const store = readLocalDb();
    return store.documents
      .filter((d) => d.userId === userId)
      .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
  },

  async findDocument(userId: string, docId: string): Promise<StoredDocument | null> {
    if (mongoDb) {
      const doc = await mongoDb.collection<StoredDocument>('documents').findOne({ id: docId, userId });
      if (!doc) return null;
      const { _id: _, ...rest } = doc as StoredDocument & { _id?: unknown };
      return rest;
    }
    const store = readLocalDb();
    return store.documents.find((d) => d.id === docId && d.userId === userId) ?? null;
  },

  async updateDocument(
    userId: string,
    docId: string,
    patch: { title?: string; category?: DocumentCategory; reportDate?: string; notes?: string },
  ): Promise<StoredDocument | null> {
    if (mongoDb) {
      await mongoDb.collection<StoredDocument>('documents').updateOne({ id: docId, userId }, { $set: patch });
      return this.findDocument(userId, docId);
    }
    const store = readLocalDb();
    const idx = store.documents.findIndex((d) => d.id === docId && d.userId === userId);
    if (idx === -1) return null;
    store.documents[idx] = { ...store.documents[idx], ...patch };
    writeLocalDb(store);
    return store.documents[idx];
  },

  async deleteDocument(userId: string, docId: string): Promise<StoredDocument | null> {
    const existing = await this.findDocument(userId, docId);
    if (!existing) return null;
    if (mongoDb) {
      await mongoDb.collection('documents').deleteOne({ id: docId, userId });
    } else {
      const store = readLocalDb();
      store.documents = store.documents.filter((d) => !(d.id === docId && d.userId === userId));
      writeLocalDb(store);
    }
    return existing;
  },

  async createAnalysis(record: AIAnalysisRecord): Promise<AIAnalysisRecord> {
    if (mongoDb) {
      await mongoDb.collection<AIAnalysisRecord>('analyses').insertOne({ ...record });
      return record;
    }
    const store = readLocalDb();
    store.analyses.unshift(record);
    writeLocalDb(store);
    return record;
  },

  async listAnalyses(userId: string): Promise<AIAnalysisRecord[]> {
    if (mongoDb) {
      const docs = await mongoDb
        .collection<AIAnalysisRecord>('analyses')
        .find({ userId })
        .sort({ createdAt: -1 })
        .toArray();
      return docs.map(({ _id: _, ...rest }) => rest as AIAnalysisRecord);
    }
    const store = readLocalDb();
    return store.analyses
      .filter((a) => a.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  async updateAnalysis(
    userId: string,
    analysisId: string,
    patch: Partial<Pick<AIAnalysisRecord, 'title' | 'summary' | 'payload' | 'updatedAt'>>,
  ): Promise<AIAnalysisRecord | null> {
    if (mongoDb) {
      await mongoDb
        .collection<AIAnalysisRecord>('analyses')
        .updateOne({ id: analysisId, userId }, { $set: patch });
      const doc = await mongoDb
        .collection<AIAnalysisRecord>('analyses')
        .findOne({ id: analysisId, userId });
      if (!doc) return null;
      const { _id: _, ...rest } = doc as AIAnalysisRecord & { _id?: unknown };
      return rest;
    }
    const store = readLocalDb();
    const idx = store.analyses.findIndex((a) => a.id === analysisId && a.userId === userId);
    if (idx === -1) return null;
    store.analyses[idx] = { ...store.analyses[idx], ...patch };
    writeLocalDb(store);
    return store.analyses[idx];
  },

  async deleteAnalysis(userId: string, analysisId: string): Promise<boolean> {
    if (mongoDb) {
      const res = await mongoDb.collection('analyses').deleteOne({ id: analysisId, userId });
      return res.deletedCount > 0;
    }
    const store = readLocalDb();
    const prev = store.analyses.length;
    store.analyses = store.analyses.filter((a) => !(a.id === analysisId && a.userId === userId));
    if (store.analyses.length !== prev) {
      writeLocalDb(store);
      return true;
    }
    return false;
  },

  async deleteEntireAccount(userId: string): Promise<StoredDocument[]> {
    const docs = await this.listDocuments(userId);
    if (mongoDb) {
      await mongoDb.collection('documents').deleteMany({ userId });
      await mongoDb.collection('analyses').deleteMany({ userId });
      await mongoDb.collection('sessions').deleteMany({ userId });
      const user = await this.findUserById(userId);
      if (user) {
        await mongoDb.collection('otpChallenges').deleteMany({ email: user.email });
      }
      await mongoDb.collection('users').deleteOne({ id: userId });
      return docs;
    }
    const store = readLocalDb();
    const user = store.users.find((u) => u.id === userId);
    store.documents = store.documents.filter((d) => d.userId !== userId);
    store.analyses = store.analyses.filter((a) => a.userId !== userId);
    store.sessions = store.sessions.filter((s) => s.userId !== userId);
    if (user) {
      store.otpChallenges = store.otpChallenges.filter((c) => c.email !== user.email);
    }
    store.users = store.users.filter((u) => u.id !== userId);
    writeLocalDb(store);
    return docs;
  },
};
