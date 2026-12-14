import {
  BookOpen,
  CheckSquare,
  Headphones,
  Home,
  Layers,
  Rocket,
  Target,
} from 'lucide-react';
import { HAT_META, TIER_META } from '../../lib/constants';
import type { HatType, TaskTier } from '../../types';

export interface HatBadgeProps {
  hat?: HatType;
  tier?: TaskTier;
  label?: string;
  showIcon?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

const HAT_ICONS: Record<HatType, typeof BookOpen> = {
  teaching: BookOpen,
  studio: Headphones,
  home_errands: Home,
  personal_projects: Rocket,
};

const TIER_ICONS: Record<TaskTier, typeof Layers> = {
  must_this_week: Target,
  buffer_next_week: Layers,
  errand: CheckSquare,
  bonus_project: Rocket,
};

export function HatBadge({
  hat,
  tier,
  label,
  showIcon = true,
  size = 'sm',
  className = '',
}: HatBadgeProps) {
  const isBufferHighlight = tier === 'buffer_next_week';
  const hatMeta = hat ? HAT_META[hat] : undefined;
  const tierMeta = tier ? TIER_META[tier] : undefined;

  let bgClass = 'bg-[#EFE6D5]';
  let textClass = 'text-[#5E5045]';
  let borderClass = 'border-[#E2D6C5]';
  let resolvedLabel = label ?? 'משימה';
  let Icon = Target;

  if (isBufferHighlight && tierMeta) {
    bgClass = tierMeta.bgClass;
    textClass = tierMeta.textClass;
    borderClass = tierMeta.borderClass;
    Icon = hat ? HAT_ICONS[hat] : Layers;
    if (!label) {
      resolvedLabel = hatMeta
        ? `${hatMeta.shortLabel} • ${tierMeta.shortLabel}`
        : tierMeta.shortLabel;
    }
  } else if (hatMeta) {
    bgClass = hatMeta.bgClass;
    textClass = hatMeta.textClass;
    borderClass = hatMeta.borderClass;
    Icon = HAT_ICONS[hatMeta.id];
    if (!label) {
      resolvedLabel = hatMeta.shortLabel;
    }
  } else if (tierMeta) {
    bgClass = tierMeta.bgClass;
    textClass = tierMeta.textClass;
    borderClass = tierMeta.borderClass;
    Icon = TIER_ICONS[tierMeta.id];
    if (!label) {
      resolvedLabel = tierMeta.shortLabel;
    }
  }

  const sizeClass =
    size === 'md' ? 'px-3 py-1 text-xs gap-1.5' : 'px-2.5 py-0.5 text-xs gap-1';
  const iconSizeClass = size === 'md' ? 'h-3.5 w-3.5' : 'h-3 w-3';

  return (
    <span
      className={[
        'inline-flex max-w-full items-center rounded-full border font-medium leading-tight [overflow-wrap:anywhere]',
        bgClass,
        textClass,
        borderClass,
        sizeClass,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {showIcon && <Icon className={`${iconSizeClass} shrink-0`} aria-hidden="true" />}
      <span className="min-w-0 break-words">{resolvedLabel}</span>
    </span>
  );
}
