export type ThemeMode = 'light' | 'dark';

export type NavSection =
  | 'dashboard'
  | 'courses'
  | 'assignments'
  | 'calendar'
  | 'assistant'
  | 'planner'
  | 'analytics'
  | 'documents'
  | 'settings';

export interface UserProfile {
  userId: string;
  name: string;
  email: string;
  institution: string;
  programme: string;
  semester: string;
  academicYear: string;
  weeklyStudyHoursTarget: number;
  themePreference: ThemeMode;
  onboardingCompleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Course {
  courseId: string;
  userId: string;
  courseName: string;
  courseCode: string;
  description: string;
  instructor: string;
  semester: string;
  academicYear: string;
  color: string;
  credits: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DocCategory = 'outline' | 'slides' | 'assignment' | 'notes' | 'rubric' | 'other';

export interface ExtractedDeadline {
  title: string;
  date: string;
  type: 'assignment' | 'exam' | 'quiz' | 'milestone';
  sourceExcerpt: string;
  confidence: string;
}

export interface GradingItem {
  item: string;
  percentage: string;
  details: string;
  sourceExcerpt: string;
}

export interface CourseDocument {
  documentId: string;
  userId: string;
  courseId: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  storagePath: string;
  docCategory: DocCategory;
  processingStatus: 'pending' | 'completed' | 'failed';
  extractedContent: string;
  summary: string;
  keyConcepts: string[];
  extractedDeadlines: ExtractedDeadline[];
  gradingBreakdown: GradingItem[];
  requirements: string[];
  missingOrUnclear: string[];
  uploadedAt?: unknown;
  updatedAt?: unknown;
}

export type AssignmentPriority = 'low' | 'medium' | 'high' | 'urgent';
export type AssignmentStatus = 'not_started' | 'in_progress' | 'completed';

export interface AssignmentSubtask {
  id: string;
  title: string;
  estimatedMinutes: number;
  completed: boolean;
}

export interface Assignment {
  assignmentId: string;
  userId: string;
  courseId: string;
  title: string;
  description: string;
  instructions: string;
  dueDate: string;
  priority: AssignmentPriority;
  status: AssignmentStatus;
  estimatedHours: number;
  attachedDocumentIds: string[];
  deliverables: string[];
  subtasks: AssignmentSubtask[];
  rubricExplanation: string;
  workPlan: string;
  missingInfo: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CalendarEventType = 'assignment' | 'exam' | 'quiz' | 'milestone' | 'study_session';

export interface CalendarEvent {
  eventId: string;
  userId: string;
  courseId: string;
  title: string;
  eventType: CalendarEventType;
  startDate: string;
  endDate: string;
  priority: 'low' | 'medium' | 'high';
  completed: boolean;
  notes: string;
  sourceDocumentId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DayOfWeek =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

export type SessionType = 'study' | 'revision' | 'break' | 'exam_prep';
export type SessionStatus = 'scheduled' | 'completed' | 'skipped';

export interface StudySession {
  sessionId: string;
  userId: string;
  courseId: string;
  topic: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  duration: number;
  sessionType: SessionType;
  status: SessionStatus;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';

export interface AssessmentQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  selectedIndex: number;
  explanation: string;
  topicTag: string;
  sourceRef: string;
}

export interface Assessment {
  assessmentId: string;
  userId: string;
  courseId: string;
  topic: string;
  difficulty: DifficultyLevel;
  questions: AssessmentQuestion[];
  score: number;
  correctCount: number;
  totalCount: number;
  weakTopics: string[];
  recommendedRevision: string[];
  completedAt?: unknown;
  createdAt?: unknown;
}

export interface AssistantMessage {
  messageId: string;
  userId: string;
  courseId: string;
  role: 'user' | 'assistant';
  level: DifficultyLevel;
  content: string;
  citations: string[];
  isFromCourseDocs: boolean;
  createdAt?: unknown;
}

export interface ActivityLog {
  activityId: string;
  userId: string;
  courseId: string;
  type: string;
  title: string;
  detail: string;
  createdAt?: unknown;
}

export interface FlashcardItem {
  front: string;
  back: string;
  sourceRef: string;
}
