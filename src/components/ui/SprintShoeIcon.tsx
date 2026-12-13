import type { SVGProps } from 'react';

export interface SprintShoeIconProps extends SVGProps<SVGSVGElement> {
  className?: string;
}

/**
 * סמל נעל ריצה בתנועה (מכוון שמאלה לכיוון הקדמה ב-RTL)
 */
export function SprintShoeIcon({ className = 'h-5 w-5', ...rest }: SprintShoeIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      {...rest}
    >
      {/* גוף הנעל העליון */}
      <path
        d="M3.4 15.5C3.1 14.4 4.1 13.1 6.3 12.1L8.9 9.0C9.3 8.5 10.0 8.6 10.3 9.1C11.0 10.3 12.4 10.6 13.6 9.5L14.2 7.8C14.5 7.2 15.3 7.3 15.6 8.0L16.3 10.2C16.5 10.8 16.2 11.4 15.6 11.7L9.5 14.9C7.4 15.8 5.2 16.0 3.4 15.5Z"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* סוליה קפיצית בזווית זינוק */}
      <path
        d="M3.1 15.7C3.0 16.8 3.8 17.5 5.1 17.4C9.2 17.1 13.2 15.2 16.6 12.4C17.1 12.0 17.1 11.2 16.5 10.9"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* פרטי שרוכים ועיטור צד */}
      <path
        d="M7.6 10.8L8.9 11.7M6.4 12.1L7.7 13.0"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      {/* שבילי רוח ותנועה מהעקב */}
      <path
        d="M17.2 13.8C18.9 13.6 20.5 12.9 21.8 11.9"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
      <path
        d="M14.2 17.1C16.9 16.8 19.3 15.8 21.4 14.3"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
    </svg>
  );
}

export interface SprintBrandMedallionProps {
  size?: 'sm' | 'md';
  variant?: 'warm' | 'dark';
  className?: string;
}

const MEDALLION_SIZE_CLASSES = {
  sm: 'h-9 w-9 rounded-xl',
  md: 'h-10 w-10 rounded-xl',
} as const;

const MEDALLION_ICON_CLASSES = {
  sm: 'h-5 w-5',
  md: 'h-6 w-6',
} as const;

/**
 * מדליון מותג מגולף בעץ עם סמל נעל ריצה בתנועה
 */
export function SprintBrandMedallion({
  size = 'sm',
  variant = 'warm',
  className = '',
}: SprintBrandMedallionProps) {
  const surfaceClasses =
    variant === 'dark'
      ? 'bg-wood-medallion-light border border-[#E5C69A]/70 text-[#4A2910] shadow-[inset_0_1px_1px_rgba(255,250,240,0.65),0_3px_8px_rgba(18,9,3,0.38)]'
      : 'bg-wood-medallion border border-[#C49A6C] text-[#FAF3E8] shadow-[inset_0_1px_1px_rgba(255,236,210,0.35),0_2px_7px_rgba(92,55,24,0.22)]';

  return (
    <div
      className={[
        'group relative flex shrink-0 items-center justify-center overflow-hidden transition-transform duration-200',
        MEDALLION_SIZE_CLASSES[size],
        surfaceClasses,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <SprintShoeIcon
        className={[
          MEDALLION_ICON_CLASSES[size],
          'sprint-shoe-glide drop-shadow-[0_1px_1px_rgba(24,12,4,0.22)]',
        ].join(' ')}
      />
    </div>
  );
}
