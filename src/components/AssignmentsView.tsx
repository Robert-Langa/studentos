import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Edit3,
  Layers,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  Assignment,
  AssignmentPriority,
  AssignmentStatus,
  AssignmentSubtask,
  Course,
  CourseDocument,
} from '../types/studentos';
import { apiPostJson } from '../lib/apiClient';
import { ConfirmDialog } from './Toast';

const STATUS_LABELS: Record<AssignmentStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  completed: 'Completed',
};

const PRIORITY_COLORS: Record<AssignmentPriority, string> = {
  low: 'text-slate-500 dark:text-slate-400',
  medium: 'text-indigo-700 dark:text-indigo-300',
  high: 'text-amber-600 dark:text-amber-400 font-medium',
  urgent: 'text-rose-600 dark:text-rose-400 font-semibold',
};

export function AssignmentsView({
  courses,
  assignments,
  documents,
  preselectedCourseId,
  onCreateAssignment,
  onUpdateDetails,
  onUpdateStatus,
  onToggleSubtask,
  onSaveBreakdown,
  onDeleteAssignment,
  onNotify,
}: {
  courses: Course[];
  assignments: Assignment[];
  documents: CourseDocument[];
  preselectedCourseId?: string | null;
  onCreateAssignment: (
    input: Omit<
      Assignment,
      | 'assignmentId'
      | 'userId'
      | 'deliverables'
      | 'subtasks'
      | 'rubricExplanation'
      | 'workPlan'
      | 'missingInfo'
      | 'createdAt'
      | 'updatedAt'
    >
  ) => Promise<string>;
  onUpdateDetails: (
    assignmentId: string,
    patch: Pick<
      Assignment,
      'courseId' | 'title' | 'description' | 'instructions' | 'dueDate' | 'priority' | 'estimatedHours' | 'attachedDocumentIds'
    >
  ) => Promise<void>;
  onUpdateStatus: (assignment: Assignment, status: AssignmentStatus) => Promise<void>;
  onToggleSubtask: (assignment: Assignment, subtaskId: string) => Promise<void>;
  onSaveBreakdown: (
    assignmentId: string,
    breakdown: {
      deliverables: string[];
      subtasks: AssignmentSubtask[];
      rubricExplanation: string;
      workPlan: string;
      missingInfo: string[];
    }
  ) => Promise<void>;
  onDeleteAssignment: (assignmentId: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [filterStatus, setFilterStatus] = useState<'all' | AssignmentStatus>('all');
  const [filterCourseId, setFilterCourseId] = useState<string>('all');
  const [activeAssignmentId, setActiveAssignmentId] = useState<string | null>(
    assignments[0]?.assignmentId || null
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Assignment | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Assignment | null>(null);
  const [breakingDown, setBreakingDown] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form state
  const [courseId, setCourseId] = useState(preselectedCourseId || courses[0]?.courseId || '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [priority, setPriority] = useState<AssignmentPriority>('medium');
  const [status, setStatus] = useState<AssignmentStatus>('not_started');
  const [estimatedHours, setEstimatedHours] = useState(4);
  const [attachedDocumentIds, setAttachedDocumentIds] = useState<string[]>([]);

  const filtered = useMemo(() => {
    return assignments
      .filter((a) => (filterStatus === 'all' ? true : a.status === filterStatus))
      .filter((a) => (filterCourseId === 'all' ? true : a.courseId === filterCourseId))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [assignments, filterStatus, filterCourseId]);

  const activeAssignment =
    filtered.find((a) => a.assignmentId === activeAssignmentId) ||
    assignments.find((a) => a.assignmentId === activeAssignmentId) ||
    filtered[0] ||
    null;

  const openCreateModal = () => {
    setEditing(null);
    setCourseId(preselectedCourseId || courses[0]?.courseId || '');
    setTitle('');
    setDescription('');
    setInstructions('');
    setDueDate(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
    setPriority('medium');
    setStatus('not_started');
    setEstimatedHours(4);
    setAttachedDocumentIds([]);
    setModalOpen(true);
  };

  const openEditModal = (a: Assignment) => {
    setEditing(a);
    setCourseId(a.courseId);
    setTitle(a.title);
    setDescription(a.description);
    setInstructions(a.instructions);
    setDueDate(a.dueDate);
    setPriority(a.priority);
    setStatus(a.status);
    setEstimatedHours(a.estimatedHours);
    setAttachedDocumentIds(a.attachedDocumentIds || []);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId) {
      onNotify('error', 'Please select a course first.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await onUpdateDetails(editing.assignmentId, {
          courseId,
          title: title.trim(),
          description: description.trim(),
          instructions: instructions.trim(),
          dueDate,
          priority,
          estimatedHours: Number(estimatedHours) || 2,
          attachedDocumentIds,
        });
        onNotify('success', 'Assignment updated.');
      } else {
        const newId = await onCreateAssignment({
          courseId,
          title: title.trim(),
          description: description.trim(),
          instructions: instructions.trim(),
          dueDate,
          priority,
          status,
          estimatedHours: Number(estimatedHours) || 2,
          attachedDocumentIds,
        });
        setActiveAssignmentId(newId);
        onNotify('success', 'Assignment added.');
      }
      setModalOpen(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save assignment.');
    } finally {
      setSaving(false);
    }
  };

  const handleBreakItDown = async (assignment: Assignment) => {
    const course = courses.find((c) => c.courseId === assignment.courseId);
    const attached = documents.filter((d) =>
      (assignment.attachedDocumentIds || []).includes(d.documentId)
    );
    if (!assignment.instructions && !assignment.description && attached.length === 0) {
      onNotify(
        'info',
        'Add assignment instructions or attach an assignment brief document for a more specific breakdown.'
      );
    }

    setBreakingDown(true);
    try {
      const res = await apiPostJson<{
        deliverables: string[];
        subtasks: Array<{ id: string; title: string; estimatedMinutes: number }>;
        rubricExplanation: string;
        workPlan: string;
        missingInfo: string[];
      }>('/api/ai/break-it-down', {
        courseName: course?.courseName || 'Course',
        courseCode: course?.courseCode || '',
        assignmentTitle: assignment.title,
        description: assignment.description,
        instructions: assignment.instructions,
        dueDate: assignment.dueDate,
        attachedDocuments: attached.map((d) => ({
          fileName: d.fileName,
          summary: d.summary,
          extractedContent: d.extractedContent,
        })),
      });

      await onSaveBreakdown(assignment.assignmentId, {
        deliverables: res.deliverables,
        subtasks: res.subtasks.map((s) => ({ ...s, completed: false })),
        rubricExplanation: res.rubricExplanation,
        workPlan: res.workPlan,
        missingInfo: res.missingInfo,
      });
      onNotify('success', 'Assignment broken down into actionable tasks.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Break It Down failed.');
    } finally {
      setBreakingDown(false);
    }
  };

  const courseDocsForForm = documents.filter((d) => d.courseId === courseId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
            Assignments
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track deadlines, attach briefs, and use Break It Down to structure your own work plan.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (courses.length === 0) {
              onNotify('info', 'Please create a course in My Courses before adding an assignment.');
              return;
            }
            openCreateModal();
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Assignment
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 w-fit">
          {(
            [
              ['all', 'All'],
              ['not_started', 'Not started'],
              ['in_progress', 'In progress'],
              ['completed', 'Completed'],
            ] as Array<['all' | AssignmentStatus, string]>
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFilterStatus(val)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filterStatus === val
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <select
          value={filterCourseId}
          onChange={(e) => setFilterCourseId(e.target.value)}
          aria-label="Filter assignments by course"
          className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
        >
          <option value="all">All Courses</option>
          {courses.map((c) => (
            <option key={c.courseId} value={c.courseId}>
              {c.courseCode} — {c.courseName}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No assignments match this view
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Create an assignment with its instructions or attached marking rubric to break it into manageable tasks.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Assignment List */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {filtered.map((a) => {
              const crs = courses.find((c) => c.courseId === a.courseId);
              const selected = activeAssignment?.assignmentId === a.assignmentId;
              const doneSteps = (a.subtasks || []).filter((s) => s.completed).length;

              return (
                <button
                  key={a.assignmentId}
                  type="button"
                  onClick={() => setActiveAssignmentId(a.assignmentId)}
                  className={`w-full px-4 py-3.5 text-left transition-colors flex items-start justify-between gap-3 ${
                    selected
                      ? 'bg-indigo-900/10 dark:bg-indigo-500/15'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <p
                      className={`text-sm font-medium truncate ${
                        a.status === 'completed'
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {a.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {crs?.courseCode || 'Course'} · Due {a.dueDate} ·{' '}
                      <span className={PRIORITY_COLORS[a.priority]}>{a.priority}</span>
                    </p>
                    {(a.subtasks || []).length > 0 && (
                      <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {doneSteps}/{a.subtasks.length} steps complete
                      </p>
                    )}
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                    {STATUS_LABELS[a.status]}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Assignment Detail + Break It Down Workspace */}
          {activeAssignment && (
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {courses.find((c) => c.courseId === activeAssignment.courseId)?.courseCode || 'Course'} · Due{' '}
                    {activeAssignment.dueDate} · Est. {activeAssignment.estimatedHours}h
                  </p>
                  <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                    {activeAssignment.title}
                  </h2>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={activeAssignment.status}
                    onChange={(e) =>
                      onUpdateStatus(activeAssignment, e.target.value as AssignmentStatus)
                    }
                    aria-label="Assignment status"
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                  >
                    <option value="not_started">Not started</option>
                    <option value="in_progress">In progress</option>
                    <option value="completed">Completed</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => openEditModal(activeAssignment)}
                    aria-label="Edit assignment"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-slate-100"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(activeAssignment)}
                    aria-label="Delete assignment"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {(activeAssignment.description || activeAssignment.instructions) && (
                <div className="space-y-3">
                  {activeAssignment.description && (
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {activeAssignment.description}
                    </p>
                  )}
                  {activeAssignment.instructions && (
                    <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                        Instructions
                      </p>
                      <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                        {activeAssignment.instructions}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Break It Down Action */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Break It Down
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Extract deliverables, explain marking criteria, and build an actionable step-by-step plan.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={breakingDown}
                  onClick={() => handleBreakItDown(activeAssignment)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Layers className="w-3.5 h-3.5" />
                  {breakingDown
                    ? 'Analysing Brief...'
                    : activeAssignment.subtasks.length > 0
                    ? 'Regenerate Plan'
                    : 'Break It Down'}
                </button>
              </div>

              {/* AI Breakdown Output */}
              {(activeAssignment.deliverables.length > 0 ||
                activeAssignment.subtasks.length > 0 ||
                activeAssignment.workPlan) && (
                <div className="space-y-5">
                  {activeAssignment.deliverables.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Required Deliverables
                      </h3>
                      <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300 list-disc pl-5">
                        {activeAssignment.deliverables.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {activeAssignment.subtasks.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Manageable Tasks
                      </h3>
                      <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                        {activeAssignment.subtasks.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => onToggleSubtask(activeAssignment, st.id)}
                            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              {st.completed ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              ) : (
                                <Circle className="w-4 h-4 text-slate-400 shrink-0" />
                              )}
                              <span
                                className={`text-xs ${
                                  st.completed
                                    ? 'line-through text-slate-400 dark:text-slate-500'
                                    : 'text-slate-800 dark:text-slate-200'
                                }`}
                              >
                                {st.title}
                              </span>
                            </span>
                            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                              {st.estimatedMinutes}m
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeAssignment.rubricExplanation && (
                    <div className="space-y-1.5">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Marking Rubric Walkthrough
                      </h3>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                        {activeAssignment.rubricExplanation}
                      </p>
                    </div>
                  )}

                  {activeAssignment.workPlan && (
                    <div className="space-y-1.5">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Suggested Work Plan
                      </h3>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                        {activeAssignment.workPlan}
                      </p>
                    </div>
                  )}

                  {activeAssignment.missingInfo.length > 0 && (
                    <div className="p-3.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 space-y-1.5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        Missing or Unclear Requirements to Clarify
                      </div>
                      <ul className="space-y-1 text-xs text-amber-900/90 dark:text-amber-200/90 list-disc pl-5">
                        {activeAssignment.missingInfo.map((m, i) => (
                          <li key={i}>{m}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Assignment Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
              {editing ? 'Edit Assignment' : 'New Assignment'}
            </h2>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Course
                  </label>
                  <select
                    required
                    value={courseId}
                    onChange={(e) => {
                      setCourseId(e.target.value);
                      setAttachedDocumentIds([]);
                    }}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {courses.map((c) => (
                      <option key={c.courseId} value={c.courseId}>
                        {c.courseCode} — {c.courseName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Assignment Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Lab 2: Graph Traversal & Shortest Path Analysis"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Priority
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as AssignmentPriority)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Estimated Completion Time (hours)
                  </label>
                  <input
                    type="number"
                    min={0.5}
                    max={200}
                    step={0.5}
                    value={estimatedHours}
                    onChange={(e) => setEstimatedHours(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Short Description
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Brief overview of what is being submitted"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Full Assignment Instructions / Marking Rubric Text
                </label>
                <textarea
                  rows={4}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Paste assignment instructions or rubric details here so Break It Down can extract deliverables and tasks..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              {courseDocsForForm.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Attach Uploaded Course Documents
                  </label>
                  <div className="space-y-1.5 max-h-28 overflow-y-auto p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    {courseDocsForForm.map((doc) => {
                      const checked = attachedDocumentIds.includes(doc.documentId);
                      return (
                        <label key={doc.documentId} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setAttachedDocumentIds((prev) => [...prev, doc.documentId]);
                              } else {
                                setAttachedDocumentIds((prev) =>
                                  prev.filter((id) => id !== doc.documentId)
                                );
                              }
                            }}
                          />
                          <span className="truncate">{doc.fileName}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.title || 'assignment'}"?`}
        description="This permanently removes the assignment and its task breakdown."
        confirmLabel="Delete Assignment"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await onDeleteAssignment(deleteTarget.assignmentId);
            onNotify('success', 'Assignment deleted.');
            setDeleteTarget(null);
          } catch (err) {
            onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
          }
        }}
      />
    </div>
  );
}
