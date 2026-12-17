import { GoogleGenAI, Type } from '@google/genai';
import type { GenerateContentParameters } from '@google/genai';
import type { ParsedDocumentPayload } from './documentParser.ts';

const MODEL_ID = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateWithRetry(params: GenerateContentParameters): Promise<string> {
  const ai = getGeminiClient();
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await ai.models.generateContent(params);
      const text = response.text;
      if (!text) {
        throw new Error('Gemini returned an empty response.');
      }
      return text;
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('ETIMEDOUT');
      if (!isTransient || attempt === 2) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * Math.pow(2, attempt)));
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Gemini request failed.');
}

export interface DocumentAnalysisResult {
  extractedTextExcerpt: string;
  summary: string;
  keyConcepts: string[];
  extractedDeadlines: Array<{
    title: string;
    date: string;
    type: 'assignment' | 'exam' | 'quiz' | 'milestone';
    sourceExcerpt: string;
    confidence: string;
  }>;
  gradingBreakdown: Array<{
    item: string;
    percentage: string;
    details: string;
    sourceExcerpt: string;
  }>;
  requirements: string[];
  missingOrUnclear: string[];
}

export async function analyzeAcademicDocument(args: {
  fileName: string;
  courseName: string;
  courseCode: string;
  docCategory: string;
  parsed: ParsedDocumentPayload;
}): Promise<DocumentAnalysisResult> {
  const systemInstruction = `You are StudentOS Document Intelligence, an accurate academic document analyst.
CRITICAL GROUNDING RULES:
1. Only extract facts, dates, deadlines, grading percentages, and requirements EXPLICITLY present in the provided document.
2. NEVER invent, guess, or fabricate assignment deadlines, grading percentages, examination dates, or course requirements.
3. For every extracted deadline and grading item, include a short verbatim sourceExcerpt (and page/slide number if visible) supporting it.
4. Normalize dates into ISO format YYYY-MM-DD when a clear calendar date is stated; otherwise write the exact wording from the document (e.g., "Week 6 Friday") and mark confidence as "Needs verification".
5. If deadlines, grading breakdowns, or requirements are not present in the document, leave those arrays empty and list what information is absent in missingOrUnclear.
6. In extractedTextExcerpt, provide a clean, faithful transcription/extraction of the document's core text (up to 45,000 characters), preserving slide/page markers or handwritten note text.`;

  const promptText = `Analyze this uploaded academic document for course "${args.courseCode}: ${args.courseName}".
File name: ${args.fileName}
Document category: ${args.docCategory}
${args.parsed.kind === 'text' ? `\n--- DOCUMENT CONTENT ---\n${args.parsed.extractedText}` : '\nExamine the attached file carefully (including all pages or handwritten notes).'}`;

  const contents =
    args.parsed.kind === 'inline_multimodal' && args.parsed.base64Data
      ? {
          parts: [
            {
              inlineData: {
                mimeType: args.parsed.mimeType,
                data: args.parsed.base64Data,
              },
            },
            { text: promptText },
          ],
        }
      : promptText;

  const rawJson = await generateWithRetry({
    model: MODEL_ID,
    contents,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          extractedTextExcerpt: {
            type: Type.STRING,
            description: 'Clean faithful text extraction or OCR of the uploaded material.',
          },
          summary: {
            type: Type.STRING,
            description: 'Clear structured summary grounded strictly in the document.',
          },
          keyConcepts: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          extractedDeadlines: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                date: { type: Type.STRING },
                type: { type: Type.STRING },
                sourceExcerpt: { type: Type.STRING },
                confidence: { type: Type.STRING },
              },
              required: ['title', 'date', 'type', 'sourceExcerpt', 'confidence'],
            },
          },
          gradingBreakdown: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                item: { type: Type.STRING },
                percentage: { type: Type.STRING },
                details: { type: Type.STRING },
                sourceExcerpt: { type: Type.STRING },
              },
              required: ['item', 'percentage', 'details', 'sourceExcerpt'],
            },
          },
          requirements: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          missingOrUnclear: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'extractedTextExcerpt',
          'summary',
          'keyConcepts',
          'extractedDeadlines',
          'gradingBreakdown',
          'requirements',
          'missingOrUnclear',
        ],
      },
    },
  });

  const parsedResult = JSON.parse(rawJson) as DocumentAnalysisResult;
  const fallbackText = args.parsed.extractedText || parsedResult.extractedTextExcerpt || '';
  return {
    extractedTextExcerpt: fallbackText.slice(0, 90000),
    summary: (parsedResult.summary || '').slice(0, 14000),
    keyConcepts: (parsedResult.keyConcepts || []).slice(0, 30),
    extractedDeadlines: (parsedResult.extractedDeadlines || []).slice(0, 30).map((d) => ({
      title: String(d.title || 'Untitled deadline').slice(0, 160),
      date: String(d.date || '').slice(0, 64),
      type: ['assignment', 'exam', 'quiz', 'milestone'].includes(d.type) ? d.type : 'assignment',
      sourceExcerpt: String(d.sourceExcerpt || '').slice(0, 400),
      confidence: String(d.confidence || 'Explicit in document').slice(0, 60),
    })),
    gradingBreakdown: (parsedResult.gradingBreakdown || []).slice(0, 20),
    requirements: (parsedResult.requirements || []).slice(0, 30),
    missingOrUnclear: (parsedResult.missingOrUnclear || []).slice(0, 20),
  };
}

