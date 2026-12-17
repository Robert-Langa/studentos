import React, { useEffect, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { LogOut, Moon, Sun } from 'lucide-react';
import { auth } from '../lib/firebase';
import type { ThemeMode, UserProfile } from '../types/studentos';
import {
  ACADEMIC_INSTITUTIONS,
  ACADEMIC_PROGRAMMES,
  ACADEMIC_SEMESTERS,
  ACADEMIC_YEARS,
} from '../lib/academicOptions';
import { AcademicSelectField } from './AcademicSelectField';

export function SettingsView({
  profile,
  theme,
  onToggleTheme,
  onSaveProfile,
  onSignOut,
  onNotify,
}: {
  profile: UserProfile | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSaveProfile: (patch: {
    name: string;
    institution: string;
    programme: string;
    semester: string;
    academicYear: string;
    weeklyStudyHoursTarget: number;
  }) => Promise<void>;
  onSignOut: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [name, setName] = useState(profile?.name || '');
  const [institution, setInstitution] = useState(profile?.institution || '');
  const [programme, setProgramme] = useState(profile?.programme || '');
  const [semester, setSemester] = useState(profile?.semester || '');
  const [academicYear, setAcademicYear] = useState(profile?.academicYear || '');
  const [weeklyTarget, setWeeklyTarget] = useState(profile?.weeklyStudyHoursTarget || 15);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setName(profile.name || '');
    setInstitution(profile.institution || '');
    setProgramme(profile.programme || '');
    setSemester(profile.semester || '');
    setAcademicYear(profile.academicYear || '');
    setWeeklyTarget(profile.weeklyStudyHoursTarget || 15);
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveProfile({
        name: name.trim() || 'Student',
        institution: institution.trim(),
        programme: programme.trim(),
        semester: semester.trim(),
        academicYear: academicYear.trim(),
        weeklyStudyHoursTarget: Math.max(1, Math.min(80, Number(weeklyTarget) || 15)),
      });
      onNotify('success', 'Academic profile updated.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!profile?.email) return;
    try {
      await sendPasswordResetEmail(auth, profile.email);
      onNotify('success', `Password reset instructions sent to ${profile.email}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not send reset email.');
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
          Settings
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Manage your academic profile, display theme, and account preferences.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
      >
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Academic Profile
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Full Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Email Address
            </label>
            <input
              type="email"
              disabled
              value={profile?.email || ''}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500"
            />
          </div>

          <div className="sm:col-span-2">
            <AcademicSelectField
              label="Academic Institution"
              value={institution}
              onChange={setInstitution}
              options={ACADEMIC_INSTITUTIONS}
              placeholder="Select your university or college"
              customPlaceholder="Enter your university or college name"
            />
          </div>

          <div className="sm:col-span-2">
            <AcademicSelectField
              label="Programme or Degree"
              value={programme}
              onChange={setProgramme}
              options={ACADEMIC_PROGRAMMES}
              placeholder="Select your programme or degree"
              customPlaceholder="e.g., B.A. Economics"
            />
          </div>

          <div>
            <AcademicSelectField
              label="Current Semester"
              value={semester}
              onChange={setSemester}
              options={ACADEMIC_SEMESTERS}
              placeholder="Select semester"
              customPlaceholder="e.g., Fall Semester"
            />
          </div>

          <div>
            <AcademicSelectField
              label="Academic Year"
              value={academicYear}
              onChange={setAcademicYear}
              options={ACADEMIC_YEARS}
              placeholder="Select academic year"
              customPlaceholder="e.g., 2026-2027"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Weekly Study Goal (hours)
            </label>
            <input
              type="number"
              min={1}
              max={80}
              value={weeklyTarget}
              onChange={(e) => setWeeklyTarget(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>

      {/* Appearance & Account */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Display Theme</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Switch between light and dark academic workspace modes.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Password Recovery</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Send a password reset email if you sign in with an email password.
            </p>
          </div>
          <button
            type="button"
            onClick={handlePasswordReset}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Send Reset Email
          </button>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Session</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sign out of your StudentOS account on this device.
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
