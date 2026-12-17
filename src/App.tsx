import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import { auth } from './lib/firebase';
import {
  createAssignment,
  createCalendarEvent,
  createCourse,
  createStudySession,
  createUserProfile,
  deleteAssignment,
  deleteCalendarEvent,
  deleteCourse,
  deleteCourseDocument,
  deleteStudySession,
  fetchUserProfile,
  saveAssessment,
  saveAssignmentBreakdown,
  saveAssistantMessage,
  saveCourseDocument,
  subscribeUserCollection,
  subscribeUserProfile,
  toggleCalendarEventCompleted,
  updateAssignmentDetails,
  updateAssignmentStatus,
  updateAssignmentSubtasks,
  updateCourse,
  updateStudySessionDetails,
  updateStudySessionStatus,
  updateUserProfile,
} from './lib/firestoreData';
import { apiDeleteUploadedFile, apiUploadDocument } from './lib/apiClient';
import type {
  ActivityLog,
  Assessment,
  Assignment,
  AssistantMessage,
  CalendarEvent,
  Course,
  CourseDocument,
  DocCategory,
  NavSection,
  StudySession,
  ThemeMode,
  UserProfile,
} from './types/studentos';
import { AuthView } from './components/AuthView';
import { OnboardingModal } from './components/OnboardingModal';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { ToastContainer } from './components/Toast';
import type { ToastItem } from './components/Toast';
import { DashboardView } from './components/DashboardView';
import { CoursesView } from './components/CoursesView';
import { DocumentsView } from './components/DocumentsView';
import { AssignmentsView } from './components/AssignmentsView';
import { CalendarView } from './components/CalendarView';
import { AssistantView } from './components/AssistantView';
import { PlannerView } from './components/PlannerView';
import { AnalyticsView } from './components/AnalyticsView';
import { SettingsView } from './components/SettingsView';