export interface BreakItDownResult {
  deliverables: string[];
  subtasks: Array<{
    id: string;
    title: string;
    estimatedMinutes: number;
  }>;
  rubricExplanation: string;
  workPlan: string;
  missingInfo: string[];
  estimatedTotalHours: number;
}

export async function breakDownAssignment(args: {
  courseName: string;
  courseCode: string;
  assignmentTitle: string;
  description: string;
  instructions: string;
  dueDate: string;
  attachedDocuments: Array<{ fileName: string; summary: string; extractedContent: string }>;
}): Promise<BreakItDownResult> {
  const systemInstruction = `You are StudentOS Assignment Coach. Help university students understand their assignment and plan how to complete it themselves.
PRINCIPLES:
1. NEVER write the assessed essay, code, report, or submission on the student's behalf.
2. Identify explicit deliverables from the instructions and attached documents.
3. Break the assignment into concrete, manageable, student-executable subtasks with realistic time estimates in minutes.
4. Explain any marking rubric clearly if provided; if no rubric is provided, explicitly state that no rubric was found in the provided materials.
5. Identify missing information, ambiguous specifications, formatting rules, or submission details the student should clarify with their instructor.
6. Never fabricate requirements or rubric weights not present in the input.`;

  const docsContext =
    args.attachedDocuments.length > 0
      ? args.attachedDocuments
          .map(
            (doc, idx) =>
              `[Attached Document ${idx + 1}: ${doc.fileName}]\nSummary: ${doc.summary}\nExcerpt:\n${doc.extractedContent.slice(0, 12000)}`
          )
          .join('\n\n')
      : 'No documents attached.';

  const prompt = `Course: ${args.courseCode} — ${args.courseName}
Assignment Title: ${args.assignmentTitle}
Due Date: ${args.dueDate}
Description: ${args.description || 'None provided'}
Instructions: ${args.instructions || 'None provided'}

Attached Course / Assignment Materials:
${docsContext}`;

  const rawJson = await generateWithRetry({
    model: MODEL_ID,
    contents: prompt,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          deliverables: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          subtasks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                title: { type: Type.STRING },
                estimatedMinutes: { type: Type.INTEGER },
              },
              required: ['id', 'title', 'estimatedMinutes'],
            },
          },
          rubricExplanation: { type: Type.STRING },
          workPlan: { type: Type.STRING },
          missingInfo: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          estimatedTotalHours: { type: Type.NUMBER },
        },
        required: [
          'deliverables',
          'subtasks',
          'rubricExplanation',
          'workPlan',
          'missingInfo',
          'estimatedTotalHours',
        ],
      },
    },
  });

  const parsed = JSON.parse(rawJson) as BreakItDownResult;
  return {
    deliverables: (parsed.deliverables || []).slice(0, 25),
    subtasks: (parsed.subtasks || []).slice(0, 30).map((s, idx) => ({
      id: s.id || `step_${idx + 1}`,
      title: String(s.title || `Step ${idx + 1}`).slice(0, 240),
      estimatedMinutes: Math.max(10, Math.min(480, Number(s.estimatedMinutes) || 45)),
    })),
    rubricExplanation: (parsed.rubricExplanation || '').slice(0, 9500),
    workPlan: (parsed.workPlan || '').slice(0, 9500),
    missingInfo: (parsed.missingInfo || []).slice(0, 20),
    estimatedTotalHours: Math.max(0.5, Math.min(200, Number(parsed.estimatedTotalHours) || 3)),
  };
}

