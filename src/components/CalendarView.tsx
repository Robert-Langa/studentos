import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  Assignment,
  CalendarEvent,
  CalendarEventType,
  Course,
  CourseDocument,
} from '../types/studentos';

type CalendarMode = 'month' | 'week' | 'day';

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function CalendarView({
  courses,
  calendarEvents,
  assignments,
  documents,
  onCreateEvent,
  onToggleComplete,
  onDeleteEvent,
  onNotify,
}: {
  courses: Course[];
  calendarEvents: CalendarEvent[];
  assignments: Assignment[];
  documents: CourseDocument[];
  onCreateEvent: (
    input: Omit<CalendarEvent, 'eventId' | 'userId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onToggleComplete: (eventId: string, completed: boolean) => Promise<void>;
  onDeleteEvent: (eventId: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [viewMode, setViewMode] = useState<CalendarMode>('month');
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [selectedIso, setSelectedIso] = useState(() => toIsoDate(new Date()));
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dismissedAiKeys, setDismissedAiKeys] = useState<Set<string>>(new Set());

  // Event modal form
  const [title, setTitle] = useState('');
  const [courseId, setCourseId] = useState(courses[0]?.courseId || 'general');
  const [eventType, setEventType] = useState<CalendarEventType>('exam');
  const [startDate, setStartDate] = useState(selectedIso);
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('high');
  const [notes, setNotes] = useState('');

  // Unified items by ISO date
  const itemsByDate = useMemo(() => {
    const map = new Map<
      string,
      Array<{
        id: string;
        title: string;
        type: string;
        courseCode: string;
        color: string;
        completed: boolean;
        isEvent: boolean;
        rawEvent?: CalendarEvent;
      }>
    >();

    const pushItem = (
      dateKey: string,
      item: {
        id: string;
        title: string;
        type: string;
        courseCode: string;
        color: string;
        completed: boolean;
        isEvent: boolean;
        rawEvent?: CalendarEvent;
      }
    ) => {
      const key = dateKey.slice(0, 10);
      const existing = map.get(key) || [];
      existing.push(item);
      map.set(key, existing);
    };

    for (const ev of calendarEvents) {
      const crs = courses.find((c) => c.courseId === ev.courseId);
      pushItem(ev.startDate, {
        id: ev.eventId,
        title: ev.title,
        type: ev.eventType,
        courseCode: crs?.courseCode || 'General',
        color: crs?.color || '#312e81',
        completed: ev.completed,
        isEvent: true,
        rawEvent: ev,
      });
    }

    for (const a of assignments) {
      const crs = courses.find((c) => c.courseId === a.courseId);
      pushItem(a.dueDate, {
        id: `asg_${a.assignmentId}`,
        title: a.title,
        type: 'assignment',
        courseCode: crs?.courseCode || 'Course',
        color: crs?.color || '#4338ca',
        completed: a.status === 'completed',
        isEvent: false,
      });
    }

    return map;
  }, [calendarEvents, assignments, courses]);

  // AI-extracted deadlines from documents not yet confirmed into calendarEvents
  const pendingAiDeadlines = useMemo(() => {
    const existingKeys = new Set(
      calendarEvents.map((e) => `${e.courseId}|${e.title.toLowerCase()}|${e.startDate.slice(0, 10)}`)
    );
    const results: Array<{
      key: string;
      courseId: string;
      courseCode: string;
      docId: string;
      fileName: string;
      title: string;
      date: string;
      type: CalendarEventType;
      sourceExcerpt: string;
    }> = [];

    for (const doc of documents) {
      const crs = courses.find((c) => c.courseId === doc.courseId);
      for (const dl of doc.extractedDeadlines || []) {
        const key = `${doc.courseId}|${dl.title.toLowerCase()}|${dl.date.slice(0, 10)}`;
        if (existingKeys.has(key) || dismissedAiKeys.has(key)) continue;
        results.push({
          key,
          courseId: doc.courseId,
          courseCode: crs?.courseCode || 'Course',
          docId: doc.documentId,
          fileName: doc.fileName,
          title: dl.title,
          date: /^\d{4}-\d{2}-\d{2}/.test(dl.date) ? dl.date.slice(0, 10) : selectedIso,
          type: ['assignment', 'exam', 'quiz', 'milestone'].includes(dl.type)
            ? (dl.type as CalendarEventType)
            : 'assignment',
          sourceExcerpt: dl.sourceExcerpt,
        });
      }
    }
    return results;
  }, [documents, calendarEvents, courses, dismissedAiKeys, selectedIso]);

  const monthDays = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const first = new Date(year, month, 1);
    const startWeekday = (first.getDay() + 6) % 7; // Monday = 0
    const start = new Date(year, month, 1 - startWeekday);
    const cells: Date[] = [];
    for (let i = 0; i < 42; i++) {
      cells.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
    }
    return cells;
  }, [cursorDate]);

  const weekDays = useMemo(() => {
    const d = new Date(cursorDate);
    const weekday = (d.getDay() + 6) % 7;
    const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - weekday);
    return Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
  }, [cursorDate]);

  const shiftPeriod = (delta: number) => {
    const next = new Date(cursorDate);
    if (viewMode === 'month') next.setMonth(next.getMonth() + delta);
    else if (viewMode === 'week') next.setDate(next.getDate() + delta * 7);
    else {
      next.setDate(next.getDate() + delta);
      setSelectedIso(toIsoDate(next));
    }
    setCursorDate(next);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onCreateEvent({
        courseId: courseId || 'general',
        title: title.trim(),
        eventType,
        startDate,
        endDate: startDate,
        priority,
        completed: false,
        notes: notes.trim(),
        sourceDocumentId: '',
      });
      onNotify('success', 'Calendar event added.');
      setModalOpen(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create event.');
    } finally {
      setSaving(false);
    }
  };

  const selectedDayItems = itemsByDate.get(selectedIso) || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
            Academic Calendar
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage exams, quizzes, project milestones, assignment deadlines, and personal study blocks.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setTitle('');
            setCourseId(courses[0]?.courseId || 'general');
            setStartDate(selectedIso);
            setNotes('');
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Event
        </button>
      </div>

      {/* Pending AI-Extracted Tasks Confirmation Inbox */}
      {pendingAiDeadlines.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900/60 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Extracted Deadlines Awaiting Confirmation ({pendingAiDeadlines.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Review dates extracted from your uploaded course documents before adding them to your calendar.
              </p>
            </div>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pendingAiDeadlines.slice(0, 6).map((item) => (
              <div
                key={item.key}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {item.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {item.courseCode} · {item.date} · {item.type} · from {item.fileName}
                  </p>
                  {item.sourceExcerpt && (
                    <p className="text-xs text-slate-400 italic truncate">“{item.sourceExcerpt}”</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDismissedAiKeys((prev) => new Set(prev).add(item.key))}
                    className="px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onCreateEvent({
                        courseId: item.courseId,
                        title: item.title,
                        eventType: item.type,
                        startDate: item.date,
                        endDate: item.date,
                        priority: item.type === 'exam' ? 'high' : 'medium',
                        completed: false,
                        notes: item.sourceExcerpt ? `Extracted from ${item.fileName}: "${item.sourceExcerpt}"` : '',
                        sourceDocumentId: item.docId,
                      });
                      onNotify('success', `Confirmed "${item.title}" onto your calendar.`);
                    }}
                    className="px-3 py-1 text-xs font-medium rounded-md bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white"
                  >
                    Confirm & Add
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Calendar Controls */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => shiftPeriod(-1)}
              aria-label="Previous period"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setCursorDate(now);
                setSelectedIso(toIsoDate(now));
              }}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => shiftPeriod(1)}
              aria-label="Next period"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100 ml-2">
              {cursorDate.toLocaleDateString('en-US', {
                month: 'long',
                year: 'numeric',
                ...(viewMode === 'day' ? { day: 'numeric' } : {}),
              })}
            </h2>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {(['month', 'week', 'day'] as CalendarMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                  viewMode === m
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {viewMode === 'month' && (
          <div>
            <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <div key={d} className="px-2 py-2 text-center">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800">
              {monthDays.map((day) => {
                const iso = toIsoDate(day);
                const isCurrentMonth = day.getMonth() === cursorDate.getMonth();
                const isSelected = iso === selectedIso;
                const isToday = iso === toIsoDate(new Date());
                const dayItems = itemsByDate.get(iso) || [];

                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => setSelectedIso(iso)}
                    className={`min-h-[86px] p-2 text-left align-top transition-colors ${
                      isSelected
                        ? 'bg-indigo-50/70 dark:bg-indigo-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs font-mono tabular-nums w-6 h-6 flex items-center justify-center rounded-md ${
                          isToday
                            ? 'bg-indigo-900 dark:bg-indigo-600 text-white font-semibold'
                            : isCurrentMonth
                            ? 'text-slate-800 dark:text-slate-200'
                            : 'text-slate-400 dark:text-slate-600'
                        }`}
                      >
                        {day.getDate()}
                      </span>
                    </div>
                    <div className="mt-1 space-y-1">
                      {dayItems.slice(0, 2).map((item) => (
                        <div
                          key={item.id}
                          className={`text-[11px] truncate font-medium ${
                            item.completed
                              ? 'line-through text-slate-400'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <span
                            className="inline-block w-1.5 h-1.5 rounded-full mr-1"
                            style={{ backgroundColor: item.color }}
                          />
                          {item.title}
                        </div>
                      ))}
                      {dayItems.length > 2 && (
                        <p className="text-[10px] text-slate-500 font-mono">
                          +{dayItems.length - 2} more
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {viewMode === 'week' && (
          <div className="grid grid-cols-1 sm:grid-cols-7 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800">
            {weekDays.map((day) => {
              const iso = toIsoDate(day);
              const dayItems = itemsByDate.get(iso) || [];
              const isSelected = iso === selectedIso;
              return (
                <div
                  key={iso}
                  onClick={() => setSelectedIso(iso)}
                  className={`p-3 min-h-[220px] space-y-2 cursor-pointer ${
                    isSelected ? 'bg-indigo-50/60 dark:bg-indigo-950/25' : ''
                  }`}
                >
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                    {day.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                  </div>
                  {dayItems.length === 0 ? (
                    <p className="text-[11px] text-slate-400">No items</p>
                  ) : (
                    <div className="space-y-1.5">
                      {dayItems.map((item) => (
                        <div
                          key={item.id}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs space-y-0.5"
                        >
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {item.courseCode} · {item.type}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {viewMode === 'day' && (
          <div className="p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Schedule for {selectedIso}
            </h3>
            {selectedDayItems.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No deadlines, exams, or study sessions scheduled for this day.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {selectedDayItems.map((item) => (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {item.courseCode} · {item.type}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Selected Day Agenda */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            Selected Date · {selectedIso}
          </h2>
          <button
            type="button"
            onClick={() => {
              setStartDate(selectedIso);
              setModalOpen(true);
            }}
            className="text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:underline"
          >
            + Add on this date
          </button>
        </div>

        {selectedDayItems.length === 0 ? (
          <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
            Nothing scheduled on {selectedIso}.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {selectedDayItems.map((item) => (
              <div key={item.id} className="px-5 py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  {item.isEvent && item.rawEvent ? (
                    <button
                      type="button"
                      onClick={() => onToggleComplete(item.rawEvent!.eventId, !item.completed)}
                      aria-label="Toggle completion"
                      className="text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 shrink-0"
                    >
                      {item.completed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Circle className="w-4 h-4" />
                      )}
                    </button>
                  ) : (
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                  )}
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-medium truncate ${
                        item.completed
                          ? 'line-through text-slate-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {item.courseCode} · {item.type}
                    </p>
                  </div>
                </div>
                {item.isEvent && item.rawEvent && (
                  <button
                    type="button"
                    onClick={() => onDeleteEvent(item.rawEvent!.eventId)}
                    aria-label="Delete event"
                    className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Calendar Event Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4"
          >
            <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
              Schedule Academic Event
            </h2>
            <form onSubmit={handleSaveEvent} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Midterm Examination"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Type
                  </label>
                  <select
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value as CalendarEventType)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="exam">Examination</option>
                    <option value="quiz">Quiz</option>
                    <option value="assignment">Assignment</option>
                    <option value="milestone">Project Milestone</option>
                    <option value="study_session">Study Session</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Course
                  </label>
                  <select
                    value={courseId}
                    onChange={(e) => setCourseId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="general">General / Cross-course</option>
                    {courses.map((c) => (
                      <option key={c.courseId} value={c.courseId}>
                        {c.courseCode}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as 'low' | 'medium' | 'high')}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Room location, topics covered, or study reminders"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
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
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
