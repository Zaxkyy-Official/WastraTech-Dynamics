import { useEffect, useState } from 'react';

export default function CustomOptionSelect({
  label,
  value,
  onChange,
  options = [],
  customPrompt = '+ Tambah / Input Manual Sendiri',
  customPlaceholder = 'Ketik nilai baru...',
  id,
}) {
  const isKnownOption = options.some(
    (opt) => opt.value.toLowerCase() === String(value || '').trim().toLowerCase(),
  );
  const [customMode, setCustomMode] = useState(Boolean(value && !isKnownOption));

  useEffect(() => {
    if (value && !options.some((opt) => opt.value.toLowerCase() === String(value).trim().toLowerCase())) {
      setCustomMode(true);
    }
  }, [value, options]);

  const handleSelectChange = (e) => {
    const nextVal = e.target.value;
    if (nextVal === '__CUSTOM__') {
      setCustomMode(true);
      onChange('');
      return;
    }
    setCustomMode(false);
    onChange(nextVal);
  };

  const selectValue = customMode ? '__CUSTOM__' : value;

  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex flex-col gap-1" htmlFor={id}>
        <span className="font-label text-[12px] font-semibold">{label}</span>
        <select
          id={id}
          value={selectValue}
          onChange={handleSelectChange}
          className="min-h-[44px] rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface px-3 py-2 text-[14px]"
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.isCustom ? `${opt.label} (Kustom)` : opt.label}
            </option>
          ))}
          <option value="__CUSTOM__">{customPrompt}</option>
        </select>
      </label>

      {customMode && (
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            required
            maxLength={60}
            placeholder={customPlaceholder}
            aria-label={`${label} kustom`}
            className="min-h-[40px] flex-1 rounded border border-light-primary dark:border-dark-primary bg-light-surface dark:bg-dark-surface px-3 py-1.5 text-[13px]"
          />
          {options.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setCustomMode(false);
                onChange(options[0].value);
              }}
              className="min-h-[40px] px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant text-[11.5px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant"
            >
              Preset
            </button>
          )}
        </div>
      )}
    </div>
  );
}
