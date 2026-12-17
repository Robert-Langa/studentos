import { useMemo } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  Plus,
} from 'lucide-react';
import type {
  ActivityLog,
  Assignment,
  CalendarEvent,
  Course,
  CourseDocument,
  NavSection,
  StudySession,
  UserProfile,
} from '../types/studentos';

function getDaysUntil(dateStr: string): number | null {
  if (!dateStr) return null;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(parsed);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatDueText(days: number | null, rawDate: string): string {
  if (days === null) return rawDate || 'No date';
  if (days < 0) return `Overdue by ${Math.abs(days)}d`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `In ${days} days`;
}

export function DashboardView({
  profile,
  courses,
  assignments,
  calendarEvents,
  documents,
  studySessions,
  activityLogs,
  onNavigate,
  onOpenCourse,
  onToggleAssignmentComplete,
}: {
  profile: UserProfile | null;
  courses: Course[];
  assignments: Assignment[];
  calendarEvents: CalendarEvent[];
  documents: CourseDocument[];
  studySessions: StudySession[];
  activityLogs: ActivityLog[];
  onNavigate: (section: NavSection) => void;
  onOpenCourse: (courseId: string) => void;
  onToggleAssignmentComplete: (assignment: Assignment) => Promise<void>;
}) {
  const stats = useMemo(() => {
    const activeAssignments = assignments.filter((a) => a.status !== 'completed');
    const completedAssignments = assignments.filter((a) => a.status === 'completed');
    const overdueCount = activeAssignments.filter((a) => {
      const d = getDaysUntil(a.dueDate);
      return d !== null && d < 0;
    }).length;
    const upcomingExams = calendarEvents.filter((e) => {
      if (e.completed) return false;
      if (e.eventType !== 'exam' && e.eventType !== 'quiz') return false;
      const d = getDaysUntil(e.startDate);
      return d === null || d >= 0;
    });
    const completedEvents = calendarEvents.filter((e) => e.completed).length;

    return {
      courseCount: courses.length,
      upcomingAssignmentCount: activeAssignments.length,
      upcomingExamCount: upcomingExams.length,
      overdueCount,
      tasksCompletedCount: completedAssignments.length + completedEvents,
      completionRate:
        assignments.length > 0
          ? Math.round((completedAssignments.length / assignments.length) * 100)
          : 0,
    };
  }, [courses, assignments, calendarEvents]);

  // "Your Focus Today" prioritizes overdue/urgent deadlines, upcoming exams, and heavy workload
  const focusTodayItems = useMemo(() => {
    const priorityScore: Record<string, number> = {
      urgent: 40,
      high: 30,
      medium: 20,
      low: 10,
    };

    const items: Array<{
      id: string;
      kind: 'assignment' | 'event';
      title: string;
      courseCode: string;
      courseId: string;
      dueLabel: string;
      isOverdue: boolean;
      urgencyScore: number;
      workloadLabel: string;
      rawAssignment?: Assignment;
    }> = [];

    for (const a of assignments) {
      if (a.status === 'completed') continue;
      const days = getDaysUntil(a.dueDate);
      const isOverdue = days !== null && days < 0;
      const proximity =
        days === null ? 5 : isOverdue ? 100 + Math.abs(days) : Math.max(0, 60 - days * 4);
      const score =
        proximity + (priorityScore[a.priority] || 10) + Math.min(20, (a.estimatedHours || 1) * 2);
      const course = courses.find((c) => c.courseId === a.courseId);
      items.push({
        id: a.assignmentId,
        kind: 'assignment',
        title: a.title,
        courseCode: course?.courseCode || 'Course',
        courseId: a.courseId,
        dueLabel: formatDueText(days, a.dueDate),
        isOverdue,
        urgencyScore: score,
        workloadLabel: `${a.estimatedHours || 1}h est. · ${a.priority}`,
        rawAssignment: a,
      });
    }

    for (const ev of calendarEvents) {
      if (ev.completed) continue;
      if (ev.eventType !== 'exam' && ev.eventType !== 'quiz' && ev.eventType !== 'milestone') continue;
      const days = getDaysUntil(ev.startDate);
      if (days !== null && days > 14) continue;
      const isOverdue = days !== null && days < 0;
      const proximity =
        days === null ? 5 : isOverdue ? 95 : Math.max(0, 65 - days * 4);
      const course = courses.find((c) => c.courseId === ev.courseId);
      items.push({
        id: ev.eventId,
        kind: 'event',
        title: ev.title,
        courseCode: course?.courseCode || 'Academic',
        courseId: ev.courseId,
        dueLabel: formatDueText(days, ev.startDate),
        isOverdue,
        urgencyScore: proximity + (priorityScore[ev.priority] || 15),
        workloadLabel: ev.eventType === 'exam' ? 'Examination' : ev.eventType === 'quiz' ? 'Quiz' : 'Milestone',
      });
    }

    return items.sort((a, b) => b.urgencyScore - a.urgencyScore).slice(0, 5);
  }, [assignments, calendarEvents, courses]);

  const weeklySessionsPreview = useMemo(() => {
    const dayOrder = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    return [...studySessions]
      .sort((a, b) => dayOrder.indexOf(a.dayOfWeek) - dayOrder.indexOf(b.dayOfWeek))
      .slice(0, 6);
  }, [studySessions]);

  const recentActivity = useMemo(() => {
    return [...activityLogs].slice(0, 6);
  }, [activityLogs]);

  const firstName = (profile?.name || 'Student').split(' ')[0];

  return (
    <div className="space-y-6">
      {/* Header Welcome Strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Welcome back, {firstName}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {[
              profile?.semester || 'Current Semester',
              profile?.academicYear || null,
              profile?.programme || null,
              profile?.institution || null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('documents')}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            Upload Document
          </button>
          <button
            type="button"
            onClick={() => onNavigate('courses')}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Course
          </button>
        </div>
      </div>

      {/* Key Metrics Row (4-column KPI strip) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Enrolled Courses</p>
          <p className="text-2xl font-display font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {stats.courseCount}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {documents.length} uploaded materials
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Upcoming Assignments</p>
          <p className="text-2xl font-display font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {stats.upcomingAssignmentCount}
          </p>
          <p
            className={`text-xs tabular-nums ${
              stats.overdueCount > 0
                ? 'text-rose-600 dark:text-rose-400 font-medium'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {stats.overdueCount > 0 ? `${stats.overdueCount} overdue` : '0 overdue'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Upcoming Exams & Quizzes</p>
          <p className="text-2xl font-display font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {stats.upcomingExamCount}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">Scheduled in calendar</p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Tasks Completed</p>
          <p className="text-2xl font-display font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {stats.tasksCompletedCount}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.completionRate}% assignment completion
          </p>
        </div>
      </div>

      {/* Main Split: Your Focus Today + Academic Progress Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Your Focus Today */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Your Focus Today
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Ranked by deadline proximity, priority, and estimated workload
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('assignments')}
              className="text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:underline whitespace-nowrap shrink-0"
            >
              View all tasks
            </button>
          </div>

          {focusTodayItems.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {courses.length === 0
                  ? 'Start by adding your courses'
                  : 'You are caught up on immediate deadlines'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                {courses.length === 0
                  ? 'Create your enrolled courses and upload a syllabus or assignment brief so StudentOS can prioritise your week.'
                  : 'Add assignments or upload course documents to surface upcoming deadlines here.'}
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate(courses.length === 0 ? 'courses' : 'assignments')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white transition-colors"
                >
                  {courses.length === 0 ? 'Create First Course' : 'Add Assignment'}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {focusTodayItems.map((item) => (
                <div
                  key={item.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {item.rawAssignment ? (
                      <button
                        type="button"
                        onClick={() => onToggleAssignmentComplete(item.rawAssignment!)}
                        aria-label={`Mark ${item.title} completed`}
                        className="mt-0.5 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors shrink-0"
                      >
                        <Circle className="w-4 h-4" />
                      </button>
                    ) : (
                      <CalendarDays className="w-4 h-4 text-indigo-600 dark:text-indigo-400 mt-0.5 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {item.courseCode} · {item.workloadLabel}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-xs font-mono tabular-nums ${
                        item.isOverdue
                          ? 'text-rose-600 dark:text-rose-400 font-medium'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {item.dueLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        item.rawAssignment
                          ? onNavigate('assignments')
                          : onNavigate('calendar')
                      }
                      className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Open
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Academic Progress & Courses Overview */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Academic Progress Overview
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Progress across enrolled courses
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:underline whitespace-nowrap shrink-0"
            >
              Analytics
            </button>
          </div>

          {courses.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No courses enrolled yet. Add a course to track progress by subject.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {courses.slice(0, 5).map((course) => {
                const courseAssignments = assignments.filter((a) => a.courseId === course.courseId);
                const done = courseAssignments.filter((a) => a.status === 'completed').length;
                const pct =
                  courseAssignments.length > 0
                    ? Math.round((done / courseAssignments.length) * 100)
                    : 0;
                const docCount = documents.filter((d) => d.courseId === course.courseId).length;

                return (
                  <button
                    key={course.courseId}
                    type="button"
                    onClick={() => onOpenCourse(course.courseId)}
                    className="w-full px-5 py-3.5 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors space-y-2"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {course.courseCode} · {course.courseName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {docCount} docs · {done}/{courseAssignments.length} assignments
                        </p>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-indigo-900 dark:bg-indigo-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Bottom Split: Weekly Study Schedule + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Weekly Academic Schedule
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Planned study blocks and revision sessions
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('planner')}
              className="text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:underline whitespace-nowrap shrink-0"
            >
              Open Study Planner
            </button>
          </div>

          {weeklySessionsPreview.length === 0 ? (
            <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  No weekly study sessions scheduled yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Generate a balanced study timetable around your deadlines and commitments.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('planner')}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Plan My Week
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {weeklySessionsPreview.map((s) => {
                const crs = courses.find((c) => c.courseId === s.courseId);
                return (
                  <div key={s.sessionId} className="px-5 py-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {s.topic}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {s.dayOfWeek} · {s.startTime} · {s.duration}m · {crs?.courseCode || 'General'}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        s.status === 'completed'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {s.status === 'completed' ? 'Completed' : 'Scheduled'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              Recent Activity
            </h2>
          </div>

          {recentActivity.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Your course enrollments, document uploads, and completed tasks will appear here.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentActivity.map((act) => (
                <div key={act.activityId} className="px-5 py-3 flex items-start gap-3">
                  {act.type.includes('document') ? (
                    <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400 mt-0.5 shrink-0" />
                  ) : act.type.includes('completed') ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                  ) : (
                    <BookOpen className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm text-slate-900 dark:text-slate-100 truncate">{act.title}</p>
                    {act.detail && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{act.detail}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
