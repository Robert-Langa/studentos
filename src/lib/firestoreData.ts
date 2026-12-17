import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { Unsubscribe } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  ActivityLog,
  Assessment,
  Assignment,
  AssignmentSubtask,
  AssistantMessage,
  CalendarEvent,
  Course,
  CourseDocument,
  StudySession,
  UserProfile,
} from '../types/studentos';

export function makeEntityId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clampStr(val: string | undefined, max: number): string {
  return String(val ?? '').slice(0, max);
}

function requireValidDocId(val: unknown, label: string): string {
  if (typeof val !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(val.trim())) {
    throw new Error(`Invalid or missing ${label}. Please refresh and try again.`);
  }
  return val.trim();
}

// --- User Profile ---
export async function fetchUserProfile(userId: string): Promise<UserProfile | null> {
  const safeUserId = requireValidDocId(userId, 'userId');
  const path = `users/${safeUserId}`;
  try {
    const snap = await getDoc(doc(db, 'users', safeUserId));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeUserProfile(
  userId: string,
  onData: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const safeUserId = requireValidDocId(userId, 'userId');
  const path = `users/${safeUserId}`;
  return onSnapshot(
    doc(db, 'users', safeUserId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserProfile) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
      }
    }
  );
}

export async function createUserProfile(
  userId: string,
  input: Omit<UserProfile, 'userId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const safeUserId = requireValidDocId(userId, 'userId');
  const path = `users/${safeUserId}`;
  try {
    await setDoc(doc(db, 'users', safeUserId), {
      userId: safeUserId,
      name: clampStr(input.name || 'Student', 120) || 'Student',
      email: clampStr(input.email, 254),
      institution: clampStr(input.institution, 180),
      programme: clampStr(input.programme, 180),
      semester: clampStr(input.semester, 80),
      academicYear: clampStr(input.academicYear, 40),
      weeklyStudyHoursTarget: Math.max(1, Math.min(100, Number(input.weeklyStudyHoursTarget) || 15)),
      themePreference: input.themePreference === 'dark' ? 'dark' : 'light',
      onboardingCompleted: Boolean(input.onboardingCompleted),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserProfile(
  userId: string,
  patch: Partial<
    Pick<
      UserProfile,
      | 'name'
      | 'institution'
      | 'programme'
      | 'semester'
      | 'academicYear'
      | 'weeklyStudyHoursTarget'
      | 'onboardingCompleted'
      | 'themePreference'
    >
  >
): Promise<void> {
  const safeUserId = requireValidDocId(userId, 'userId');
  const path = `users/${safeUserId}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.name !== undefined) clean.name = clampStr(patch.name, 120) || 'Student';
    if (patch.institution !== undefined) clean.institution = clampStr(patch.institution, 180);
    if (patch.programme !== undefined) clean.programme = clampStr(patch.programme, 180);
    if (patch.semester !== undefined) clean.semester = clampStr(patch.semester, 80);
    if (patch.academicYear !== undefined) clean.academicYear = clampStr(patch.academicYear, 40);
    if (patch.weeklyStudyHoursTarget !== undefined) {
      clean.weeklyStudyHoursTarget = Math.max(1, Math.min(100, Number(patch.weeklyStudyHoursTarget) || 15));
    }
    if (patch.onboardingCompleted !== undefined) clean.onboardingCompleted = Boolean(patch.onboardingCompleted);
    if (patch.themePreference !== undefined) {
      clean.themePreference = patch.themePreference === 'dark' ? 'dark' : 'light';
    }
    await updateDoc(doc(db, 'users', safeUserId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Real-time User-Scoped Subscriptions ---
export function subscribeUserCollection<T>(
  collectionName: string,
  userId: string,
  onData: (items: T[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, collectionName), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as T);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, collectionName);
      } catch (e) {
        if (onError && e instanceof Error) onError(e);
      }
    }
  );
}

// --- Courses ---
export async function createCourse(
  userId: string,
  input: Omit<Course, 'courseId' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const courseId = makeEntityId('crs');
  const path = `courses/${courseId}`;
  try {
    await setDoc(doc(db, 'courses', courseId), {
      courseId,
      userId,
      courseName: clampStr(input.courseName, 180),
      courseCode: clampStr(input.courseCode, 40),
      description: clampStr(input.description, 4000),
      instructor: clampStr(input.instructor, 140),
      semester: clampStr(input.semester || 'Fall 2026', 80),
      academicYear: clampStr(input.academicYear || '2026-2027', 40),
      color: clampStr(input.color || '#312e81', 32),
      credits: Math.max(0, Math.min(30, Number(input.credits) || 3)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(userId, courseId, 'course_created', `Enrolled in ${input.courseCode}`, input.courseName);
    return courseId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCourse(
  courseId: string,
  patch: Partial<
    Pick<Course, 'courseName' | 'courseCode' | 'description' | 'instructor' | 'semester' | 'academicYear' | 'color' | 'credits'>
  >
): Promise<void> {
  const safeCourseId = requireValidDocId(courseId, 'courseId');
  const path = `courses/${safeCourseId}`;
  try {
    await updateDoc(doc(db, 'courses', safeCourseId), {
      ...(patch.courseName !== undefined ? { courseName: clampStr(patch.courseName, 180) } : {}),
      ...(patch.courseCode !== undefined ? { courseCode: clampStr(patch.courseCode, 40) } : {}),
      ...(patch.description !== undefined ? { description: clampStr(patch.description, 4000) } : {}),
      ...(patch.instructor !== undefined ? { instructor: clampStr(patch.instructor, 140) } : {}),
      ...(patch.semester !== undefined ? { semester: clampStr(patch.semester, 80) } : {}),
      ...(patch.academicYear !== undefined ? { academicYear: clampStr(patch.academicYear, 40) } : {}),
      ...(patch.color !== undefined ? { color: clampStr(patch.color, 32) } : {}),
      ...(patch.credits !== undefined
        ? { credits: Math.max(0, Math.min(30, Number.isFinite(Number(patch.credits)) ? Number(patch.credits) : 3)) }
        : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCourse(courseId: string): Promise<void> {
  const safeCourseId = requireValidDocId(courseId, 'courseId');
  const path = `courses/${safeCourseId}`;
  try {
    await deleteDoc(doc(db, 'courses', safeCourseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Documents ---
export async function saveCourseDocument(
  userId: string,
  input: Omit<CourseDocument, 'userId' | 'uploadedAt' | 'updatedAt'>
): Promise<void> {
  const safeUserId = requireValidDocId(userId, 'userId');
  const safeCourseId = requireValidDocId(input?.courseId, 'courseId');
  const safeDocId =
    typeof input?.documentId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(input.documentId.trim())
      ? input.documentId.trim()
      : makeEntityId('doc');
  const path = `documents/${safeDocId}`;

  const validCategories = ['outline', 'slides', 'assignment', 'notes', 'rubric', 'other'];
  const validStatuses = ['pending', 'completed', 'failed'];
  const safeCategory = validCategories.includes(input?.docCategory) ? input.docCategory : 'other';
  const safeStatus = validStatuses.includes(input?.processingStatus) ? input.processingStatus : 'completed';
  const safeFileName = clampStr(input?.fileName || 'document', 255) || 'document';
  const safeFileType = clampStr(input?.fileType || 'application/octet-stream', 120) || 'application/octet-stream';
  const safeStoragePath = clampStr(input?.storagePath || `${safeUserId}/${safeDocId}`, 500) || `${safeUserId}/${safeDocId}`;

  const cleanStringList = (arr: unknown, maxItems: number, maxLen: number): string[] =>
    Array.isArray(arr)
      ? arr
          .map((item) => clampStr(typeof item === 'string' ? item : String(item ?? ''), maxLen).trim())
          .filter(Boolean)
          .slice(0, maxItems)
      : [];

  const cleanDeadlines = Array.isArray(input?.extractedDeadlines)
    ? input.extractedDeadlines
        .filter((d) => d && typeof d === 'object')
        .slice(0, 30)
        .map((d) => ({
          title: clampStr(d.title || 'Deadline', 160),
          date: clampStr(d.date || '', 64),
          type: (['assignment', 'exam', 'quiz', 'milestone'].includes(d.type) ? d.type : 'assignment') as
            | 'assignment'
            | 'exam'
            | 'quiz'
            | 'milestone',
          sourceExcerpt: clampStr(d.sourceExcerpt || '', 400),
          confidence: clampStr(d.confidence || 'Explicit in document', 60),
        }))
    : [];

  const cleanGrading = Array.isArray(input?.gradingBreakdown)
    ? input.gradingBreakdown
        .filter((g) => g && typeof g === 'object')
        .slice(0, 20)
        .map((g) => ({
          item: clampStr(g.item || 'Assessment', 160),
          percentage: clampStr(g.percentage || '', 40),
          details: clampStr(g.details || '', 400),
          sourceExcerpt: clampStr(g.sourceExcerpt || '', 400),
        }))
    : [];

  try {
    await setDoc(doc(db, 'documents', safeDocId), {
      documentId: safeDocId,
      userId: safeUserId,
      courseId: safeCourseId,
      fileName: safeFileName,
      fileType: safeFileType,
      fileSize: Math.max(0, Math.min(52428800, Number(input?.fileSize) || 0)),
      storagePath: safeStoragePath,
      docCategory: safeCategory,
      processingStatus: safeStatus,
      extractedContent: clampStr(input?.extractedContent, 95000),
      summary: clampStr(input?.summary, 14000),
      keyConcepts: cleanStringList(input?.keyConcepts, 30, 240),
      extractedDeadlines: cleanDeadlines,
      gradingBreakdown: cleanGrading,
      requirements: cleanStringList(input?.requirements, 30, 500),
      missingOrUnclear: cleanStringList(input?.missingOrUnclear, 20, 500),
      uploadedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(safeUserId, safeCourseId, 'document_uploaded', `Uploaded ${safeFileName}`, safeCategory);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCourseDocument(documentId: string): Promise<void> {
  const safeDocId = requireValidDocId(documentId, 'documentId');
  const path = `documents/${safeDocId}`;
  try {
    await deleteDoc(doc(db, 'documents', safeDocId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Assignments ---
export async function createAssignment(
  userId: string,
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
  > & {
    deliverables?: string[];
    subtasks?: AssignmentSubtask[];
    rubricExplanation?: string;
    workPlan?: string;
    missingInfo?: string[];
  }
): Promise<string> {
  const assignmentId = makeEntityId('asg');
  const path = `assignments/${assignmentId}`;
  try {
    await setDoc(doc(db, 'assignments', assignmentId), {
      assignmentId,
      userId,
      courseId: input.courseId,
      title: clampStr(input.title, 200),
      description: clampStr(input.description, 4000),
      instructions: clampStr(input.instructions, 20000),
      dueDate: clampStr(input.dueDate, 64),
      priority: input.priority,
      status: input.status,
      estimatedHours: Math.max(0, Math.min(500, Number(input.estimatedHours) || 2)),
      attachedDocumentIds: (input.attachedDocumentIds || []).slice(0, 10),
      deliverables: (input.deliverables || []).slice(0, 25),
      subtasks: (input.subtasks || []).slice(0, 30),
      rubricExplanation: clampStr(input.rubricExplanation || '', 10000),
      workPlan: clampStr(input.workPlan || '', 10000),
      missingInfo: (input.missingInfo || []).slice(0, 20),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(userId, input.courseId, 'assignment_created', `Added assignment: ${input.title}`, `Due ${input.dueDate}`);
    return assignmentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAssignmentDetails(
  assignmentId: string,
  patch: Pick<
    Assignment,
    'courseId' | 'title' | 'description' | 'instructions' | 'dueDate' | 'priority' | 'estimatedHours' | 'attachedDocumentIds'
  >
): Promise<void> {
  const safeId = requireValidDocId(assignmentId, 'assignmentId');
  const safeCourseId = requireValidDocId(patch.courseId, 'courseId');
  const path = `assignments/${safeId}`;
  try {
    await updateDoc(doc(db, 'assignments', safeId), {
      courseId: safeCourseId,
      title: clampStr(patch.title, 200),
      description: clampStr(patch.description, 4000),
      instructions: clampStr(patch.instructions, 20000),
      dueDate: clampStr(patch.dueDate, 64),
      priority: patch.priority,
      estimatedHours: Math.max(0, Math.min(500, Number(patch.estimatedHours) || 2)),
      attachedDocumentIds: (patch.attachedDocumentIds || []).slice(0, 10),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAssignmentStatus(
  userId: string,
  assignment: Assignment,
  status: Assignment['status']
): Promise<void> {
  const safeId = requireValidDocId(assignment?.assignmentId, 'assignmentId');
  const path = `assignments/${safeId}`;
  try {
    await updateDoc(doc(db, 'assignments', safeId), {
      status,
      updatedAt: serverTimestamp(),
    });
    if (status === 'completed') {
      await logActivity(userId, assignment.courseId, 'assignment_completed', `Completed ${assignment.title}`, 'Marked assignment complete');
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAssignmentSubtasks(
  assignmentId: string,
  subtasks: AssignmentSubtask[]
): Promise<void> {
  const safeId = requireValidDocId(assignmentId, 'assignmentId');
  const path = `assignments/${safeId}`;
  try {
    await updateDoc(doc(db, 'assignments', safeId), {
      subtasks: subtasks.slice(0, 30),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveAssignmentBreakdown(
  assignmentId: string,
  breakdown: {
    deliverables: string[];
    subtasks: AssignmentSubtask[];
    rubricExplanation: string;
    workPlan: string;
    missingInfo: string[];
  }
): Promise<void> {
  const safeId = requireValidDocId(assignmentId, 'assignmentId');
  const path = `assignments/${safeId}`;
  try {
    await updateDoc(doc(db, 'assignments', safeId), {
      deliverables: breakdown.deliverables.slice(0, 25),
      subtasks: breakdown.subtasks.slice(0, 30),
      rubricExplanation: clampStr(breakdown.rubricExplanation, 10000),
      workPlan: clampStr(breakdown.workPlan, 10000),
      missingInfo: breakdown.missingInfo.slice(0, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAssignment(assignmentId: string): Promise<void> {
  const safeId = requireValidDocId(assignmentId, 'assignmentId');
  const path = `assignments/${safeId}`;
  try {
    await deleteDoc(doc(db, 'assignments', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Calendar Events ---
export async function createCalendarEvent(
  userId: string,
  input: Omit<CalendarEvent, 'eventId' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const eventId = makeEntityId('evt');
  const path = `calendarEvents/${eventId}`;
  try {
    await setDoc(doc(db, 'calendarEvents', eventId), {
      eventId,
      userId,
      courseId: input.courseId || 'general',
      title: clampStr(input.title, 200),
      eventType: input.eventType,
      startDate: clampStr(input.startDate, 64),
      endDate: clampStr(input.endDate || input.startDate, 64),
      priority: input.priority,
      completed: Boolean(input.completed),
      notes: clampStr(input.notes, 2000),
      sourceDocumentId: clampStr(input.sourceDocumentId, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(userId, input.courseId || 'general', 'event_added', `Scheduled ${input.title}`, input.startDate);
    return eventId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCalendarEventCompleted(eventId: string, completed: boolean): Promise<void> {
  const safeId = requireValidDocId(eventId, 'eventId');
  const path = `calendarEvents/${safeId}`;
  try {
    await updateDoc(doc(db, 'calendarEvents', safeId), {
      completed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCalendarEvent(eventId: string): Promise<void> {
  const safeId = requireValidDocId(eventId, 'eventId');
  const path = `calendarEvents/${safeId}`;
  try {
    await deleteDoc(doc(db, 'calendarEvents', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Study Sessions ---
export async function createStudySession(
  userId: string,
  input: Omit<StudySession, 'sessionId' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const sessionId = makeEntityId('ses');
  const path = `studySessions/${sessionId}`;
  try {
    await setDoc(doc(db, 'studySessions', sessionId), {
      sessionId,
      userId,
      courseId: input.courseId || 'general',
      topic: clampStr(input.topic, 240),
      dayOfWeek: input.dayOfWeek,
      startTime: clampStr(input.startTime, 64),
      duration: Math.max(5, Math.min(600, Number(input.duration) || 45)),
      sessionType: input.sessionType,
      status: input.status,
      notes: clampStr(input.notes, 1500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return sessionId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStudySessionStatus(sessionId: string, status: StudySession['status']): Promise<void> {
  const safeId = requireValidDocId(sessionId, 'sessionId');
  const path = `studySessions/${safeId}`;
  try {
    await updateDoc(doc(db, 'studySessions', safeId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateStudySessionDetails(
  sessionId: string,
  patch: Pick<StudySession, 'courseId' | 'topic' | 'dayOfWeek' | 'startTime' | 'duration' | 'sessionType' | 'notes'>
): Promise<void> {
  const safeId = requireValidDocId(sessionId, 'sessionId');
  const path = `studySessions/${safeId}`;
  try {
    await updateDoc(doc(db, 'studySessions', safeId), {
      courseId: patch.courseId || 'general',
      topic: clampStr(patch.topic, 240),
      dayOfWeek: patch.dayOfWeek,
      startTime: clampStr(patch.startTime, 64),
      duration: Math.max(5, Math.min(600, Number(patch.duration) || 45)),
      sessionType: patch.sessionType,
      notes: clampStr(patch.notes, 1500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteStudySession(sessionId: string): Promise<void> {
  const safeId = requireValidDocId(sessionId, 'sessionId');
  const path = `studySessions/${safeId}`;
  try {
    await deleteDoc(doc(db, 'studySessions', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Assessments ---
export async function saveAssessment(
  userId: string,
  input: Omit<Assessment, 'assessmentId' | 'userId' | 'completedAt' | 'createdAt'>
): Promise<string> {
  const assessmentId = makeEntityId('asm');
  const path = `assessments/${assessmentId}`;
  try {
    await setDoc(doc(db, 'assessments', assessmentId), {
      assessmentId,
      userId,
      courseId: input.courseId,
      topic: clampStr(input.topic, 200),
      difficulty: input.difficulty,
      questions: input.questions.slice(0, 20),
      score: Math.max(0, Math.min(100, Number(input.score) || 0)),
      correctCount: Math.max(0, Number(input.correctCount) || 0),
      totalCount: Math.max(1, Number(input.totalCount) || 1),
      weakTopics: (input.weakTopics || []).slice(0, 15),
      recommendedRevision: (input.recommendedRevision || []).slice(0, 15),
      completedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    });
    await logActivity(
      userId,
      input.courseId,
      'assessment_completed',
      `Practice test: ${input.topic}`,
      `Scored ${input.correctCount}/${input.totalCount} (${input.score}%)`
    );
    return assessmentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// --- Assistant Messages ---
export async function saveAssistantMessage(
  userId: string,
  input: Omit<AssistantMessage, 'messageId' | 'userId' | 'createdAt'>
): Promise<string> {
  const messageId = makeEntityId('msg');
  const path = `assistantMessages/${messageId}`;
  try {
    await setDoc(doc(db, 'assistantMessages', messageId), {
      messageId,
      userId,
      courseId: input.courseId || 'general',
      role: input.role,
      level: input.level,
      content: clampStr(input.content, 29500),
      citations: (input.citations || []).slice(0, 20),
      isFromCourseDocs: Boolean(input.isFromCourseDocs),
      createdAt: serverTimestamp(),
    });
    return messageId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteAssistantMessage(messageId: string): Promise<void> {
  const safeId = requireValidDocId(messageId, 'messageId');
  const path = `assistantMessages/${safeId}`;
  try {
    await deleteDoc(doc(db, 'assistantMessages', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Activity Logs ---
export async function logActivity(
  userId: string,
  courseId: string,
  type: string,
  title: string,
  detail: string
): Promise<void> {
  const activityId = makeEntityId('act');
  const path = `activityLogs/${activityId}`;
  try {
    await setDoc(doc(db, 'activityLogs', activityId), {
      activityId,
      userId,
      courseId: courseId || 'general',
      type: clampStr(type, 64),
      title: clampStr(title, 200),
      detail: clampStr(detail, 500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
