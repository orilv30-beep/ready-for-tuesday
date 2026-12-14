import { useId } from 'react';

export interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  id?: string;
}

export function ToggleSwitch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  id,
}: ToggleSwitchProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;

  return (
    <div className="flex items-center justify-between gap-3">
      {(label || description) && (
        <div className="min-w-0 flex-1 text-start">
          {label && (
            <label
              htmlFor={controlId}
              className="block text-sm font-medium text-[#2E241C] cursor-pointer select-none break-words"
            >
              {label}
            </label>
          )}
          {description && (
            <p className="mt-0.5 text-xs text-[#8C7D70] leading-relaxed break-words">{description}</p>
          )}
        </div>
      )}
      <button
        id={controlId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={[
          'relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl transition-colors duration-200',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6B4423]',
          disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
        ].join(' ')}
      >
        <span
          aria-hidden="true"
          className={[
            'inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors duration-200',
            checked ? 'bg-[#6B4423]' : 'bg-[#D6C7B4]',
          ].join(' ')}
        >
          <span
            className={[
              'inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform duration-200',
              checked ? 'ltr:translate-x-5 rtl:-translate-x-5' : 'translate-x-0',
            ].join(' ')}
          />
        </span>
      </button>
    </div>
  );
}