function sortByTimestampDesc<T extends { createdAt?: unknown; uploadedAt?: unknown }>(items: T[]): T[] {
  const getMs = (val: unknown): number => {
    if (!val) return 0;
    if (typeof val === 'object' && val !== null && 'toMillis' in val) {
      return (val as { toMillis: () => number }).toMillis();
    }
    return 0;
  };
  return [...items].sort((a, b) => {
    const tA = getMs(a.createdAt ?? a.uploadedAt);
    const tB = getMs(b.createdAt ?? b.uploadedAt);
    return tB - tA;
  });
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('studentos_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [assistantInitialTopic, setAssistantInitialTopic] = useState<string | undefined>(undefined);

  // Real-time Firestore collections
  const [courses, setCourses] = useState<Course[]>([]);
  const [documents, setDocuments] = useState<CourseDocument[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [studySessions, setStudySessions] = useState<StudySession[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [assistantMessages, setAssistantMessages] = useState<AssistantMessage[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  if (fatalError) {
    throw fatalError;
  }

  const notify = useCallback((type: ToastItem['type'], message: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, type === 'error' ? 7000 : 4500);
  }, []);

  // Sync theme to document root
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('studentos_theme', theme);
  }, [theme]);

  // Listen for Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setCourses([]);
        setDocuments([]);
        setAssignments([]);
        setCalendarEvents([]);
        setStudySessions([]);
        setAssessments([]);
        setAssistantMessages([]);
        setActivityLogs([]);
      }
    });
    return () => unsub();
  }, []);

  // Bootstrap profile & subscribe to Firestore when verified
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;

    const uid = firebaseUser.uid;
    let active = true;

    const ensureProfile = async () => {
      try {
        const existing = await fetchUserProfile(uid);
        if (!active) return;
        if (!existing) {
          await createUserProfile(uid, {
            name: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Student',
            email: firebaseUser.email || '',
            institution: '',
            programme: '',
            semester: 'Fall 2026',
            academicYear: '2026-2027',
            weeklyStudyHoursTarget: 18,
            themePreference: theme,
            onboardingCompleted: false,
          });
        }
      } catch (err) {
        if (err instanceof Error) setFatalError(err);
      }
    };

    void ensureProfile();

    const onSubErr = (err: Error) => {
      setFatalError(err);
    };

    const unsubs = [
      subscribeUserProfile(
        uid,
        (prof) => {
          setProfile(prof);
          if (prof?.themePreference && (prof.themePreference === 'light' || prof.themePreference === 'dark')) {
            setTheme(prof.themePreference);
          }
        },
        onSubErr
      ),
      subscribeUserCollection<Course>('courses', uid, (items) => setCourses(sortByTimestampDesc(items)), onSubErr),
      subscribeUserCollection<CourseDocument>('documents', uid, (items) => setDocuments(sortByTimestampDesc(items)), onSubErr),
      subscribeUserCollection<Assignment>('assignments', uid, (items) => setAssignments(sortByTimestampDesc(items)), onSubErr),
      subscribeUserCollection<CalendarEvent>('calendarEvents', uid, (items) => setCalendarEvents(sortByTimestampDesc(items)), onSubErr),
      subscribeUserCollection<StudySession>('studySessions', uid, (items) => setStudySessions(items), onSubErr),
      subscribeUserCollection<Assessment>('assessments', uid, (items) => setAssessments(sortByTimestampDesc(items).reverse()), onSubErr),
      subscribeUserCollection<AssistantMessage>(
        'assistantMessages',
        uid,
        (items) => setAssistantMessages(sortByTimestampDesc(items).reverse()),
        onSubErr
      ),
      subscribeUserCollection<ActivityLog>('activityLogs', uid, (items) => setActivityLogs(sortByTimestampDesc(items)), onSubErr),
    ];

    return () => {
      active = false;
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser]);

  const handleToggleTheme = async () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (firebaseUser && firebaseUser.emailVerified && profile) {
      try {
        await updateUserProfile(firebaseUser.uid, { themePreference: next });
      } catch {
        // Local theme already switched
      }
    }
  };

  const handleUploadDocument = async (file: File, course: Course, category: DocCategory) => {
    if (!firebaseUser) return;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('courseId', course.courseId);
    formData.append('courseName', course.courseName);
    formData.append('courseCode', course.courseCode);
    formData.append('docCategory', category);

    const analysis = await apiUploadDocument(formData);
    await saveCourseDocument(firebaseUser.uid, {
      documentId: analysis.documentId,
      courseId: course.courseId,
      fileName: analysis.fileName,
      fileType: analysis.fileType,
      fileSize: analysis.fileSize,
      storagePath: analysis.storagePath,
      docCategory: category,
      processingStatus: 'completed',
      extractedContent: analysis.extractedContent,
      summary: analysis.summary,
      keyConcepts: analysis.keyConcepts,
      extractedDeadlines: analysis.extractedDeadlines,
      gradingBreakdown: analysis.gradingBreakdown,
      requirements: analysis.requirements,
      missingOrUnclear: analysis.missingOrUnclear,
    });
  };

  const handleConfirmDeadlineToCalendar = async (
    courseId: string,
    sourceDocumentId: string,
    deadline: { title: string; date: string; type: CalendarEvent['eventType'] }
  ) => {
    if (!firebaseUser) return;
    const resolvedDate = /^\d{4}-\d{2}-\d{2}/.test(deadline.date)
      ? deadline.date.slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    const resolvedCourseId = courses.some((c) => c.courseId === courseId) ? courseId : 'general';

    await createCalendarEvent(firebaseUser.uid, {
      courseId: resolvedCourseId,
      title: deadline.title,
      eventType: deadline.type,
      startDate: resolvedDate,
      endDate: resolvedDate,
      priority: deadline.type === 'exam' ? 'high' : 'medium',
      completed: false,
      notes: `Confirmed from course document (${deadline.date})`,
      sourceDocumentId,
    });
    notify('success', `Added "${deadline.title}" to Academic Calendar.`);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-500">
        Loading StudentOS...
      </div>
    );
  }

  if (!firebaseUser || !firebaseUser.emailVerified) {
    return (
      <AuthView
        unverifiedUser={firebaseUser && !firebaseUser.emailVerified ? firebaseUser : null}
        onVerifiedRefresh={async () => {
          if (!auth.currentUser) return;
          await auth.currentUser.reload();
          if (auth.currentUser.emailVerified) {
            setFirebaseUser({ ...auth.currentUser } as User);
          } else {
            notify('info', 'Email is not verified yet. Please check your inbox and click the link.');
          }
        }}
      />
    );
  }

  const uid = firebaseUser.uid;
  const pendingAssignmentCount = assignments.filter((a) => a.status !== 'completed').length;

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        active={activeSection}
        onSelect={(section) => {
          setActiveSection(section);
          if (section !== 'courses') setSelectedCourseId(null);
        }}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        courseCount={courses.length}
        pendingAssignmentCount={pendingAssignmentCount}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeSection={activeSection}
          profile={profile}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onNavigate={setActiveSection}
          onSignOut={() => signOut(auth)}
          courses={courses}
          assignments={assignments}
          documents={documents}
          calendarEvents={calendarEvents}
          onSelectCourseFromSearch={(cid) => {
            setSelectedCourseId(cid);
            setActiveSection('courses');
          }}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardView
              profile={profile}
              courses={courses}
              assignments={assignments}
              calendarEvents={calendarEvents}
              documents={documents}
              studySessions={studySessions}
              activityLogs={activityLogs}
              onNavigate={setActiveSection}
              onOpenCourse={(cid) => {
                setSelectedCourseId(cid);
                setActiveSection('courses');
              }}
              onToggleAssignmentComplete={async (asg) => {
                await updateAssignmentStatus(uid, asg, 'completed');
                notify('success', `Marked "${asg.title}" completed.`);
              }}
            />
          )}

          {activeSection === 'courses' && (
            <CoursesView
              courses={courses}
              documents={documents}
              assignments={assignments}
              selectedCourseId={selectedCourseId}
              defaultSemester={profile?.semester || 'Fall 2026'}
              defaultAcademicYear={profile?.academicYear || '2026-2027'}
              onSelectCourse={setSelectedCourseId}
              onCreateCourse={async (input) => {
                await createCourse(uid, input);
              }}
              onUpdateCourse={updateCourse}
              onDeleteCourse={deleteCourse}
              onUploadDocument={handleUploadDocument}
              onConfirmDeadlineToCalendar={handleConfirmDeadlineToCalendar}
              onOpenNewAssignmentForCourse={(cid) => {
                setSelectedCourseId(cid);
                setActiveSection('assignments');
              }}
              onNavigate={setActiveSection}
              onNotify={notify}
            />
          )}

          {activeSection === 'documents' && (
            <DocumentsView
              courses={courses}
              documents={documents}
              onUploadDocument={handleUploadDocument}
              onDeleteDocument={async (docItem) => {
                await apiDeleteUploadedFile(docItem.storagePath);
                await deleteCourseDocument(docItem.documentId);
              }}
              onConfirmDeadlineToCalendar={handleConfirmDeadlineToCalendar}
              onNotify={notify}
            />
          )}

          {activeSection === 'assignments' && (
            <AssignmentsView
              courses={courses}
              assignments={assignments}
              documents={documents}
              preselectedCourseId={selectedCourseId}
              onCreateAssignment={(input) => createAssignment(uid, input)}
              onUpdateDetails={updateAssignmentDetails}
              onUpdateStatus={(asg, st) => updateAssignmentStatus(uid, asg, st)}
              onToggleSubtask={async (asg, subtaskId) => {
                const updated = asg.subtasks.map((s) =>
                  s.id === subtaskId ? { ...s, completed: !s.completed } : s
                );
                await updateAssignmentSubtasks(asg.assignmentId, updated);
              }}
              onSaveBreakdown={saveAssignmentBreakdown}
              onDeleteAssignment={deleteAssignment}
              onNotify={notify}
            />
          )}

          {activeSection === 'calendar' && (
            <CalendarView
              courses={courses}
              calendarEvents={calendarEvents}
              assignments={assignments}
              documents={documents}
              onCreateEvent={async (input) => {
                await createCalendarEvent(uid, input);
              }}
              onToggleComplete={toggleCalendarEventCompleted}
              onDeleteEvent={deleteCalendarEvent}
              onNotify={notify}
            />
          )}

          {activeSection === 'assistant' && (
            <AssistantView
              courses={courses}
              documents={documents}
              assessments={assessments}
              messages={assistantMessages}
              initialTopic={assistantInitialTopic}
              onSaveMessage={async (msg) => {
                await saveAssistantMessage(uid, msg);
              }}
              onSaveAssessment={async (asm) => {
                await saveAssessment(uid, asm);
              }}
              onNotify={notify}
            />
          )}

          {activeSection === 'planner' && (
            <PlannerView
              courses={courses}
              assignments={assignments}
              calendarEvents={calendarEvents}
              studySessions={studySessions}
              defaultWeeklyHours={profile?.weeklyStudyHoursTarget || 15}
              onCreateSession={async (input) => {
                await createStudySession(uid, input);
              }}
              onUpdateSessionStatus={updateStudySessionStatus}
              onUpdateSessionDetails={updateStudySessionDetails}
              onDeleteSession={deleteStudySession}
              onNotify={notify}
            />
          )}

          {activeSection === 'analytics' && (
            <AnalyticsView
              courses={courses}
              assignments={assignments}
              studySessions={studySessions}
              assessments={assessments}
              onReviseWeakTopic={(topic) => {
                setAssistantInitialTopic(topic);
                setActiveSection('assistant');
              }}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              profile={profile}
              theme={theme}
              onToggleTheme={handleToggleTheme}
              onSaveProfile={async (patch) => {
                await updateUserProfile(uid, patch);
              }}
              onSignOut={() => signOut(auth)}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {profile && !profile.onboardingCompleted && (
        <OnboardingModal
          profile={profile}
          onComplete={async (patch) => {
            await updateUserProfile(uid, patch);
            notify('success', 'Academic profile saved.');
          }}
        />
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
