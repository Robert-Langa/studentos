import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  Download,
  FileText,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  CalendarEvent,
  Course,
  CourseDocument,
  DocCategory,
} from '../types/studentos';
import { apiOpenStoredDocument } from '../lib/apiClient';
import { ConfirmDialog } from './Toast';

export function DocumentsView({
  courses,
  documents,
  onUploadDocument,
  onDeleteDocument,
  onConfirmDeadlineToCalendar,
  onNotify,
}: {
  courses: Course[];
  documents: CourseDocument[];
  onUploadDocument: (file: File, course: Course, category: DocCategory) => Promise<void>;
  onDeleteDocument: (doc: CourseDocument) => Promise<void>;
  onConfirmDeadlineToCalendar: (
    courseId: string,
    sourceDocumentId: string,
    deadline: { title: string; date: string; type: CalendarEvent['eventType'] }
  ) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');
  const [uploadCourseId, setUploadCourseId] = useState<string>(courses[0]?.courseId || '');
  const [uploadCategory, setUploadCategory] = useState<DocCategory>('outline');
  const [uploading, setUploading] = useState(false);
  const [activeDocId, setActiveDocId] = useState<string | null>(documents[0]?.documentId || null);
  const [showRawText, setShowRawText] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CourseDocument | null>(null);

  const effectiveUploadCourseId =
    uploadCourseId && courses.some((c) => c.courseId === uploadCourseId)
      ? uploadCourseId
      : courses[0]?.courseId || '';

  const filteredDocs = useMemo(() => {
    if (selectedCourseId === 'all') return documents;
    return documents.filter((d) => d.courseId === selectedCourseId);
  }, [documents, selectedCourseId]);

  const activeDoc =
    filteredDocs.find((d) => d.documentId === activeDocId) || filteredDocs[0] || null;

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const course = courses.find((c) => c.courseId === effectiveUploadCourseId);
    if (!course) {
      onNotify('error', 'Please create a course first before uploading documents.');
      e.target.value = '';
      return;
    }
    setUploading(true);
    try {
      await onUploadDocument(file, course, uploadCategory);
      onNotify('success', `Processed ${file.name} with Gemini Document Intelligence.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Document processing failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
            Document Intelligence
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Upload syllabi, slides, assignment briefs, or handwritten notes to extract verified summaries, deadlines, and rubrics.
          </p>
        </div>
      </div>

      {/* Upload Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        {courses.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Create at least one course in <strong>My Courses</strong> before uploading academic documents so files stay strictly organised by subject.
          </p>
        ) : (
          <div className="flex flex-col md:flex-row md:items-end gap-4">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Target Course
              </label>
              <select
                value={effectiveUploadCourseId}
                onChange={(e) => setUploadCourseId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {courses.map((c) => (
                  <option key={c.courseId} value={c.courseId}>
                    {c.courseCode} — {c.courseName}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Document Type
              </label>
              <select
                value={uploadCategory}
                onChange={(e) => setUploadCategory(e.target.value as DocCategory)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="outline">Course Outline / Syllabus</option>
                <option value="slides">PowerPoint / Lecture Slides</option>
                <option value="assignment">Assignment Instructions</option>
                <option value="rubric">Marking Rubric</option>
                <option value="notes">Lecture Notes / Handwritten Image</option>
                <option value="other">Other Study Material</option>
              </select>
            </div>

            <div>
              <label className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white cursor-pointer transition-colors whitespace-nowrap">
                <Upload className="w-4 h-4" />
                {uploading ? 'Analysing Document...' : 'Upload & Analyse'}
                <input
                  type="file"
                  disabled={uploading}
                  accept=".pdf,.docx,.pptx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp"
                  onChange={handleUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Filter & Document Split */}
      {documents.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
          <FileText className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No uploaded documents yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Upload a PDF syllabus, Word brief, PowerPoint deck, or photo of handwritten lecture notes to inspect extracted dates, grading weights, and summaries.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Document List */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="p-3 border-b border-slate-200 dark:border-slate-800">
              <select
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                aria-label="Filter documents by course"
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200"
              >
                <option value="all">All Courses ({documents.length})</option>
                {courses.map((c) => (
                  <option key={c.courseId} value={c.courseId}>
                    {c.courseCode} ({documents.filter((d) => d.courseId === c.courseId).length})
                  </option>
                ))}
              </select>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[600px] overflow-y-auto">
              {filteredDocs.map((doc) => {
                const crs = courses.find((c) => c.courseId === doc.courseId);
                const selected = activeDoc?.documentId === doc.documentId;
                return (
                  <button
                    key={doc.documentId}
                    type="button"
                    onClick={() => {
                      setActiveDocId(doc.documentId);
                      setShowRawText(false);
                    }}
                    className={`w-full px-4 py-3 text-left transition-colors ${
                      selected
                        ? 'bg-indigo-900/10 dark:bg-indigo-500/15'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {doc.fileName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {crs?.courseCode || 'Course'} · {doc.docCategory} · {(doc.fileSize / 1024).toFixed(0)} KB
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Document Intelligence Inspector */}
          {activeDoc && (
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="min-w-0">
                  <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100 break-words">
                    {activeDoc.fileName}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    {courses.find((c) => c.courseId === activeDoc.courseId)?.courseCode || 'Course'} ·{' '}
                    {activeDoc.docCategory} · {(activeDoc.fileSize / 1024).toFixed(0)} KB
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowRawText((v) => !v)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    {showRawText ? 'View Intelligence' : 'View Extracted Text'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      apiOpenStoredDocument(activeDoc.storagePath, activeDoc.fileName).catch((err) =>
                        onNotify('error', err instanceof Error ? err.message : 'Download failed.')
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    File
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(activeDoc)}
                    aria-label="Delete document"
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {showRawText ? (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Extracted Text / Transcription
                  </h3>
                  <pre className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-pre-wrap max-h-[480px] overflow-y-auto leading-relaxed">
                    {activeDoc.extractedContent || 'No text content extracted.'}
                  </pre>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Summary */}
                  <div className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Summary</h3>
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                      {activeDoc.summary || 'No summary generated.'}
                    </p>
                  </div>

                  {/* Extracted Deadlines */}
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Extracted Dates & Deadlines
                    </h3>
                    {activeDoc.extractedDeadlines.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No explicit exam dates or assignment deadlines were found in this document.
                      </p>
                    ) : (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                        {activeDoc.extractedDeadlines.map((dl, i) => (
                          <div key={i} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="space-y-1">
                              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                                {dl.title}
                              </p>
                              <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {dl.date} · {dl.type} · {dl.confidence}
                              </p>
                              {dl.sourceExcerpt && (
                                <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                                  Reference: “{dl.sourceExcerpt}”
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onConfirmDeadlineToCalendar(activeDoc.courseId, activeDoc.documentId, {
                                  title: dl.title,
                                  date: dl.date,
                                  type: dl.type,
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                            >
                              <CalendarPlus className="w-3.5 h-3.5" />
                              Confirm & Add to Calendar
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Grading Breakdown */}
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Grading Breakdown
                    </h3>
                    {activeDoc.gradingBreakdown.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No grading percentages or assessment weights found in this document.
                      </p>
                    ) : (
                      <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                        {activeDoc.gradingBreakdown.map((g, i) => (
                          <div key={i} className="p-3.5 flex items-start justify-between gap-4">
                            <div>
                              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{g.item}</p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">{g.details}</p>
                              {g.sourceExcerpt && (
                                <p className="text-xs text-slate-400 italic mt-0.5">“{g.sourceExcerpt}”</p>
                              )}
                            </div>
                            <span className="text-sm font-mono font-semibold tabular-nums text-indigo-700 dark:text-indigo-300 shrink-0">
                              {g.percentage}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Key Concepts & Requirements */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Key Concepts
                      </h3>
                      {activeDoc.keyConcepts.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">None listed.</p>
                      ) : (
                        <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                          {activeDoc.keyConcepts.map((k, i) => (
                            <li key={i}>{k}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Identified Requirements
                      </h3>
                      {activeDoc.requirements.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          No explicit submission requirements found.
                        </p>
                      ) : (
                        <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                          {activeDoc.requirements.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  {/* Missing / Unclear */}
                  {activeDoc.missingOrUnclear.length > 0 && (
                    <div className="p-4 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 space-y-1.5">
                      <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        Information Not Found or Unclear in This Document
                      </div>
                      <ul className="space-y-1 text-xs text-amber-900/90 dark:text-amber-200/90 list-disc pl-5">
                        {activeDoc.missingOrUnclear.map((m, i) => (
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

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.fileName || 'document'}?`}
        description="This removes the uploaded file and its extracted intelligence from your workspace."
        confirmLabel="Delete Document"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await onDeleteDocument(deleteTarget);
            onNotify('success', 'Document deleted.');
            setDeleteTarget(null);
          } catch (err) {
            onNotify('error', err instanceof Error ? err.message : 'Could not delete document.');
          }
        }}
      />
    </div>
  );
}
