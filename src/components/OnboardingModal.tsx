import React, { useState } from 'react';
import { GraduationCap } from 'lucide-react';
import type { UserProfile } from '../types/studentos';
import {
  ACADEMIC_INSTITUTIONS,
  ACADEMIC_PROGRAMMES,
  ACADEMIC_SEMESTERS,
  ACADEMIC_YEARS,
} from '../lib/academicOptions';
import { AcademicSelectField } from './AcademicSelectField';

export function OnboardingModal({
  profile,
  onComplete,
}: {
  profile: UserProfile;
  onComplete: (patch: {
    name: string;
    institution: string;
    programme: string;
    semester: string;
    academicYear: string;
    weeklyStudyHoursTarget: number;
    onboardingCompleted: boolean;
  }) => Promise<void>;
}) {
  const [name, setName] = useState(profile.name || '');
  const [institution, setInstitution] = useState(profile.institution || '');
  const [programme, setProgramme] = useState(profile.programme || '');
  const [semester, setSemester] = useState(profile.semester || 'Fall Semester');
  const [academicYear, setAcademicYear] = useState(profile.academicYear || '2026-2027');
  const [weeklyStudyHoursTarget, setWeeklyStudyHoursTarget] = useState(
    profile.weeklyStudyHoursTarget || 18
  );
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onComplete({
        name: name.trim() || 'Student',
        institution: institution.trim(),
        programme: programme.trim(),
        semester: semester.trim() || 'Fall Semester',
        academicYear: academicYear.trim() || '2026-2027',
        weeklyStudyHoursTarget: Math.max(1, Math.min(80, Number(weeklyStudyHoursTarget) || 18)),
        onboardingCompleted: true,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-xl space-y-6 max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-indigo-900/10 dark:bg-indigo-500/15 text-indigo-900 dark:text-indigo-300 flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
              Set up your academic profile
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Personalise StudentOS for your university, degree programme, and current term.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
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
                placeholder="Jordan Patel"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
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
                required
              />
            </div>

            <div className="sm:col-span-2">
              <AcademicSelectField
                label="Programme or Degree"
                value={programme}
                onChange={setProgramme}
                options={ACADEMIC_PROGRAMMES}
                placeholder="Select your programme or degree"
                customPlaceholder="e.g., B.Sc. Computer Science"
                required
              />
            </div>

            <div>
              <AcademicSelectField
                label="Current Semester"
                value={semester}
                onChange={setSemester}
                options={ACADEMIC_SEMESTERS}
                placeholder="Select semester"
                customPlaceholder="e.g., Fall Term"
                required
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
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Weekly Independent Study Goal (hours)
              </label>
              <input
                type="number"
                min={1}
                max={80}
                value={weeklyStudyHoursTarget}
                onChange={(e) => setWeeklyStudyHoursTarget(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                onComplete({
                  name: name.trim() || profile.name || 'Student',
                  institution: institution.trim(),
                  programme: programme.trim(),
                  semester: semester.trim() || 'Fall Semester',
                  academicYear: academicYear.trim() || '2026-2027',
                  weeklyStudyHoursTarget: Number(weeklyStudyHoursTarget) || 15,
                  onboardingCompleted: true,
                })
              }
              className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            >
              Skip for now
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium rounded-lg bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white transition-colors disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Enter Workspace'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