export interface AssistantResponseResult {
  answer: string;
  citations: string[];
  isFromCourseDocs: boolean;
  flashcards: Array<{ front: string; back: string; sourceRef: string }>;
  practiceQuestions: Array<{
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }>;
  suggestedFollowUps: string[];
}

export async function runLearningAssistant(args: {
  courseName: string;
  courseCode: string;
  level: 'beginner' | 'intermediate' | 'advanced';
  mode: 'qa' | 'explain' | 'summary' | 'flashcards' | 'practice' | 'revision_plan';
  message: string;
  history: Array<{ role: string; content: string }>;
  courseDocuments: Array<{ fileName: string; summary: string; extractedContent: string }>;
  weakTopics?: string[];
}): Promise<AssistantResponseResult> {
  const systemInstruction = `You are the StudentOS Personalised Learning Assistant for course "${args.courseCode}: ${args.courseName}".
STRICT ACADEMIC INTEGRITY & GROUNDING RULES:
1. Prioritise the student's uploaded course materials below as your primary source of truth.
2. NEVER assume information from another course applies to this course.
3. Clearly distinguish between information explicitly found in the uploaded course documents versus general academic explanations. Set isFromCourseDocs=true only when the core answer is directly supported by the uploaded documents.
4. Whenever referencing uploaded materials, include explicit citations (file name, page/slide number, or section) in the citations array.
5. If the student asks about specific course policies, dates, or requirements not present in the uploaded documents, explicitly state that the uploaded documents do not contain that information.
6. Adapt explanation depth to level="${args.level}" (beginner: intuitive analogies & plain language; intermediate: university lecture rigor; advanced: formal definitions, proofs, edge cases).
7. Mode guidance:
   - "qa" / "explain": Answer clearly with step-by-step reasoning.
   - "summary": Produce structured topic study notes.
   - "flashcards": Populate the flashcards array with 5-8 crisp Q&A cards plus a brief overview in answer.
   - "practice": Populate practiceQuestions with 3-5 diagnostic multiple-choice questions and step-by-step explanations.
   - "revision_plan": Build a targeted revision plan prioritising weakTopics if provided.`;

  const docsBlock =
    args.courseDocuments.length > 0
      ? args.courseDocuments
          .map(
            (d, i) =>
              `=== Course Document ${i + 1}: ${d.fileName} ===\nSummary: ${d.summary}\nContent Excerpt:\n${d.extractedContent.slice(0, 14000)}`
          )
          .join('\n\n')
      : 'NO UPLOADED DOCUMENTS FOR THIS COURSE YET. Clearly inform the student when providing general disciplinary explanation instead of course-specific document facts.';

  const historyBlock =
    args.history.length > 0
      ? args.history
          .slice(-6)
          .map((h) => `${h.role === 'user' ? 'Student' : 'Assistant'}: ${h.content}`)
          .join('\n')
      : 'None';

  const prompt = `Mode: ${args.mode}
Knowledge Level: ${args.level}
Weak Topics from Practice Assessments: ${args.weakTopics?.length ? args.weakTopics.join(', ') : 'None recorded yet'}

Recent Conversation:
${historyBlock}

Selected Course Materials:
${docsBlock}

Student Request:
${args.message}`;

  const rawJson = await generateWithRetry({
    model: MODEL_ID,
    contents: prompt,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          answer: { type: Type.STRING },
          citations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          isFromCourseDocs: { type: Type.BOOLEAN },
          flashcards: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                front: { type: Type.STRING },
                back: { type: Type.STRING },
                sourceRef: { type: Type.STRING },
              },
              required: ['front', 'back', 'sourceRef'],
            },
          },
          practiceQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                correctIndex: { type: Type.INTEGER },
                explanation: { type: Type.STRING },
              },
              required: ['question', 'options', 'correctIndex', 'explanation'],
            },
          },
          suggestedFollowUps: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'answer',
          'citations',
          'isFromCourseDocs',
          'flashcards',
          'practiceQuestions',
          'suggestedFollowUps',
        ],
      },
    },
  });

  const parsed = JSON.parse(rawJson) as AssistantResponseResult;
  return {
    answer: (parsed.answer || '').slice(0, 28000),
    citations: (parsed.citations || []).slice(0, 20),
    isFromCourseDocs: Boolean(parsed.isFromCourseDocs),
    flashcards: (parsed.flashcards || []).slice(0, 12),
    practiceQuestions: (parsed.practiceQuestions || []).slice(0, 10),
    suggestedFollowUps: (parsed.suggestedFollowUps || []).slice(0, 4),
  };
}

