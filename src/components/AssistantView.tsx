import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Info,
  Loader2,
  Mic,
  RotateCw,
  Send,
  Square,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type {
  Assessment,
  AssessmentQuestion,
  AssistantMessage,
  Course,
  CourseDocument,
  DifficultyLevel,
  FlashcardItem,
} from '../types/studentos';
import { apiPostJson, type GeminiVoiceName } from '../lib/apiClient';
import { useVoiceAssistant, VOICE_PRESETS } from '../hooks/useVoiceAssistant';

type AssistantMode = 'qa' | 'explain' | 'summary' | 'flashcards' | 'practice' | 'revision_plan';

export function AssistantView({
  courses,
  documents,
  assessments,
  messages,
  initialTopic,
  onSaveMessage,
  onSaveAssessment,
  onNotify,
}: {
  courses: Course[];
  documents: CourseDocument[];
  assessments: Assessment[];
  messages: AssistantMessage[];
  initialTopic?: string;
  onSaveMessage: (
    msg: Omit<AssistantMessage, 'messageId' | 'userId' | 'createdAt'>
  ) => Promise<void>;
  onSaveAssessment: (
    asm: Omit<Assessment, 'assessmentId' | 'userId' | 'completedAt' | 'createdAt'>
  ) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<'assistant' | 'diagnostic'>('assistant');
  const [selectedCourseId, setSelectedCourseId] = useState<string>(courses[0]?.courseId || '');
  const [level, setLevel] = useState<DifficultyLevel>('intermediate');
  const [mode, setMode] = useState<AssistantMode>('qa');
  const [promptInput, setPromptInput] = useState(initialTopic ? `Help me revise: ${initialTopic}` : '');
  const [busy, setBusy] = useState(false);

  const voice = useVoiceAssistant({
    onError: (msg) => onNotify('error', msg),
  });

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${mins}:${rem.toString().padStart(2, '0')}`;
  };

  // Interactive generated artifacts from latest response
  const [flashcards, setFlashcards] = useState<FlashcardItem[]>([]);
  const [flippedIdx, setFlippedIdx] = useState<Record<number, boolean>>({});
  const [inlineQuestions, setInlineQuestions] = useState<
    Array<{
      question: string;
      options: string[];
      correctIndex: number;
      explanation: string;
      picked?: number;
    }>
  >([]);

  // Diagnostic Quiz ("Test My Understanding") state
  const [quizTopic, setQuizTopic] = useState(initialTopic || '');
  const [quizDifficulty, setQuizDifficulty] = useState<DifficultyLevel>('intermediate');
  const [quizCount, setQuizCount] = useState(5);
  const [quizBusy, setQuizBusy] = useState(false);
  const [activeQuiz, setActiveQuiz] = useState<
    Array<{
      id: string;
      question: string;
      options: string[];
      correctIndex: number;
      explanation: string;
      topicTag: string;
      sourceRef: string;
      selectedIndex: number;
    }> | null
  >(null);
  const [completedResult, setCompletedResult] = useState<{
    score: number;
    correctCount: number;
    totalCount: number;
    weakTopics: string[];
    recommendedRevision: string[];
    questions: AssessmentQuestion[];
  } | null>(null);

  const effectiveCourseId =
    selectedCourseId && courses.some((c) => c.courseId === selectedCourseId)
      ? selectedCourseId
      : courses[0]?.courseId || '';

  const selectedCourse = courses.find((c) => c.courseId === effectiveCourseId) || null;
  const courseDocs = useMemo(
    () => documents.filter((d) => d.courseId === effectiveCourseId),
    [documents, effectiveCourseId]
  );

  const courseMessages = useMemo(
    () => messages.filter((m) => m.courseId === (effectiveCourseId || 'general')),
    [messages, effectiveCourseId]
  );

  const courseWeakTopics = useMemo(() => {
    const counts = new Map<string, number>();
    for (const asm of assessments) {
      if (asm.courseId !== effectiveCourseId) continue;
      for (const wt of asm.weakTopics || []) {
        counts.set(wt, (counts.get(wt) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([t]) => t);
  }, [assessments, effectiveCourseId]);

  const suggestedTopics = useMemo(() => {
    return Array.from(new Set(courseDocs.flatMap((d) => d.keyConcepts || []))).slice(0, 8);
  }, [courseDocs]);

  const sendAssistantMessage = async (rawText: string, options?: { fromVoice?: boolean }) => {
    const userText = rawText.trim();
    if (!userText || busy) return;
    if (!selectedCourse) {
      onNotify('info', 'Create a course first to scope the learning assistant to your coursework.');
      return;
    }

    setPromptInput('');
    setBusy(true);

    try {
      await onSaveMessage({
        courseId: selectedCourse.courseId,
        role: 'user',
        level,
        content: userText,
        citations: [],
        isFromCourseDocs: false,
      });

      const res = await apiPostJson<{
        answer: string;
        citations: string[];
        isFromCourseDocs: boolean;
        flashcards: FlashcardItem[];
        practiceQuestions: Array<{
          question: string;
          options: string[];
          correctIndex: number;
          explanation: string;
        }>;
      }>('/api/ai/assistant', {
        courseName: selectedCourse.courseName,
        courseCode: selectedCourse.courseCode,
        level,
        mode,
        message: userText,
        history: courseMessages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        courseDocuments: courseDocs.map((d) => ({
          fileName: d.fileName,
          summary: d.summary,
          extractedContent: d.extractedContent,
        })),
        weakTopics: courseWeakTopics,
      });

      await onSaveMessage({
        courseId: selectedCourse.courseId,
        role: 'assistant',
        level,
        content: res.answer,
        citations: res.citations || [],
        isFromCourseDocs: Boolean(res.isFromCourseDocs),
      });

      if (res.flashcards && res.flashcards.length > 0) {
        setFlashcards(res.flashcards);
        setFlippedIdx({});
      }
      if (res.practiceQuestions && res.practiceQuestions.length > 0) {
        setInlineQuestions(res.practiceQuestions.map((q) => ({ ...q, picked: undefined })));
      }

      if ((options?.fromVoice || voice.autoSpeak) && res.answer.trim()) {
        void voice.speakMessage(`live-reply-${Date.now()}`, res.answer);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setBusy(false);
    }
  };

  const sendAssistantRef = useRef(sendAssistantMessage);
  useEffect(() => {
    sendAssistantRef.current = sendAssistantMessage;
  });

  const handleSendAssistant = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendAssistantMessage(promptInput);
  };

  const handleVoiceToggle = () => {
    if (voice.isRecording) {
      voice.stopRecording();
      return;
    }
    if (!selectedCourse) {
      onNotify('info', 'Create a course first to scope the learning assistant to your coursework.');
      return;
    }
    const hadDraftText = Boolean(promptInput.trim());
    void voice.startRecording((transcript) => {
      if (hadDraftText) {
        setPromptInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
      } else {
        void sendAssistantRef.current(transcript, { fromVoice: true });
      }
    });
  };

  const handleStartDiagnostic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse) {
      onNotify('info', 'Please create a course before running Test My Understanding.');
      return;
    }
    if (!quizTopic.trim()) {
      onNotify('error', 'Enter a topic to test your understanding.');
      return;
    }
    setQuizBusy(true);
    setCompletedResult(null);
    try {
      const res = await apiPostJson<{
        questions: Array<{
          id: string;
          question: string;
          options: string[];
          correctIndex: number;
          explanation: string;
          topicTag: string;
          sourceRef: string;
        }>;
      }>('/api/ai/test-understanding', {
        courseName: selectedCourse.courseName,
        courseCode: selectedCourse.courseCode,
        topic: quizTopic.trim(),
        difficulty: quizDifficulty,
        questionCount: quizCount,
        courseDocuments: courseDocs.map((d) => ({
          fileName: d.fileName,
          summary: d.summary,
          extractedContent: d.extractedContent,
        })),
      });

      setActiveQuiz(res.questions.map((q) => ({ ...q, selectedIndex: -1 })));
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not generate diagnostic quiz.');
    } finally {
      setQuizBusy(false);
    }
  };

  const handleSubmitDiagnostic = async () => {
    if (!activeQuiz || !selectedCourse) return;
    if (activeQuiz.some((q) => q.selectedIndex < 0)) {
      onNotify('info', 'Please answer all questions before submitting.');
      return;
    }

    const correctCount = activeQuiz.filter((q) => q.selectedIndex === q.correctIndex).length;
    const totalCount = activeQuiz.length;
    const score = Math.round((correctCount / totalCount) * 100);
    const weakTopics = Array.from(
      new Set(
        activeQuiz
          .filter((q) => q.selectedIndex !== q.correctIndex)
          .map((q) => q.topicTag)
          .filter(Boolean)
      )
    );
    const recommendedRevision =
      weakTopics.length > 0
        ? weakTopics.map((t) => `Review ${t} and work through practice problems`)
        : ['Maintain mastery with spaced repetition in a few days'];

    const finalizedQuestions: AssessmentQuestion[] = activeQuiz.map((q) => ({
      id: q.id,
      question: q.question,
      options: q.options,
      correctIndex: q.correctIndex,
      selectedIndex: q.selectedIndex,
      explanation: q.explanation,
      topicTag: q.topicTag,
      sourceRef: q.sourceRef,
    }));

    try {
      await onSaveAssessment({
        courseId: selectedCourse.courseId,
        topic: quizTopic.trim(),
        difficulty: quizDifficulty,
        questions: finalizedQuestions,
        score,
        correctCount,
        totalCount,
        weakTopics,
        recommendedRevision,
      });

      setCompletedResult({
        score,
        correctCount,
        totalCount,
        weakTopics,
        recommendedRevision,
        questions: finalizedQuestions,
      });
      setActiveQuiz(null);
      onNotify('success', `Practice diagnostic saved (${score}%).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save diagnostic results.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
            Personalised Learning Assistant
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Course-scoped explanations, flashcards, revision plans, and diagnostic practice checks.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('assistant')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'assistant'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            Study Assistant
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('diagnostic')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'diagnostic'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            Test My Understanding
          </button>
        </div>
      </div>

      {/* Course Context Selector */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <select
            value={effectiveCourseId}
            onChange={(e) => {
              setSelectedCourseId(e.target.value);
              setFlashcards([]);
              setInlineQuestions([]);
              voice.stopPlayback();
            }}
            aria-label="Select course context"
            className="flex-1 max-w-md px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            {courses.length === 0 ? (
              <option value="">No courses enrolled yet</option>
            ) : (
              courses.map((c) => (
                <option key={c.courseId} value={c.courseId}>
                  {c.courseCode} — {c.courseName}
                </option>
              ))
            )}
          </select>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {selectedCourse
            ? `${courseDocs.length} course document${courseDocs.length === 1 ? '' : 's'} indexed`
            : 'Create a course in My Courses to start'}
        </div>
      </div>

      {activeTab === 'assistant' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Controls Sidebar */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Explanation Level
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                {(['beginner', 'intermediate', 'advanced'] as DifficultyLevel[]).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLevel(lvl)}
                    className={`py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                      level === lvl
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Study Mode
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['qa', 'Course Q&A'],
                    ['explain', 'Explain Concept'],
                    ['summary', 'Topic Summary'],
                    ['flashcards', 'Flashcards'],
                    ['practice', 'Practice Qs'],
                    ['revision_plan', 'Revision Plan'],
                  ] as Array<[AssistantMode, string]>
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors ${
                      mode === m
                        ? 'border-indigo-600 bg-indigo-900/10 text-indigo-900 dark:bg-indigo-500/15 dark:text-indigo-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {courseWeakTopics.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Recommended to Revisit (from Practice Tests)
                </p>
                <div className="space-y-1">
                  {courseWeakTopics.slice(0, 4).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setMode('explain');
                        setPromptInput(`Explain ${t} step by step and give me a worked example.`);
                      }}
                      className="w-full text-left px-2.5 py-1.5 text-xs rounded-md bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:underline truncate"
                    >
                      Revisit: {t}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {suggestedTopics.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Topics in Uploaded Materials
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {suggestedTopics.map((topic) => (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => setPromptInput(`Summarise and explain ${topic}`)}
                      className="text-xs text-indigo-700 dark:text-indigo-300 hover:underline text-left"
                    >
                      {topic} ·
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="assistant-voice-select"
                  className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Voice Assistant
                </label>
                <button
                  type="button"
                  onClick={() => voice.setAutoSpeak(!voice.autoSpeak)}
                  aria-pressed={voice.autoSpeak}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                    voice.autoSpeak
                      ? 'border-indigo-600 bg-indigo-900/10 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-200'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {voice.autoSpeak ? (
                    <>
                      <Volume2 className="w-3.5 h-3.5" />
                      Auto-speak On
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3.5 h-3.5" />
                      Auto-speak Off
                    </>
                  )}
                </button>
              </div>
              <select
                id="assistant-voice-select"
                value={voice.voiceName}
                onChange={(e) => voice.setVoiceName(e.target.value as GeminiVoiceName)}
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
              >
                {VOICE_PRESETS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} — {v.tone}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Tap the microphone to ask by voice, or click Listen on any assistant reply.
              </p>
            </div>
          </div>

          {/* Conversation & Artifacts Pane */}
          <div className="lg:col-span-8 space-y-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
              <div className="p-5 space-y-4 min-h-[340px] max-h-[500px] overflow-y-auto">
                {courseMessages.length === 0 ? (
                  <div className="py-12 text-center space-y-2 max-w-md mx-auto">
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      {selectedCourse
                        ? `Ask about ${selectedCourse.courseCode}`
                        : 'Select or create a course'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {courseDocs.length > 0
                        ? `Grounded in ${courseDocs.length} uploaded document${courseDocs.length === 1 ? '' : 's'} for this course. Ask for summaries, step-by-step concept explanations, flashcards, or revision plans.`
                        : 'No documents are uploaded for this course yet. Upload slides or notes in Documents for course-specific citations, or ask general academic questions.'}
                    </p>
                  </div>
                ) : (
                  courseMessages.map((msg) => (
                    <div
                      key={msg.messageId}
                      className={`p-4 rounded-xl text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-indigo-900/10 dark:bg-indigo-500/15 text-slate-900 dark:text-slate-100 ml-8'
                          : 'bg-slate-50 dark:bg-slate-800/60 text-slate-800 dark:text-slate-200 mr-4 space-y-2'
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                      {msg.role === 'assistant' && (
                        <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span>
                              {msg.isFromCourseDocs
                                ? 'Grounded in uploaded course materials'
                                : 'General academic explanation (not directly from uploaded docs)'}
                            </span>
                            {msg.citations && msg.citations.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Sources: {msg.citations.join(', ')}</span>
                              </>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => voice.speakMessage(msg.messageId, msg.content)}
                            disabled={voice.loadingAudioId === msg.messageId}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70 disabled:opacity-60 shrink-0"
                          >
                            {voice.loadingAudioId === msg.messageId ? (
                              <>
                                <Loader2 className="w-3 h-3 animate-spin" />
                                Loading
                              </>
                            ) : voice.playingMessageId === msg.messageId ? (
                              <>
                                <Square className="w-3 h-3 fill-current" />
                                Stop
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3 h-3" />
                                Listen
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
                {busy && <p className="text-xs text-slate-500">Generating study response...</p>}
              </div>

              {(voice.isRecording || voice.isTranscribing || voice.playingMessageId !== null || voice.loadingAudioId !== null) && (
                <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-3 text-xs">
                  {voice.isRecording ? (
                    <>
                      <span className="inline-flex items-center gap-2 font-medium text-rose-700 dark:text-rose-400">
                        <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse" />
                        Listening... {formatTimer(voice.recordingSeconds)}
                      </span>
                      <button
                        type="button"
                        onClick={voice.stopRecording}
                        className="text-xs font-medium text-rose-700 dark:text-rose-300 hover:underline"
                      >
                        Stop &amp; Transcribe
                      </button>
                    </>
                  ) : voice.isTranscribing ? (
                    <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
                      Transcribing your voice question...
                    </span>
                  ) : voice.loadingAudioId !== null ? (
                    <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
                      Preparing spoken response ({voice.voiceName})...
                    </span>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-2 text-indigo-700 dark:text-indigo-300 font-medium">
                        <Volume2 className="w-3.5 h-3.5" />
                        Speaking response ({voice.voiceName})
                      </span>
                      <button
                        type="button"
                        onClick={voice.stopPlayback}
                        className="text-xs font-medium text-slate-700 dark:text-slate-200 hover:underline"
                      >
                        Stop audio
                      </button>
                    </>
                  )}
                </div>
              )}

              <form
                onSubmit={handleSendAssistant}
                className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={handleVoiceToggle}
                  disabled={busy || voice.isTranscribing || !selectedCourse}
                  aria-label={voice.isRecording ? 'Stop voice recording' : 'Ask with microphone'}
                  title={voice.isRecording ? 'Stop recording' : 'Ask by voice'}
                  className={`inline-flex items-center justify-center p-2 rounded-lg border transition-colors shrink-0 disabled:opacity-50 ${
                    voice.isRecording
                      ? 'border-rose-600 bg-rose-600 text-white hover:bg-rose-700'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {voice.isTranscribing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : voice.isRecording ? (
                    <Square className="w-4 h-4 fill-current" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="text"
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  placeholder={
                    voice.isRecording
                      ? 'Listening... tap Stop when finished speaking'
                      : mode === 'flashcards'
                      ? 'Enter topic to generate study flashcards...'
                      : mode === 'revision_plan'
                      ? 'Describe your upcoming exam or revision goal...'
                      : 'Ask a question, speak with the mic, or enter a concept...'
                  }
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={busy || voice.isRecording || voice.isTranscribing || !promptInput.trim() || !selectedCourse}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </form>
            </div>

            {/* Flashcards Interactive Deck */}
            {flashcards.length > 0 && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Generated Study Flashcards ({flashcards.length})
                  </h2>
                  <span className="text-xs text-slate-500">Click any card to reveal answer</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {flashcards.map((card, idx) => {
                    const flipped = Boolean(flippedIdx[idx]);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setFlippedIdx((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-left space-y-2 hover:border-indigo-400 transition-colors"
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>{flipped ? 'Answer' : 'Prompt'}</span>
                          <RotateCw className="w-3 h-3" />
                        </div>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {flipped ? card.back : card.front}
                        </p>
                        {card.sourceRef && (
                          <p className="text-[11px] text-slate-500 truncate">{card.sourceRef}</p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Inline Practice Questions */}
            {inlineQuestions.length > 0 && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Practice Questions
                </h2>
                <div className="space-y-4">
                  {inlineQuestions.map((q, qIdx) => (
                    <div key={qIdx} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {qIdx + 1}. {q.question}
                      </p>
                      <div className="space-y-1.5">
                        {q.options.map((opt, oIdx) => {
                          const answered = q.picked !== undefined;
                          const isPicked = q.picked === oIdx;
                          const isCorrect = q.correctIndex === oIdx;
                          return (
                            <button
                              key={oIdx}
                              type="button"
                              onClick={() =>
                                setInlineQuestions((prev) =>
                                  prev.map((item, idx) =>
                                    idx === qIdx ? { ...item, picked: oIdx } : item
                                  )
                                )
                              }
                              className={`w-full px-3 py-2 text-xs text-left rounded-lg border transition-colors ${
                                answered && isCorrect
                                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                                  : answered && isPicked && !isCorrect
                                  ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200'
                                  : isPicked
                                  ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/30'
                                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                      {q.picked !== undefined && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
                          {q.explanation}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* TEST MY UNDERSTANDING DIAGNOSTIC */
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
              <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
              <span>
                <strong>Practice Diagnostic Only:</strong> Results from Test My Understanding help identify concepts to review and are completely separate from official institutional grades.
              </span>
            </div>

            <form onSubmit={handleStartDiagnostic} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Topic to Test
                </label>
                <input
                  type="text"
                  required
                  value={quizTopic}
                  onChange={(e) => setQuizTopic(e.target.value)}
                  placeholder="e.g., Dynamic Programming, Cell Respiration, Contract Law"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Difficulty
                </label>
                <select
                  value={quizDifficulty}
                  onChange={(e) => setQuizDifficulty(e.target.value as DifficultyLevel)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Questions
                </label>
                <select
                  value={quizCount}
                  onChange={(e) => setQuizCount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                >
                  <option value={3}>3</option>
                  <option value={5}>5</option>
                  <option value={8}>8</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={quizBusy || !selectedCourse}
                  className="w-full px-4 py-2 text-sm font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white disabled:opacity-50 whitespace-nowrap"
                >
                  {quizBusy ? 'Generating...' : 'Start Test'}
                </button>
              </div>
            </form>

            {suggestedTopics.length > 0 && (
              <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                <span>Quick topics from your docs:</span>
                {suggestedTopics.slice(0, 5).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setQuizTopic(t)}
                    className="text-indigo-700 dark:text-indigo-300 hover:underline"
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Active Quiz Runner */}
          {activeQuiz && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                    Diagnostic Practice: {quizTopic}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                    {selectedCourse?.courseCode} · {quizDifficulty} · {activeQuiz.length} questions
                  </p>
                </div>
              </div>

              <div className="space-y-6">
                {activeQuiz.map((q, idx) => (
                  <div key={q.id} className="space-y-3">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {idx + 1}. {q.question}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, oIdx) => {
                        const chosen = q.selectedIndex === oIdx;
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            onClick={() =>
                              setActiveQuiz((prev) =>
                                prev
                                  ? prev.map((item, i) =>
                                      i === idx ? { ...item, selectedIndex: oIdx } : item
                                    )
                                  : prev
                              )
                            }
                            className={`px-3.5 py-2.5 text-xs text-left rounded-lg border transition-colors ${
                              chosen
                                ? 'border-indigo-600 bg-indigo-900/10 dark:bg-indigo-500/20 text-indigo-900 dark:text-indigo-100 font-medium'
                                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={handleSubmitDiagnostic}
                  className="px-5 py-2 text-sm font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white"
                >
                  Submit Practice Assessment
                </button>
              </div>
            </div>
          )}

          {/* Completed Results */}
          {completedResult && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Practice Diagnostic Score</p>
                  <p className="text-2xl font-display font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums mt-1">
                    {completedResult.score}%
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Answered Correctly</p>
                  <p className="text-2xl font-display font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums mt-1">
                    {completedResult.correctCount} / {completedResult.totalCount}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Status</p>
                  <p className="text-sm font-medium text-indigo-700 dark:text-indigo-300 mt-2">
                    Practice Check (Not an official grade)
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Areas Requiring Further Practice
                  </h3>
                  {completedResult.weakTopics.length === 0 ? (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400">
                      You answered every topic area correctly in this check.
                    </p>
                  ) : (
                    <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300 list-disc pl-5">
                      {completedResult.weakTopics.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Suggested Revision Topics
                  </h3>
                  <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300 list-disc pl-5">
                    {completedResult.recommendedRevision.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Question-by-Question Review
                </h3>
                {completedResult.questions.map((q, idx) => {
                  const correct = q.selectedIndex === q.correctIndex;
                  return (
                    <div
                      key={q.id}
                      className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2"
                    >
                      <div className="flex items-start gap-2">
                        {correct ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        )}
                        <div className="space-y-1">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {idx + 1}. {q.question}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            Your answer: <strong>{q.options[q.selectedIndex]}</strong> · Correct answer:{' '}
                            <strong>{q.options[q.correctIndex]}</strong>
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            {q.explanation}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
