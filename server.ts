import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { requireFirebaseAuth } from './server/authMiddleware.ts';
import type { AuthenticatedRequest } from './server/authMiddleware.ts';
import { parseUploadedDocument } from './server/documentParser.ts';
import {
  analyzeAcademicDocument,
  breakDownAssignment,
  generateDiagnosticAssessment,
  generateWeeklyStudyPlan,
  runLearningAssistant,
  synthesizeSpeech,
  transcribeVoiceAudio,
} from './server/gemini.ts';

const PORT = Number(process.env.PORT) || 3000;
const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_ROOT, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25MB max upload
  },
});

function sanitizeFileName(name: string): string {
  const base = path.basename(name || 'document');
  return base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'document';
}

function resolveUserUploadPath(userId: string, storedFileName: string): string {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(userId)) {
    throw new Error('Invalid user path.');
  }
  const userDir = path.resolve(UPLOADS_ROOT, userId);
  if (!userDir.startsWith(UPLOADS_ROOT + path.sep)) {
    throw new Error('Invalid user directory.');
  }
  const safeName = sanitizeFileName(storedFileName);
  const resolved = path.resolve(userDir, safeName);
  if (!resolved.startsWith(userDir + path.sep)) {
    throw new Error('Invalid file path.');
  }
  return resolved;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'StudentOS' });
  });

  const handleSingleFileUpload = (req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) => {
    upload.single('file')(req, res, (err: unknown) => {
      if (err) {
        const message = err instanceof Error ? err.message : 'File upload failed.';
        res.status(400).json({ error: message });
        return;
      }
      next();
    });
  };

  // Upload and analyze academic document with Gemini Document Intelligence
  app.post(
    '/api/documents/analyze',
    requireFirebaseAuth,
    handleSingleFileUpload,
    async (req: AuthenticatedRequest, res) => {
      try {
        const userId = req.user?.uid;
        if (!userId) {
          res.status(401).json({ error: 'Unauthorized' });
          return;
        }
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: 'No file uploaded.' });
          return;
        }

        const courseName = String(req.body.courseName || 'Course').slice(0, 180);
        const courseCode = String(req.body.courseCode || '').slice(0, 40);
        const docCategory = String(req.body.docCategory || 'other').slice(0, 40);

        const documentId = `doc_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
        const safeOriginal = sanitizeFileName(file.originalname);
        const storedFileName = `${documentId}_${safeOriginal}`;
        const destPath = resolveUserUploadPath(userId, storedFileName);

        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, file.buffer);

        const parsed = await parseUploadedDocument(file.buffer, file.originalname, file.mimetype);
        const analysis = await analyzeAcademicDocument({
          fileName: file.originalname,
          courseName,
          courseCode,
          docCategory,
          parsed,
        });

        res.json({
          documentId,
          storagePath: `${userId}/${storedFileName}`,
          fileName: file.originalname,
          fileType: file.mimetype || path.extname(file.originalname) || 'application/octet-stream',
          fileSize: file.size,
          extractedContent: analysis.extractedTextExcerpt,
          summary: analysis.summary,
          keyConcepts: analysis.keyConcepts,
          extractedDeadlines: analysis.extractedDeadlines,
          gradingBreakdown: analysis.gradingBreakdown,
          requirements: analysis.requirements,
          missingOrUnclear: analysis.missingOrUnclear,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Document analysis failed.';
        res.status(500).json({ error: message });
      }
    }
  );

  // Securely download/view an uploaded document owned by the authenticated student
  app.get('/api/documents/file/:userId/:fileName', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    try {
      const paramUserId = String(req.params.userId || '');
      const paramFileName = String(req.params.fileName || '');
      if (req.user?.uid !== paramUserId) {
        res.status(403).json({ error: 'Access denied to this document.' });
        return;
      }
      const filePath = resolveUserUploadPath(paramUserId, paramFileName);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Document file not found on server.' });
        return;
      }
      res.sendFile(filePath);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to retrieve file.';
      res.status(400).json({ error: message });
    }
  });

  app.delete('/api/documents/file/:userId/:fileName', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    try {
      const paramUserId = String(req.params.userId || '');
      const paramFileName = String(req.params.fileName || '');
      if (req.user?.uid !== paramUserId) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const filePath = resolveUserUploadPath(paramUserId, paramFileName);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      res.json({ deleted: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to delete file.';
      res.status(400).json({ error: message });
    }
  });

  // Break It Down assignment coach
  app.post('/api/ai/break-it-down', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { courseName, courseCode, assignmentTitle, description, instructions, dueDate, attachedDocuments } =
        req.body as {
          courseName?: string;
          courseCode?: string;
          assignmentTitle?: string;
          description?: string;
          instructions?: string;
          dueDate?: string;
          attachedDocuments?: Array<{ fileName: string; summary: string; extractedContent: string }>;
        };

      if (!assignmentTitle || typeof assignmentTitle !== 'string') {
        res.status(400).json({ error: 'assignmentTitle is required.' });
        return;
      }

      const result = await breakDownAssignment({
        courseName: String(courseName || 'Course'),
        courseCode: String(courseCode || ''),
        assignmentTitle,
        description: String(description || ''),
        instructions: String(instructions || ''),
        dueDate: String(dueDate || ''),
        attachedDocuments: Array.isArray(attachedDocuments) ? attachedDocuments.slice(0, 5) : [],
      });

      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to break down assignment.';
      res.status(500).json({ error: message });
    }
  });

  // Course-scoped Learning Assistant
  app.post('/api/ai/assistant', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { courseName, courseCode, level, mode, message, history, courseDocuments, weakTopics } =
        req.body as {
          courseName?: string;
          courseCode?: string;
          level?: 'beginner' | 'intermediate' | 'advanced';
          mode?: 'qa' | 'explain' | 'summary' | 'flashcards' | 'practice' | 'revision_plan';
          message?: string;
          history?: Array<{ role: string; content: string }>;
          courseDocuments?: Array<{ fileName: string; summary: string; extractedContent: string }>;
          weakTopics?: string[];
        };

      if (!message || typeof message !== 'string') {
        res.status(400).json({ error: 'message is required.' });
        return;
      }

      const result = await runLearningAssistant({
        courseName: String(courseName || 'General Study'),
        courseCode: String(courseCode || 'STUDY'),
        level: level && ['beginner', 'intermediate', 'advanced'].includes(level) ? level : 'intermediate',
        mode:
          mode && ['qa', 'explain', 'summary', 'flashcards', 'practice', 'revision_plan'].includes(mode)
            ? mode
            : 'qa',
        message,
        history: Array.isArray(history) ? history.slice(-8) : [],
        courseDocuments: Array.isArray(courseDocuments) ? courseDocuments.slice(0, 8) : [],
        weakTopics: Array.isArray(weakTopics) ? weakTopics.slice(0, 10) : [],
      });

      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Learning assistant failed.';
      res.status(500).json({ error: message });
    }
  });

  const handleSingleAudioUpload = (
    req: AuthenticatedRequest,
    res: express.Response,
    next: express.NextFunction
  ) => {
    upload.single('audio')(req, res, (err: unknown) => {
      if (err) {
        const message = err instanceof Error ? err.message : 'Audio upload failed.';
        res.status(400).json({ error: message });
        return;
      }
      next();
    });
  };

  // Transcribe spoken voice input with Gemini 3.5 Transcribe
  app.post(
    '/api/ai/transcribe',
    requireFirebaseAuth,
    handleSingleAudioUpload,
    async (req: AuthenticatedRequest, res) => {
      try {
        const file = req.file;
        if (!file || !file.buffer || file.buffer.length === 0) {
          res.status(400).json({ error: 'No audio recording was received.' });
          return;
        }
        const transcript = await transcribeVoiceAudio({
          buffer: file.buffer,
          mimeType: file.mimetype || 'audio/webm',
        });
        res.json({ transcript });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Audio transcription failed.';
        res.status(500).json({ error: message });
      }
    }
  );

  // Synthesize spoken AI tutor response with Gemini 3.8 Flash Lite TTS (audio/wav)
  app.post('/api/ai/speak', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { text, voiceName } = req.body as {
        text?: string;
        voiceName?: string;
      };
      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'text is required for speech synthesis.' });
        return;
      }
      const audio = await synthesizeSpeech({
        text: text.slice(0, 12000),
        voiceName: typeof voiceName === 'string' ? voiceName : 'Kore',
      });
      res.json(audio);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Speech synthesis failed.';
      res.status(500).json({ error: message });
    }
  });

  // Test My Understanding diagnostic assessment generator
  app.post('/api/ai/test-understanding', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { courseName, courseCode, topic, difficulty, questionCount, courseDocuments } = req.body as {
        courseName?: string;
        courseCode?: string;
        topic?: string;
        difficulty?: 'beginner' | 'intermediate' | 'advanced';
        questionCount?: number;
        courseDocuments?: Array<{ fileName: string; summary: string; extractedContent: string }>;
      };

      if (!topic || typeof topic !== 'string') {
        res.status(400).json({ error: 'topic is required.' });
        return;
      }

      const result = await generateDiagnosticAssessment({
        courseName: String(courseName || 'Course'),
        courseCode: String(courseCode || ''),
        topic,
        difficulty:
          difficulty && ['beginner', 'intermediate', 'advanced'].includes(difficulty)
            ? difficulty
            : 'intermediate',
        questionCount: Number(questionCount) || 5,
        courseDocuments: Array.isArray(courseDocuments) ? courseDocuments.slice(0, 8) : [],
      });

      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Assessment generation failed.';
      res.status(500).json({ error: message });
    }
  });

  // AI Weekly Study Planner
  app.post('/api/ai/study-plan', requireFirebaseAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const {
        availableHoursPerWeek,
        preferredSessionMinutes,
        includeBreaks,
        commitmentsNotes,
        revisionTopics,
        courses,
        upcomingDeadlines,
      } = req.body as {
        availableHoursPerWeek?: number;
        preferredSessionMinutes?: number;
        includeBreaks?: boolean;
        commitmentsNotes?: string;
        revisionTopics?: string[];
        courses?: Array<{ courseId: string; courseName: string; courseCode: string }>;
        upcomingDeadlines?: Array<{
          title: string;
          courseId: string;
          dueDate: string;
          type: string;
          priority: string;
        }>;
      };

      if (!Array.isArray(courses) || courses.length === 0) {
        res.status(400).json({ error: 'At least one enrolled course is required to generate a study plan.' });
        return;
      }

      const result = await generateWeeklyStudyPlan({
        availableHoursPerWeek: Math.max(2, Math.min(80, Number(availableHoursPerWeek) || 15)),
        preferredSessionMinutes: Math.max(25, Math.min(180, Number(preferredSessionMinutes) || 50)),
        includeBreaks: Boolean(includeBreaks),
        commitmentsNotes: String(commitmentsNotes || ''),
        revisionTopics: Array.isArray(revisionTopics) ? revisionTopics.slice(0, 15) : [],
        courses: courses.slice(0, 20),
        upcomingDeadlines: Array.isArray(upcomingDeadlines) ? upcomingDeadlines.slice(0, 30) : [],
      });

      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Study plan generation failed.';
      res.status(500).json({ error: message });
    }
  });

  // Ensure unmatched /api/* routes return JSON instead of falling through to SPA HTML
  app.all('/api/*', (req, res) => {
    res.status(404).json({ error: `API route not found: ${req.method} ${req.path}` });
  });

  // Serve static sample/public files cleanly before SPA middleware
  const publicPath = path.resolve(process.cwd(), 'public');
  if (fs.existsSync(publicPath)) {
    app.use(express.static(publicPath));
  }

  // Vite middleware in dev / static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StudentOS server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start StudentOS server:', err);
  process.exit(1);
});
