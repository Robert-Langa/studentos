import { useState } from 'react';

const OTHER_VALUE = '__other__';

export function AcademicSelectField({
  label,
  value,
  onChange,
  options,
  placeholder,
  customPlaceholder,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  options: string[];
  placeholder: string;
  customPlaceholder: string;
  required?: boolean;
}) {
  const isKnownOption = value !== '' && options.includes(value);
  const [forceCustom, setForceCustom] = useState(false);
  const showCustom = forceCustom || (value !== '' && !isKnownOption);

  const selectValue = showCustom
    ? OTHER_VALUE
    : isKnownOption
    ? value
    : '';

  return (
    <div className="space-y-2">
      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
        {label}
      </label>
      <select
        required={required && !showCustom}
        value={selectValue}
        onChange={(e) => {
          const picked = e.target.value;
          if (picked === OTHER_VALUE) {
            setForceCustom(true);
            if (isKnownOption) onChange('');
          } else {
            setForceCustom(false);
            onChange(picked);
          }
        }}
        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-600/25 focus:border-indigo-600"
      >
        <option value="" disabled={required}>
          {placeholder}
        </option>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
        <option value={OTHER_VALUE}>Other (enter custom)</option>
      </select>

      {showCustom && (
        <input
          type="text"
          required={required}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={customPlaceholder}
          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-600/25 focus:border-indigo-600"
        />
      )}
    </div>
  );
}
