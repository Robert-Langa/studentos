import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  Edit3,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  Assignment,
  CalendarEvent,
  Course,
  DayOfWeek,
  SessionStatus,
  SessionType,
  StudySession,
} from '../types/studentos';
import { apiPostJson } from '../lib/apiClient';

const DAYS_OF_WEEK: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

interface ProposedSession {
  courseId: string;
  topic: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  duration: number;
  sessionType: SessionType;
  notes: string;
}

export function PlannerView({
  courses,
  assignments,
  calendarEvents,
  studySessions,
  defaultWeeklyHours,
  onCreateSession,
  onUpdateSessionStatus,
  onUpdateSessionDetails,
  onDeleteSession,
  onNotify,
}: {
  courses: Course[];
  assignments: Assignment[];
  calendarEvents: CalendarEvent[];
  studySessions: StudySession[];
  defaultWeeklyHours: number;
  onCreateSession: (
    input: Omit<StudySession, 'sessionId' | 'userId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateSessionStatus: (sessionId: string, status: SessionStatus) => Promise<void>;
  onUpdateSessionDetails: (
    sessionId: string,
    patch: Pick<StudySession, 'courseId' | 'topic' | 'dayOfWeek' | 'startTime' | 'duration' | 'sessionType' | 'notes'>
  ) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [availableHours, setAvailableHours] = useState(defaultWeeklyHours || 15);
  const [preferredMinutes, setPreferredMinutes] = useState(50);
  const [includeBreaks, setIncludeBreaks] = useState(true);
  const [commitmentsNotes, setCommitmentsNotes] = useState('');
  const [revisionTopicsText, setRevisionTopicsText] = useState('');
  const [generating, setGenerating] = useState(false);

  const [proposedPlan, setProposedPlan] = useState<{
    rationale: string;
    sessions: ProposedSession[];
  } | null>(null);
  const [accepting, setAccepting] = useState(false);

  // Manual / Edit Session Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<StudySession | null>(null);
  const [formCourseId, setFormCourseId] = useState(courses[0]?.courseId || 'general');
  const [formTopic, setFormTopic] = useState('');
  const [formDay, setFormDay] = useState<DayOfWeek>('Monday');
  const [formTime, setFormTime] = useState('09:00');
  const [formDuration, setFormDuration] = useState(50);
  const [formType, setFormType] = useState<SessionType>('study');
  const [formNotes, setFormNotes] = useState('');

  const sessionsByDay = useMemo(() => {
    const map = new Map<DayOfWeek, StudySession[]>();
    for (const day of DAYS_OF_WEEK) map.set(day, []);
    for (const s of studySessions) {
      const list = map.get(s.dayOfWeek) || [];
      list.push(s);
      map.set(s.dayOfWeek, list);
    }
    for (const day of DAYS_OF_WEEK) {
      map.get(day)?.sort((a, b) => a.startTime.localeCompare(b.startTime));
    }
    return map;
  }, [studySessions]);

  const totalScheduledMinutes = useMemo(
    () =>
      studySessions
        .filter((s) => s.sessionType !== 'break')
        .reduce((sum, s) => sum + (s.duration || 0), 0),
    [studySessions]
  );

  const completedMinutes = useMemo(
    () =>
      studySessions
        .filter((s) => s.status === 'completed' && s.sessionType !== 'break')
        .reduce((sum, s) => sum + (s.duration || 0), 0),
    [studySessions]
  );

  const handleGeneratePlan = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (courses.length === 0) {
      onNotify('info', 'Please add at least one course in My Courses before generating a study plan.');
      return;
    }

    setGenerating(true);
    try {
      const upcomingDeadlines = [
        ...assignments
          .filter((a) => a.status !== 'completed')
          .map((a) => ({
            title: a.title,
            courseId: a.courseId,
            dueDate: a.dueDate,
            type: 'assignment',
            priority: a.priority,
          })),
        ...calendarEvents
          .filter((ev) => !ev.completed && (ev.eventType === 'exam' || ev.eventType === 'quiz'))
          .map((ev) => ({
            title: ev.title,
            courseId: ev.courseId,
            dueDate: ev.startDate,
            type: ev.eventType,
            priority: ev.priority,
          })),
      ];

      const res = await apiPostJson<{
        rationale: string;
        sessions: ProposedSession[];
      }>('/api/ai/study-plan', {
        availableHoursPerWeek: availableHours,
        preferredSessionMinutes: preferredMinutes,
        includeBreaks,
        commitmentsNotes,
        revisionTopics: revisionTopicsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        courses: courses.map((c) => ({
          courseId: c.courseId,
          courseName: c.courseName,
          courseCode: c.courseCode,
        })),
        upcomingDeadlines,
      });

      setProposedPlan(res);
      onNotify('info', 'Study schedule drafted. Review and accept to add it to your week.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to generate study plan.');
    } finally {
      setGenerating(false);
    }
  };

  const handleAcceptProposedPlan = async () => {
    if (!proposedPlan) return;
    setAccepting(true);
    try {
      for (const s of proposedPlan.sessions) {
        await onCreateSession({
          courseId: s.courseId || 'general',
          topic: s.topic,
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          duration: s.duration,
          sessionType: s.sessionType,
          status: 'scheduled',
          notes: s.notes,
        });
      }
      setProposedPlan(null);
      onNotify('success', `Added ${proposedPlan.sessions.length} study sessions to your weekly schedule.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save schedule.');
    } finally {
      setAccepting(false);
    }
  };

  const openAddModal = (day: DayOfWeek = 'Monday') => {
    setEditingSession(null);
    setFormCourseId(courses[0]?.courseId || 'general');
    setFormTopic('');
    setFormDay(day);
    setFormTime('09:00');
    setFormDuration(50);
    setFormType('study');
    setFormNotes('');
    setModalOpen(true);
  };

  const openEditModal = (s: StudySession) => {
    setEditingSession(s);
    setFormCourseId(s.courseId);
    setFormTopic(s.topic);
    setFormDay(s.dayOfWeek);
    setFormTime(s.startTime);
    setFormDuration(s.duration);
    setFormType(s.sessionType);
    setFormNotes(s.notes);
    setModalOpen(true);
  };

  const handleSaveSessionModal = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingSession) {
        await onUpdateSessionDetails(editingSession.sessionId, {
          courseId: formCourseId,
          topic: formTopic.trim(),
          dayOfWeek: formDay,
          startTime: formTime,
          duration: Number(formDuration) || 45,
          sessionType: formType,
          notes: formNotes.trim(),
        });
        onNotify('success', 'Study session updated.');
      } else {
        await onCreateSession({
          courseId: formCourseId,
          topic: formTopic.trim(),
          dayOfWeek: formDay,
          startTime: formTime,
          duration: Number(formDuration) || 45,
          sessionType: formType,
          status: 'scheduled',
          notes: formNotes.trim(),
        });
        onNotify('success', 'Study session added.');
      }
      setModalOpen(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save session.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
            AI Study Planner
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Build a realistic weekly study schedule balanced around your deadlines, exams, and personal commitments.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openAddModal('Monday')}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Session Manually
        </button>
      </div>

      {/* Generator Configuration */}
      <form
        onSubmit={handleGeneratePlan}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Schedule Preferences
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {Math.round(completedMinutes / 60 * 10) / 10}h completed / {Math.round(totalScheduledMinutes / 60 * 10) / 10}h scheduled
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Available Study Hours / Week
            </label>
            <input
              type="number"
              min={2}
              max={60}
              value={availableHours}
              onChange={(e) => setAvailableHours(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Block Duration (minutes)
            </label>
            <select
              value={preferredMinutes}
              onChange={(e) => setPreferredMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
            >
              <option value={35}>35 minutes</option>
              <option value={50}>50 minutes</option>
              <option value={75}>75 minutes</option>
              <option value={90}>90 minutes</option>
            </select>
          </div>

          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeBreaks}
                onChange={(e) => setIncludeBreaks(e.target.checked)}
              />
              <span>Include rest breaks</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Topics to Prioritise (comma-separated)
            </label>
            <input
              type="text"
              value={revisionTopicsText}
              onChange={(e) => setRevisionTopicsText(e.target.value)}
              placeholder="e.g., Graph Algorithms, Linear Algebra Eigenvalues"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Personal Commitments & Unavailable Times
            </label>
            <input
              type="text"
              value={commitmentsNotes}
              onChange={(e) => setCommitmentsNotes(e.target.value)}
              placeholder="e.g., Work Tue/Thu evenings, no late nights after 21:00"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={generating || courses.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white disabled:opacity-50"
          >
            <Clock className="w-4 h-4" />
            {generating ? 'Designing Schedule...' : 'Generate Weekly Study Plan'}
          </button>
        </div>
      </form>

      {/* Proposed Schedule Preview */}
      {proposedPlan && (
        <div className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900/70 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Proposed Weekly Schedule ({proposedPlan.sessions.length} blocks)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                {proposedPlan.rationale}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleGeneratePlan()}
                disabled={generating}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Regenerate
              </button>
              <button
                type="button"
                onClick={() => setProposedPlan(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              >
                Discard
              </button>
              <button
                type="button"
                disabled={accepting}
                onClick={handleAcceptProposedPlan}
                className="px-4 py-1.5 text-xs font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white disabled:opacity-50"
              >
                {accepting ? 'Saving...' : 'Accept Schedule'}
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
            {proposedPlan.sessions.map((s, idx) => {
              const crs = courses.find((c) => c.courseId === s.courseId);
              return (
                <div key={idx} className="px-4 py-2.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {s.topic}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {s.dayOfWeek} · {s.startTime} · {s.duration}m · {crs?.courseCode || 'Break'} · {s.sessionType}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setProposedPlan((prev) =>
                        prev
                          ? { ...prev, sessions: prev.sessions.filter((_, i) => i !== idx) }
                          : null
                      )
                    }
                    className="text-xs text-slate-400 hover:text-rose-600"
                  >
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Weekly Schedule Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-7 gap-3">
        {DAYS_OF_WEEK.map((day) => {
          const daySessions = sessionsByDay.get(day) || [];
          return (
            <div
              key={day}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col min-h-[260px]"
            >
              <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {day}
                </span>
                <button
                  type="button"
                  onClick={() => openAddModal(day)}
                  aria-label={`Add session on ${day}`}
                  className="text-slate-400 hover:text-indigo-700 dark:hover:text-indigo-300"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-2.5 space-y-2 flex-1">
                {daySessions.length === 0 ? (
                  <p className="text-[11px] text-slate-400 px-1 py-2">No sessions</p>
                ) : (
                  daySessions.map((s) => {
                    const crs = courses.find((c) => c.courseId === s.courseId);
                    return (
                      <div
                        key={s.sessionId}
                        className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateSessionStatus(
                                s.sessionId,
                                s.status === 'completed' ? 'scheduled' : 'completed'
                              )
                            }
                            aria-label="Toggle session completion"
                            className="mt-0.5 text-slate-400 hover:text-emerald-600 shrink-0"
                          >
                            {s.status === 'completed' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            ) : (
                              <Circle className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <p
                            className={`text-xs font-medium flex-1 leading-snug ${
                              s.status === 'completed'
                                ? 'line-through text-slate-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {s.topic}
                          </p>
                        </div>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {s.startTime} · {s.duration}m · {crs?.courseCode || 'Break'}
                        </p>
                        <div className="flex items-center justify-end gap-1 pt-0.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(s)}
                            aria-label="Edit session"
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSession(s.sessionId)}
                            aria-label="Delete session"
                            className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add / Edit Session Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4"
          >
            <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
              {editingSession ? 'Edit Study Session' : 'Add Study Session'}
            </h2>
            <form onSubmit={handleSaveSessionModal} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Topic
                </label>
                <input
                  type="text"
                  required
                  value={formTopic}
                  onChange={(e) => setFormTopic(e.target.value)}
                  placeholder="Review Lecture 4 Notes"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Course
                  </label>
                  <select
                    value={formCourseId}
                    onChange={(e) => setFormCourseId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="general">General / Break</option>
                    {courses.map((c) => (
                      <option key={c.courseId} value={c.courseId}>
                        {c.courseCode}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Day of Week
                  </label>
                  <select
                    value={formDay}
                    onChange={(e) => setFormDay(e.target.value as DayOfWeek)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {DAYS_OF_WEEK.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Start Time
                  </label>
                  <input
                    type="time"
                    required
                    value={formTime}
                    onChange={(e) => setFormTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Minutes
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={300}
                    value={formDuration}
                    onChange={(e) => setFormDuration(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Type
                  </label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as SessionType)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="study">Study</option>
                    <option value="revision">Revision</option>
                    <option value="exam_prep">Exam Prep</option>
                    <option value="break">Break</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white"
                >
                  Save Session
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
