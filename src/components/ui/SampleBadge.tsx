export function SampleBadge({ className = '' }: { className?: string }) {
  return (
    <span
      className={[
        'inline-flex items-center rounded-full border border-[#D4B483] bg-[#FDF6E7] px-2 py-0.5 text-xs font-semibold text-[#7A541F] shrink-0',
        className,
      ].join(' ')}
    >
      דוגמה
    </span>
  );
}
