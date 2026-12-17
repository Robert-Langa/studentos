import { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  CheckSquare,
  FileText,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import type {
  Assignment,
  CalendarEvent,
  Course,
  CourseDocument,
  NavSection,
  ThemeMode,
  UserProfile,
} from '../types/studentos';

const SECTION_LABELS: Record<NavSection, string> = {
  dashboard: 'Dashboard',
  courses: 'My Courses',
  assignments: 'Assignments',
  calendar: 'Academic Calendar',
  assistant: 'Study Assistant',
  planner: 'Study Planner',
  analytics: 'Progress & Analytics',
  documents: 'Documents',
  settings: 'Settings',
};

export function TopBar({
  activeSection,
  profile,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
  onNavigate,
  onSignOut,
  courses,
  assignments,
  documents,
  calendarEvents,
  onSelectCourseFromSearch,
}: {
  activeSection: NavSection;
  profile: UserProfile | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenMobileMenu: () => void;
  onNavigate: (section: NavSection) => void;
  onSignOut: () => void;
  courses: Course[];
  assignments: Assignment[];
  documents: CourseDocument[];
  calendarEvents: CalendarEvent[];
  onSelectCourseFromSearch: (courseId: string) => void;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];

    const matches: Array<{
      id: string;
      type: 'Course' | 'Assignment' | 'Document' | 'Event';
      title: string;
      subtitle: string;
      action: () => void;
    }> = [];

    for (const c of courses) {
      if (
        c.courseName.toLowerCase().includes(q) ||
        c.courseCode.toLowerCase().includes(q) ||
        c.instructor.toLowerCase().includes(q)
      ) {
        matches.push({
          id: c.courseId,
          type: 'Course',
          title: `${c.courseCode} · ${c.courseName}`,
          subtitle: c.instructor || c.semester,
          action: () => onSelectCourseFromSearch(c.courseId),
        });
      }
    }

    for (const a of assignments) {
      if (a.title.toLowerCase().includes(q) || a.description.toLowerCase().includes(q)) {
        const crs = courses.find((c) => c.courseId === a.courseId);
        matches.push({
          id: a.assignmentId,
          type: 'Assignment',
          title: a.title,
          subtitle: `${crs?.courseCode || 'Course'} · Due ${a.dueDate}`,
          action: () => onNavigate('assignments'),
        });
      }
    }

    for (const d of documents) {
      if (
        d.fileName.toLowerCase().includes(q) ||
        d.summary.toLowerCase().includes(q) ||
        d.keyConcepts.some((k) => k.toLowerCase().includes(q))
      ) {
        const crs = courses.find((c) => c.courseId === d.courseId);
        matches.push({
          id: d.documentId,
          type: 'Document',
          title: d.fileName,
          subtitle: `${crs?.courseCode || 'Course'} · ${d.docCategory}`,
          action: () => onNavigate('documents'),
        });
      }
    }

    for (const ev of calendarEvents) {
      if (ev.title.toLowerCase().includes(q)) {
        matches.push({
          id: ev.eventId,
          type: 'Event',
          title: ev.title,
          subtitle: `${ev.eventType} · ${ev.startDate}`,
          action: () => onNavigate('calendar'),
        });
      }
    }

    return matches.slice(0, 8);
  }, [searchQuery, courses, assignments, documents, calendarEvents, onNavigate, onSelectCourseFromSearch]);

  const initials = (profile?.name || 'S')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden flex items-center justify-center w-9 h-9 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="hidden sm:inline text-slate-400 dark:text-slate-500">StudentOS</span>
          <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>
          <span className="font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
            {SECTION_LABELS[activeSection]}
          </span>
        </div>
      </div>

      <div className="relative flex-1 max-w-md">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
          <input
            ref={searchRef}
            type="search"
            value={searchQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search courses, assignments, documents..."
            aria-label="Search workspace"
            className="w-full pl-9 pr-8 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600/25 focus:border-indigo-600"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {searchFocused && searchQuery.trim().length > 0 && (
          <div className="absolute left-0 right-0 mt-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden z-50">
            {searchResults.length === 0 ? (
              <div className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                No matching courses, assignments, or documents found.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                {searchResults.map((res) => (
                  <button
                    key={`${res.type}-${res.id}`}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      res.action();
                      setSearchQuery('');
                      setSearchFocused(false);
                    }}
                    className="w-full px-4 py-2.5 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
                  >
                    {res.type === 'Course' && <BookOpen className="w-4 h-4 text-indigo-600 shrink-0" />}
                    {res.type === 'Assignment' && <CheckSquare className="w-4 h-4 text-amber-600 shrink-0" />}
                    {res.type === 'Document' && <FileText className="w-4 h-4 text-emerald-600 shrink-0" />}
                    {res.type === 'Event' && <CalendarDays className="w-4 h-4 text-slate-500 shrink-0" />}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {res.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {res.type} · {res.subtitle}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setProfileMenuOpen((v) => !v)}
            aria-label="Open profile menu"
            className="flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <span className="w-6 h-6 rounded-md bg-indigo-900 dark:bg-indigo-600 text-white text-xs font-semibold flex items-center justify-center">
              {initials || 'S'}
            </span>
            <span className="hidden md:inline text-xs font-medium text-slate-700 dark:text-slate-200 max-w-[120px] truncate">
              {profile?.name || 'Student'}
            </span>
          </button>

          {profileMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setProfileMenuOpen(false)}
                aria-hidden="true"
              />
              <div className="absolute right-0 mt-2 w-60 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-2 z-50">
                <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {profile?.name || 'Student'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {profile?.email}
                  </p>
                  {profile?.institution && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {profile.institution}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onNavigate('settings');
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5"
                >
                  <Settings className="w-4 h-4 text-slate-400" />
                  Profile & Settings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
