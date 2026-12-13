export interface ProgressRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  sublabel?: string;
  trackColor?: string;
  progressColor?: string;
}

export function ProgressRing({
  percent,
  size = 64,
  strokeWidth = 6,
  label,
  sublabel,
  trackColor = '#EFE6D5',
  progressColor = '#6B4423',
}: ProgressRingProps) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const radius = Math.max(4, (size - strokeWidth) / 2);
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;
  const center = size / 2;
  const displayLabel = label ?? `${Math.round(clamped)}%`;

  return (
    <div className="inline-flex flex-col items-center">
      <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={trackColor}
            strokeWidth={strokeWidth}
          />
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={progressColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform={`rotate(-90 ${center} ${center})`}
            className="transition-[stroke-dashoffset] duration-500 ease-out"
          />
        </svg>
        <span
          dir="ltr"
          className="absolute inset-0 flex items-center justify-center text-xs font-bold text-[#2E241C] tabular-nums"
        >
          {displayLabel}
        </span>
      </div>
      {sublabel && (
        <span className="mt-1 text-[11px] font-medium text-[#8C7D70] text-center">{sublabel}</span>
      )}
    </div>
  );
}