export interface DiagnosticQuizResult {
  questions: Array<{
    id: string;
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
    topicTag: string;
    sourceRef: string;
  }>;
}

export async function generateDiagnosticAssessment(args: {
  courseName: string;
  courseCode: string;
  topic: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  questionCount: number;
  courseDocuments: Array<{ fileName: string; summary: string; extractedContent: string }>;
}): Promise<DiagnosticQuizResult> {
  const count = Math.max(3, Math.min(10, args.questionCount || 5));

  const docsBlock =
    args.courseDocuments.length > 0
      ? args.courseDocuments
          .map(
            (d, i) =>
              `[Doc ${i + 1}: ${d.fileName}]\n${d.summary}\n${d.extractedContent.slice(0, 10000)}`
          )
          .join('\n\n')
      : 'No uploaded documents available; generate standard university-level practice questions for this subject and note "General disciplinary knowledge" in sourceRef.';

  const rawJson = await generateWithRetry({
    model: MODEL_ID,
    contents: `Create a ${count}-question diagnostic practice quiz for "${args.courseCode}: ${args.courseName}" focused on topic "${args.topic}" at ${args.difficulty} level.\n\nCourse Materials:\n${docsBlock}`,
    config: {
      systemInstruction: `Generate high-quality multiple-choice diagnostic questions with exactly 4 options each. Provide clear educational step-by-step explanations for why the correct answer works and why common misconceptions fail. Tag each question with a concise topicTag so weak areas can be identified. Never present this as an official graded exam.`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                question: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                correctIndex: { type: Type.INTEGER },
                explanation: { type: Type.STRING },
                topicTag: { type: Type.STRING },
                sourceRef: { type: Type.STRING },
              },
              required: ['id', 'question', 'options', 'correctIndex', 'explanation', 'topicTag', 'sourceRef'],
            },
          },
        },
        required: ['questions'],
      },
    },
  });

  const parsed = JSON.parse(rawJson) as DiagnosticQuizResult;
  return {
    questions: (parsed.questions || []).slice(0, 15).map((q, idx) => ({
      id: q.id || `q_${idx + 1}`,
      question: String(q.question || ''),
      options: (q.options || []).slice(0, 4),
      correctIndex: Math.max(0, Math.min((q.options?.length || 4) - 1, Number(q.correctIndex) || 0)),
      explanation: String(q.explanation || ''),
      topicTag: String(q.topicTag || args.topic),
      sourceRef: String(q.sourceRef || 'General knowledge'),
    })),
  };
}

export interface StudyPlanResult {
  rationale: string;
  sessions: Array<{
    courseId: string;
    topic: string;
    dayOfWeek: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';
    startTime: string;
    duration: number;
    sessionType: 'study' | 'revision' | 'break' | 'exam_prep';
    notes: string;
  }>;
}

