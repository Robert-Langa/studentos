import { useMemo } from 'react';
import { Info } from 'lucide-react';
import type {
  Assessment,
  Assignment,
  Course,
  StudySession,
} from '../types/studentos';

export function AnalyticsView({
  courses,
  assignments,
  studySessions,
  assessments,
  onReviseWeakTopic,
}: {
  courses: Course[];
  assignments: Assignment[];
  studySessions: StudySession[];
  assessments: Assessment[];
  onReviseWeakTopic: (topic: string) => void;
}) {
  const summary = useMemo(() => {
    const totalAsg = assignments.length;
    const completedAsg = assignments.filter((a) => a.status === 'completed').length;
    const inProgressAsg = assignments.filter((a) => a.status === 'in_progress').length;
    const notStartedAsg = assignments.filter((a) => a.status === 'not_started').length;
    const completionRate = totalAsg > 0 ? Math.round((completedAsg / totalAsg) * 100) : 0;

    const upcomingHours = assignments
      .filter((a) => a.status !== 'completed')
      .reduce((sum, a) => sum + (a.estimatedHours || 0), 0);

    const studyMinutesCompleted = studySessions
      .filter((s) => s.status === 'completed' && s.sessionType !== 'break')
      .reduce((sum, s) => sum + (s.duration || 0), 0);
    const studyMinutesTotal = studySessions
      .filter((s) => s.sessionType !== 'break')
      .reduce((sum, s) => sum + (s.duration || 0), 0);

    const avgPracticeScore =
      assessments.length > 0
        ? Math.round(assessments.reduce((sum, a) => sum + a.score, 0) / assessments.length)
        : null;

    return {
      totalAsg,
      completedAsg,
      inProgressAsg,
      notStartedAsg,
      completionRate,
      upcomingHours,
      studyHoursCompleted: Math.round((studyMinutesCompleted / 60) * 10) / 10,
      studyHoursTotal: Math.round((studyMinutesTotal / 60) * 10) / 10,
      avgPracticeScore,
    };
  }, [assignments, studySessions, assessments]);

  const workloadByCourse = useMemo(() => {
    return courses.map((c) => {
      const courseAsg = assignments.filter((a) => a.courseId === c.courseId);
      const openHours = courseAsg
        .filter((a) => a.status !== 'completed')
        .reduce((sum, a) => sum + (a.estimatedHours || 0), 0);
      const completed = courseAsg.filter((a) => a.status === 'completed').length;
      const pct = courseAsg.length > 0 ? Math.round((completed / courseAsg.length) * 100) : 0;
      const courseAssessments = assessments.filter((a) => a.courseId === c.courseId);
      const avgPractice =
        courseAssessments.length > 0
          ? Math.round(
              courseAssessments.reduce((sum, a) => sum + a.score, 0) / courseAssessments.length
            )
          : null;
      return {
        course: c,
        total: courseAsg.length,
        completed,
        pct,
        openHours,
        avgPractice,
      };
    });
  }, [courses, assignments, assessments]);

  const weakTopicCounts = useMemo(() => {
    const map = new Map<string, { count: number; courseCode: string }>();
    for (const asm of assessments) {
      const crs = courses.find((c) => c.courseId === asm.courseId);
      for (const topic of asm.weakTopics || []) {
        const existing = map.get(topic);
        map.set(topic, {
          count: (existing?.count || 0) + 1,
          courseCode: crs?.courseCode || 'Course',
        });
      }
    }
    return Array.from(map.entries()).map(([topic, info]) => ({ topic, ...info }));
  }, [assessments, courses]);

  const maxWorkload = Math.max(1, ...workloadByCourse.map((w) => w.openHours));

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
          Progress & Analytics
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Real-time view of assignment completion, upcoming workload, study activity, and practice check topics.
        </p>
      </div>

      {/* Explicit Academic Honesty / Measurement Disclaimer */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
        <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
        <span>
          Metrics reflect your logged tasks, study sessions, and self-test practice quizzes. Study hours and practice scores help guide revision and do not measure academic ability or predict official course grades.
        </span>
      </div>

      {/* 4 Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Assignment Completion Rate</p>
          <p className="text-2xl font-display font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {summary.completionRate}%
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.completedAsg} of {summary.totalAsg} completed
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Upcoming Workload</p>
          <p className="text-2xl font-display font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {summary.upcomingHours}h
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Across {summary.inProgressAsg + summary.notStartedAsg} open assignments
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Study Activity</p>
          <p className="text-2xl font-display font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {summary.studyHoursCompleted}h
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            of {summary.studyHoursTotal}h planned this week
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Practice Diagnostic Average</p>
          <p className="text-2xl font-display font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {summary.avgPracticeScore !== null ? `${summary.avgPracticeScore}%` : '—'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {assessments.length} practice quiz{assessments.length === 1 ? '' : 'zes'} taken
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Upcoming Workload Bar Chart */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Upcoming Workload by Course (Estimated Hours)
          </h2>
          {workloadByCourse.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              Add courses and assignments to visualise upcoming workload.
            </p>
          ) : (
            <div className="space-y-3">
              {workloadByCourse.map(({ course, openHours }) => {
                const widthPct = Math.round((openHours / maxWorkload) * 100);
                return (
                  <div key={course.courseId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {course.courseCode} · {course.courseName}
                      </span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                        {openHours}h
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${openHours > 0 ? Math.max(6, widthPct) : 0}%`,
                          backgroundColor: course.color || '#312e81',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Practice Assessment Performance Trend SVG */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Practice Assessment Results (Non-Graded Self-Checks)
          </h2>
          {assessments.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              Complete a Test My Understanding diagnostic in Study Assistant to track practice quiz mastery.
            </p>
          ) : (
            <div className="space-y-3">
              <svg viewBox="0 0 400 140" className="w-full h-36 overflow-visible">
                {[0, 50, 100].map((v) => {
                  const y = 120 - (v / 100) * 100;
                  return (
                    <g key={v}>
                      <line
                        x1={32}
                        y1={y}
                        x2={390}
                        y2={y}
                        stroke="currentColor"
                        className="text-slate-200 dark:text-slate-800"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={0}
                        y={y + 4}
                        fontSize={10}
                        className="fill-slate-400 font-mono"
                      >
                        {v}%
                      </text>
                    </g>
                  );
                })}
                {assessments.slice(-8).map((asm, idx, arr) => {
                  const step = arr.length > 1 ? 330 / (arr.length - 1) : 0;
                  const cx = arr.length > 1 ? 45 + idx * step : 200;
                  const cy = 120 - (asm.score / 100) * 100;
                  const next = arr[idx + 1];
                  return (
                    <g key={asm.assessmentId}>
                      {next && (
                        <line
                          x1={cx}
                          y1={cy}
                          x2={45 + (idx + 1) * step}
                          y2={120 - (next.score / 100) * 100}
                          stroke="#4338ca"
                          strokeWidth={2}
                        />
                      )}
                      <circle cx={cx} cy={cy} r={4.5} fill="#4338ca" />
                    </g>
                  );
                })}
              </svg>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {assessments.slice(-4).reverse().map((a) => (
                  <div key={a.assessmentId} className="py-2 flex items-center justify-between text-xs">
                    <span className="text-slate-700 dark:text-slate-300 truncate">{a.topic}</span>
                    <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {a.score}% ({a.correctCount}/{a.totalCount})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Course Progress Table + Topics Requiring Revision */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Progress by Course
            </h2>
          </div>
          {workloadByCourse.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">No enrolled courses yet.</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Course</th>
                  <th className="px-4 py-2.5 font-medium text-right">Tasks Done</th>
                  <th className="px-4 py-2.5 font-medium text-right">Completion</th>
                  <th className="px-5 py-2.5 font-medium text-right">Practice Avg</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {workloadByCourse.map(({ course, completed, total, pct, avgPractice }) => (
                  <tr key={course.courseId}>
                    <td className="px-5 py-3 font-medium text-slate-900 dark:text-slate-100">
                      {course.courseCode} · {course.courseName}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {completed}/{total}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {pct}%
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {avgPractice !== null ? `${avgPractice}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Topics Requiring Further Revision
            </h2>
          </div>
          {weakTopicCounts.length === 0 ? (
            <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
              No weak topics flagged yet. Missed questions from Test My Understanding appear here for targeted review.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {weakTopicCounts.map((item) => (
                <div
                  key={item.topic}
                  className="px-5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.topic}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {item.courseCode} · Flagged in {item.count} practice test{item.count === 1 ? '' : 's'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onReviseWeakTopic(item.topic)}
                    className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-indigo-700 dark:text-indigo-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    Revise
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
