import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  CalendarPlus,
  CheckSquare,
  Edit3,
  FileText,
  Loader2,
  Mic,
  Plus,
  Send,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  Assignment,
  CalendarEvent,
  Course,
  CourseDocument,
  DocCategory,
  NavSection,
} from '../types/studentos';
import { apiOpenStoredDocument, apiPostJson } from '../lib/apiClient';
import { ACADEMIC_SEMESTERS, ACADEMIC_YEARS } from '../lib/academicOptions';
import { AcademicSelectField } from './AcademicSelectField';
import { ConfirmDialog } from './Toast';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant';

const COURSE_COLORS = [
  '#312e81',
  '#1e40af',
  '#0f766e',
  '#b45309',
  '#7c2d12',
  '#4c1d95',
];

export function CoursesView({
  courses,
  documents,
  assignments,
  selectedCourseId,
  defaultSemester,
  defaultAcademicYear,
  onSelectCourse,
  onCreateCourse,
  onUpdateCourse,
  onDeleteCourse,
  onUploadDocument,
  onConfirmDeadlineToCalendar,
  onOpenNewAssignmentForCourse,
  onNavigate,
  onNotify,
}: {
  courses: Course[];
  documents: CourseDocument[];
  assignments: Assignment[];
  selectedCourseId: string | null;
  defaultSemester: string;
  defaultAcademicYear: string;
  onSelectCourse: (courseId: string | null) => void;
  onCreateCourse: (input: Omit<Course, 'courseId' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateCourse: (
    courseId: string,
    patch: Partial<
      Pick<Course, 'courseName' | 'courseCode' | 'description' | 'instructor' | 'semester' | 'academicYear' | 'color' | 'credits'>
    >
  ) => Promise<void>;
  onDeleteCourse: (courseId: string) => Promise<void>;
  onUploadDocument: (file: File, course: Course, category: DocCategory) => Promise<void>;
  onConfirmDeadlineToCalendar: (
    courseId: string,
    sourceDocumentId: string,
    deadline: { title: string; date: string; type: CalendarEvent['eventType'] }
  ) => Promise<void>;
  onOpenNewAssignmentForCourse: (courseId: string) => void;
  onNavigate: (section: NavSection) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Course | null>(null);
  const [saving, setSaving] = useState(false);

  const [courseName, setCourseName] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [description, setDescription] = useState('');
  const [instructor, setInstructor] = useState('');
  const [semester, setSemester] = useState(defaultSemester || 'Fall 2026');
  const [academicYear, setAcademicYear] = useState(defaultAcademicYear || '2026-2027');
  const [credits, setCredits] = useState(3);
  const [color, setColor] = useState(COURSE_COLORS[0]);

  const openCreateModal = () => {
    setEditingCourse(null);
    setCourseName('');
    setCourseCode('');
    setDescription('');
    setInstructor('');
    setSemester(defaultSemester || 'Fall 2026');
    setAcademicYear(defaultAcademicYear || '2026-2027');
    setCredits(3);
    setColor(COURSE_COLORS[courses.length % COURSE_COLORS.length]);
    setModalOpen(true);
  };

  const openEditModal = (course: Course) => {
    setEditingCourse(course);
    setCourseName(course.courseName);
    setCourseCode(course.courseCode);
    setDescription(course.description);
    setInstructor(course.instructor);
    setSemester(course.semester);
    setAcademicYear(course.academicYear);
    setCredits(course.credits || 3);
    setColor(course.color || COURSE_COLORS[0]);
    setModalOpen(true);
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingCourse) {
        await onUpdateCourse(editingCourse.courseId, {
          courseName: courseName.trim(),
          courseCode: courseCode.trim().toUpperCase(),
          description: description.trim(),
          instructor: instructor.trim(),
          semester: semester.trim(),
          academicYear: academicYear.trim(),
          credits: Number(credits) || 3,
          color,
        });
        onNotify('success', 'Course updated.');
      } else {
        await onCreateCourse({
          courseName: courseName.trim(),
          courseCode: courseCode.trim().toUpperCase(),
          description: description.trim(),
          instructor: instructor.trim(),
          semester: semester.trim(),
          academicYear: academicYear.trim(),
          credits: Number(credits) || 3,
          color,
        });
        onNotify('success', `Enrolled in ${courseCode.trim().toUpperCase()}.`);
      }
      setModalOpen(false);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not save course.');
    } finally {
      setSaving(false);
    }
  };

  const selectedCourse = courses.find((c) => c.courseId === selectedCourseId) || null;

  if (selectedCourse) {
    return (
      <CourseWorkspace
        course={selectedCourse}
        documents={documents.filter((d) => d.courseId === selectedCourse.courseId)}
        assignments={assignments.filter((a) => a.courseId === selectedCourse.courseId)}
        onBack={() => onSelectCourse(null)}
        onEditCourse={() => openEditModal(selectedCourse)}
        onUploadDocument={onUploadDocument}
        onConfirmDeadlineToCalendar={onConfirmDeadlineToCalendar}
        onOpenNewAssignment={() => onOpenNewAssignmentForCourse(selectedCourse.courseId)}
        onNavigate={onNavigate}
        onNotify={onNotify}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
            My Courses
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage enrolled courses, outlines, study materials, and course-specific AI workspaces.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Course
        </button>
      </div>

      {courses.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-4">
          <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center mx-auto">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
              No courses enrolled yet
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Add your first course to create a dedicated workspace for syllabi, lecture slides, assignments, and exam prep.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add First Course
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {courses.map((course) => {
            const docCount = documents.filter((d) => d.courseId === course.courseId).length;
            const courseAssignments = assignments.filter((a) => a.courseId === course.courseId);
            const openCount = courseAssignments.filter((a) => a.status !== 'completed').length;

            return (
              <div
                key={course.courseId}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectCourse(course.courseId)}
                      className="text-left min-w-0 group"
                    >
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: course.color || '#312e81' }}
                          aria-hidden="true"
                        />
                        <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                          {course.courseCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{course.semester}</span>
                      </div>
                      <h3 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors mt-1">
                        {course.courseName}
                      </h3>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(course)}
                        aria-label={`Edit ${course.courseCode}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(course)}
                        aria-label={`Delete ${course.courseCode}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {course.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {course.description}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                    {course.instructor ? `${course.instructor} · ` : ''}
                    {docCount} docs · {openCount} open tasks
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectCourse(course.courseId)}
                    className="text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:underline whitespace-nowrap shrink-0"
                  >
                    Open Workspace
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Course Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-5 max-h-[90vh] overflow-y-auto"
          >
            <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
              {editingCourse ? 'Edit Course' : 'Add New Course'}
            </h2>

            <form onSubmit={handleSaveCourse} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Course Code
                  </label>
                  <input
                    type="text"
                    required
                    value={courseCode}
                    onChange={(e) => setCourseCode(e.target.value)}
                    placeholder="CSC 301"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Course Name
                  </label>
                  <input
                    type="text"
                    required
                    value={courseName}
                    onChange={(e) => setCourseName(e.target.value)}
                    placeholder="Introduction to Software Engineering"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Instructor
                </label>
                <input
                  type="text"
                  value={instructor}
                  onChange={(e) => setInstructor(e.target.value)}
                  placeholder="Prof. Elena Vance"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <AcademicSelectField
                    label="Semester"
                    value={semester}
                    onChange={setSemester}
                    options={ACADEMIC_SEMESTERS}
                    placeholder="Select semester"
                    customPlaceholder="e.g., Fall Semester"
                    required
                  />
                </div>
                <div>
                  <AcademicSelectField
                    label="Academic Year"
                    value={academicYear}
                    onChange={setAcademicYear}
                    options={ACADEMIC_YEARS}
                    placeholder="Select year"
                    customPlaceholder="e.g., 2026-2027"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Credits
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    step={0.5}
                    value={credits}
                    onChange={(e) => setCredits(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Course Description
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Key objectives, topics covered, or notes..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Course Colour Marker
                </label>
                <div className="flex items-center gap-2">
                  {COURSE_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      aria-label={`Select color ${c}`}
                      className={`w-7 h-7 rounded-lg transition-transform ${
                        color === c ? 'ring-2 ring-offset-2 ring-indigo-600 scale-105' : ''
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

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
                  {saving ? 'Saving...' : editingCourse ? 'Save Changes' : 'Create Course'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.courseCode || 'course'}?`}
        description="This permanently deletes the course record. Existing documents or assignments linked to this course ID will no longer appear inside it."
        confirmLabel="Delete Course"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await onDeleteCourse(deleteTarget.courseId);
            onNotify('success', 'Course deleted.');
            setDeleteTarget(null);
          } catch (err) {
            onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
          }
        }}
      />
    </div>
  );
}

type WorkspaceTab = 'overview' | 'documents' | 'assignments' | 'assistant' | 'materials';

function CourseWorkspace({
  course,
  documents,
  assignments,
  onBack,
  onEditCourse,
  onUploadDocument,
  onConfirmDeadlineToCalendar,
  onOpenNewAssignment,
  onNavigate,
  onNotify,
}: {
  course: Course;
  documents: CourseDocument[];
  assignments: Assignment[];
  onBack: () => void;
  onEditCourse: () => void;
  onUploadDocument: (file: File, course: Course, category: DocCategory) => Promise<void>;
  onConfirmDeadlineToCalendar: (
    courseId: string,
    sourceDocumentId: string,
    deadline: { title: string; date: string; type: CalendarEvent['eventType'] }
  ) => Promise<void>;
  onOpenNewAssignment: () => void;
  onNavigate: (section: NavSection) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [tab, setTab] = useState<WorkspaceTab>('overview');
  const [uploading, setUploading] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<DocCategory>('outline');
  const [qaInput, setQaInput] = useState('');
  const [qaBusy, setQaBusy] = useState(false);
  const [qaMessages, setQaMessages] = useState<
    Array<{ id: string; role: 'user' | 'assistant'; text: string; citations?: string[]; fromDocs?: boolean }>
  >([]);

  const voice = useVoiceAssistant({
    onError: (msg) => onNotify('error', msg),
  });

  const extractedDeadlines = useMemo(() => {
    return documents.flatMap((d) =>
      (d.extractedDeadlines || []).map((dl) => ({ ...dl, docId: d.documentId, fileName: d.fileName }))
    );
  }, [documents]);

  const gradingItems = useMemo(() => {
    return documents.flatMap((d) =>
      (d.gradingBreakdown || []).map((g) => ({ ...g, fileName: d.fileName }))
    );
  }, [documents]);

  const allConcepts = useMemo(() => {
    return Array.from(new Set(documents.flatMap((d) => d.keyConcepts || [])));
  }, [documents]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await onUploadDocument(file, course, uploadCategory);
      onNotify('success', `Analysed and saved ${file.name}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const submitQuickAsk = async (rawQuestion: string, options?: { fromVoice?: boolean }) => {
    const question = rawQuestion.trim();
    if (!question || qaBusy) return;
    setQaInput('');
    setQaMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', text: question }]);
    setQaBusy(true);
    try {
      const res = await apiPostJson<{
        answer: string;
        citations: string[];
        isFromCourseDocs: boolean;
      }>('/api/ai/assistant', {
        courseName: course.courseName,
        courseCode: course.courseCode,
        level: 'intermediate',
        mode: 'qa',
        message: question,
        history: qaMessages.map((m) => ({ role: m.role, content: m.text })),
        courseDocuments: documents.map((d) => ({
          fileName: d.fileName,
          summary: d.summary,
          extractedContent: d.extractedContent,
        })),
      });
      const replyId = `a-${Date.now()}`;
      setQaMessages((prev) => [
        ...prev,
        {
          id: replyId,
          role: 'assistant',
          text: res.answer,
          citations: res.citations,
          fromDocs: res.isFromCourseDocs,
        },
      ]);
      if ((options?.fromVoice || voice.autoSpeak) && res.answer.trim()) {
        void voice.speakMessage(replyId, res.answer);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setQaBusy(false);
    }
  };

  const submitQuickAskRef = useRef(submitQuickAsk);
  useEffect(() => {
    submitQuickAskRef.current = submitQuickAsk;
  });

  const handleQuickAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitQuickAsk(qaInput);
  };

  const handleCourseVoiceToggle = () => {
    if (voice.isRecording) {
      voice.stopRecording();
      return;
    }
    const hadDraftText = Boolean(qaInput.trim());
    void voice.startRecording((transcript) => {
      if (hadDraftText) {
        setQaInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
      } else {
        void submitQuickAskRef.current(transcript, { fromVoice: true });
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Courses
          </button>
          <div className="flex items-center gap-2.5">
            <span
              className="w-3 h-3 rounded-xs shrink-0"
              style={{ backgroundColor: course.color || '#312e81' }}
            />
            <h1 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
              {course.courseCode} — {course.courseName}
            </h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {[course.instructor || 'Instructor unset', course.semester, course.academicYear, `${course.credits} credits`]
              .join(' · ')}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onEditCourse}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Edit Details
          </button>
          <button
            type="button"
            onClick={onOpenNewAssignment}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white whitespace-nowrap"
          >
            Add Assignment
          </button>
        </div>
      </div>

      {/* Workspace Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg overflow-x-auto">
        {(
          [
            ['overview', 'Course Overview'],
            ['documents', `Uploaded Documents (${documents.length})`],
            ['assignments', `Assignments & Deadlines (${assignments.length})`],
            ['materials', 'Study Materials'],
            ['assistant', 'AI Course Assistant'],
          ] as Array<[WorkspaceTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              tab === id
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Course Description
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                {course.description || 'No description added yet. Upload a course outline or edit course details.'}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Grading Breakdown (Extracted from Course Documents)
                </h2>
              </div>
              {gradingItems.length === 0 ? (
                <div className="p-5 text-xs text-slate-500 dark:text-slate-400">
                  Upload a course syllabus or marking rubric to extract the verified grading breakdown.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {gradingItems.map((g, i) => (
                    <div key={`${g.item}-${i}`} className="px-5 py-3 flex items-start justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{g.item}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {g.details} · Source: {g.fileName}
                        </p>
                      </div>
                      <span className="text-sm font-mono font-semibold tabular-nums text-indigo-700 dark:text-indigo-300 shrink-0">
                        {g.percentage}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Important Deadlines from Documents
                </h2>
              </div>
              {extractedDeadlines.length === 0 ? (
                <div className="p-5 text-xs text-slate-500 dark:text-slate-400">
                  No deadlines extracted from uploaded files yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {extractedDeadlines.map((dl, idx) => (
                    <div key={`${dl.title}-${idx}`} className="px-5 py-3 space-y-1.5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{dl.title}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {dl.date} · {dl.type} · {dl.fileName}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onConfirmDeadlineToCalendar(course.courseId, dl.docId, {
                              title: dl.title,
                              date: dl.date,
                              type: dl.type,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          Add to Calendar
                        </button>
                      </div>
                      {dl.sourceExcerpt && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                          “{dl.sourceExcerpt}”
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'documents' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Upload Course Material
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Supports PDF, DOCX, PPTX, TXT, and images of handwritten lecture notes.
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <select
                value={uploadCategory}
                onChange={(e) => setUploadCategory(e.target.value as DocCategory)}
                aria-label="Document category"
                className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
              >
                <option value="outline">Course Outline / Syllabus</option>
                <option value="slides">Lecture Slides</option>
                <option value="assignment">Assignment Instructions</option>
                <option value="rubric">Marking Rubric</option>
                <option value="notes">Study Notes / Handwritten</option>
                <option value="other">Other Material</option>
              </select>
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white cursor-pointer whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                {uploading ? 'Analysing...' : 'Select File'}
                <input
                  type="file"
                  disabled={uploading}
                  accept=".pdf,.docx,.pptx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {documents.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No documents uploaded for {course.courseCode} yet.
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
              {documents.map((doc) => (
                <div key={doc.documentId} className="p-5 space-y-2">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {doc.fileName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {doc.docCategory} · {(doc.fileSize / 1024).toFixed(0)} KB · {doc.extractedDeadlines.length} deadlines extracted
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        apiOpenStoredDocument(doc.storagePath, doc.fileName).catch((err) =>
                          onNotify('error', err instanceof Error ? err.message : 'Download failed.')
                        )
                      }
                      className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                    >
                      Download
                    </button>
                  </div>
                  {doc.summary && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pl-7">
                      {doc.summary}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'assignments' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Course Assignments
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('assignments')}
              className="text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:underline"
            >
              Manage in Assignments View
            </button>
          </div>
          {assignments.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No assignments logged for {course.courseCode} yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {assignments.map((a) => (
                <div key={a.assignmentId} className="px-5 py-3.5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <CheckSquare className="w-4 h-4 text-slate-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {a.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        Due {a.dueDate} · {a.priority} · {a.status.replace('_', ' ')}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {a.estimatedHours}h
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'materials' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Extracted Key Concepts & Study Topics
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:underline"
            >
              Generate Flashcards / Practice Quiz
            </button>
          </div>
          {allConcepts.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Upload lecture slides or study notes to automatically index key topics here.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {allConcepts.map((concept) => (
                <div
                  key={concept}
                  className="px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  {concept}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'assistant' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {course.courseCode} Course Assistant
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => voice.setAutoSpeak(!voice.autoSpeak)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                  voice.autoSpeak
                    ? 'border-indigo-600 bg-indigo-900/10 text-indigo-900 dark:bg-indigo-500/20 dark:text-indigo-200'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {voice.autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                {voice.autoSpeak ? 'Auto-speak On' : 'Auto-speak Off'}
              </button>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Scoped to {documents.length} uploaded document{documents.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>

          <div className="p-5 space-y-4 min-h-[260px] max-h-[420px] overflow-y-auto">
            {qaMessages.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ask any question about {course.courseCode} by typing or using the microphone. Answers prioritise your uploaded documents for this course and explicitly indicate when information is not in your files.
              </p>
            ) : (
              qaMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`p-3.5 rounded-lg text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-indigo-900/10 dark:bg-indigo-500/15 text-slate-900 dark:text-slate-100 ml-8'
                      : 'bg-slate-50 dark:bg-slate-800/60 text-slate-800 dark:text-slate-200 mr-8 space-y-2'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                  {msg.role === 'assistant' && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {msg.fromDocs ? 'Grounded in uploaded course materials' : 'General explanation (not found in uploaded docs)'}
                        {msg.citations && msg.citations.length > 0 ? ` · Sources: ${msg.citations.join(', ')}` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => voice.speakMessage(msg.id, msg.text)}
                        disabled={voice.loadingAudioId === msg.id}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70 disabled:opacity-60 shrink-0"
                      >
                        {voice.loadingAudioId === msg.id ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" />
                            Loading
                          </>
                        ) : voice.playingMessageId === msg.id ? (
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
            {qaBusy && <p className="text-xs text-slate-500">Thinking...</p>}
          </div>

          {(voice.isRecording || voice.isTranscribing) && (
            <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between text-xs">
              {voice.isRecording ? (
                <>
                  <span className="inline-flex items-center gap-2 font-medium text-rose-700 dark:text-rose-400">
                    <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse" />
                    Recording... {Math.floor(voice.recordingSeconds / 60)}:
                    {(voice.recordingSeconds % 60).toString().padStart(2, '0')}
                  </span>
                  <button
                    type="button"
                    onClick={voice.stopRecording}
                    className="text-xs font-medium text-rose-700 dark:text-rose-300 hover:underline"
                  >
                    Stop &amp; Transcribe
                  </button>
                </>
              ) : (
                <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
                  Transcribing your question...
                </span>
              )}
            </div>
          )}

          <form
            onSubmit={handleQuickAsk}
            className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={handleCourseVoiceToggle}
              disabled={qaBusy || voice.isTranscribing}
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
              value={qaInput}
              onChange={(e) => setQaInput(e.target.value)}
              placeholder={
                voice.isRecording
                  ? 'Listening... tap Stop when finished speaking'
                  : `Ask about ${course.courseCode} lectures, concepts, or requirements...`
              }
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={qaBusy || voice.isRecording || voice.isTranscribing || !qaInput.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              Ask
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