export async function generateWeeklyStudyPlan(args: {
  availableHoursPerWeek: number;
  preferredSessionMinutes: number;
  includeBreaks: boolean;
  commitmentsNotes: string;
  revisionTopics: string[];
  courses: Array<{ courseId: string; courseName: string; courseCode: string }>;
  upcomingDeadlines: Array<{ title: string; courseId: string; dueDate: string; type: string; priority: string }>;
}): Promise<StudyPlanResult> {
  const validDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const validCourseIds = new Set(args.courses.map((c) => c.courseId));

  const rawJson = await generateWithRetry({
    model: MODEL_ID,
    contents: `Generate a realistic, sustainable weekly study schedule.
Available study hours this week: ${args.availableHoursPerWeek} hours
Preferred session block length: ${args.preferredSessionMinutes} minutes
Include structured breaks: ${args.includeBreaks ? 'Yes' : 'No'}
Personal commitments / blocked times to respect: ${args.commitmentsNotes || 'None specified'}
Priority revision topics: ${args.revisionTopics.length ? args.revisionTopics.join(', ') : 'Balanced coverage across active courses'}

Enrolled Courses:
${args.courses.map((c) => `- ${c.courseId}: ${c.courseCode} ${c.courseName}`).join('\n')}

Upcoming Deadlines & Exams:
${args.upcomingDeadlines.length ? args.upcomingDeadlines.map((d) => `- [${d.type} | ${d.priority}] ${d.title} (Course: ${d.courseId}, Due: ${d.dueDate})`).join('\n') : 'No urgent deadlines logged yet'}`,
    config: {
      systemInstruction: `You are StudentOS Academic Planner. Create a realistic weekly study schedule that respects the student's available hours and personal commitments, avoids burnout/marathon cramming, spaces revision across the week, and prioritises approaching exams and high-priority assignments.
Use ONLY the exact courseId values provided (or "general" for break sessions). Use 24-hour HH:MM startTime format (e.g., "09:00", "14:30").`,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          rationale: { type: Type.STRING },
          sessions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                courseId: { type: Type.STRING },
                topic: { type: Type.STRING },
                dayOfWeek: { type: Type.STRING },
                startTime: { type: Type.STRING },
                duration: { type: Type.INTEGER },
                sessionType: { type: Type.STRING },
                notes: { type: Type.STRING },
              },
              required: ['courseId', 'topic', 'dayOfWeek', 'startTime', 'duration', 'sessionType', 'notes'],
            },
          },
        },
        required: ['rationale', 'sessions'],
      },
    },
  });

  const parsed = JSON.parse(rawJson) as StudyPlanResult;
  return {
    rationale: String(parsed.rationale || ''),
    sessions: (parsed.sessions || []).slice(0, 35).map((s) => ({
      courseId: validCourseIds.has(s.courseId) ? s.courseId : 'general',
      topic: String(s.topic || 'Focused Study').slice(0, 220),
      dayOfWeek: (validDays.includes(s.dayOfWeek) ? s.dayOfWeek : 'Monday') as StudyPlanResult['sessions'][number]['dayOfWeek'],
      startTime: String(s.startTime || '09:00').slice(0, 16),
      duration: Math.max(10, Math.min(240, Number(s.duration) || 50)),
      sessionType: (['study', 'revision', 'break', 'exam_prep'].includes(s.sessionType)
        ? s.sessionType
        : 'study') as StudyPlanResult['sessions'][number]['sessionType'],
      notes: String(s.notes || '').slice(0, 500),
    })),
  };
}

export const GEMINI_VOICE_NAMES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'] as const;
export type GeminiVoiceName = (typeof GEMINI_VOICE_NAMES)[number];

function normalizeAudioMimeType(rawMimeType: string): string {
  const base = (rawMimeType || '').split(';')[0].trim().toLowerCase();
  if (base === 'audio/m4a' || base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/mp3') return 'audio/mpeg';
  if (
    base === 'audio/webm' ||
    base === 'audio/mp4' ||
    base === 'audio/ogg' ||
    base === 'audio/wav' ||
    base === 'audio/mpeg' ||
    base === 'audio/flac' ||
    base === 'audio/aac'
  ) {
    return base;
  }
  return 'audio/webm';
}

export async function transcribeVoiceAudio(args: {
  buffer: Buffer;
  mimeType: string;
}): Promise<string> {
  if (!args.buffer || args.buffer.length === 0) {
    throw new Error('Recorded audio was empty.');
  }

  const ai = getGeminiClient();
  const mimeType = normalizeAudioMimeType(args.mimeType);
  const base64Audio = args.buffer.toString('base64');

  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Audio,
              },
            },
            {
              text: 'Transcribe the spoken academic question or note accurately. Return only the spoken words without extra commentary or timestamps.',
            },
          ],
        },
      });
      return (response.text || '').trim();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('ETIMEDOUT');
      if (!isTransient || attempt === 2) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * Math.pow(2, attempt)));
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Audio transcription failed.');
}

function cleanTextForSpeech(rawText: string): string {
  return rawText
    .replace(/```[\s\S]*?```/g, ' Code snippet omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 3500);
}

export async function synthesizeSpeech(args: {
  text: string;
  voiceName?: string;
}): Promise<{ audioBase64: string; mimeType: 'audio/wav' }> {
  const cleaned = cleanTextForSpeech(args.text);
  if (!cleaned) {
    throw new Error('No speakable text provided.');
  }

  const resolvedVoice: GeminiVoiceName = GEMINI_VOICE_NAMES.includes(args.voiceName as GeminiVoiceName)
    ? (args.voiceName as GeminiVoiceName)
    : 'Kore';

  const ai = getGeminiClient();
  let lastError: unknown;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleaned,
                speechMetadata: {
                  style: 'Clear, calm, articulate university academic tutor',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: resolvedVoice },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        throw new Error('Speech synthesis returned empty audio data.');
      }

      return {
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
      };
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('ETIMEDOUT');
      if (!isTransient || attempt === 2) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * Math.pow(2, attempt)));
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Speech synthesis failed.');
}

