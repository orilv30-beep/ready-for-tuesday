import { isValidElement, type ReactNode } from 'react';
import { AlertCircle, RefreshCw, X } from 'lucide-react';
import { Button, type ButtonProps } from './Button';

export function LoadingSkeleton({
  variant,
}: {
  variant: 'today' | 'calendar' | 'backlog' | 'wizard';
}) {
  if (variant === 'today') {
    return (
      <div className="space-y-4 animate-pulse" aria-label="טוען נתוני יום">
        <div className="grid grid-cols-2 gap-3">
          <div className="h-24 rounded-2xl bg-[#EFE6D5] border border-[#E2D6C5]" />
          <div className="h-24 rounded-2xl bg-[#EFE6D5] border border-[#E2D6C5]" />
        </div>
        <div className="h-48 rounded-2xl bg-[#E8D8C3] border border-[#D4BC9E]" />
        <div className="space-y-2.5">
          <div className="h-14 rounded-xl bg-[#F4EFE6] border border-[#E2D6C5]" />
          <div className="h-14 rounded-xl bg-[#F4EFE6] border border-[#E2D6C5]" />
          <div className="h-14 rounded-xl bg-[#F4EFE6] border border-[#E2D6C5]" />
        </div>
      </div>
    );
  }

  if (variant === 'calendar') {
    return (
      <div className="space-y-3 animate-pulse" aria-label="טוען יומן">
        <div className="h-12 rounded-2xl bg-[#EFE6D5] border border-[#E2D6C5]" />
        <div className="grid grid-cols-3 gap-2">
          <div className="h-16 rounded-xl bg-[#F4EFE6]" />
          <div className="h-16 rounded-xl bg-[#F4EFE6]" />
          <div className="h-16 rounded-xl bg-[#F4EFE6]" />
        </div>
        <div className="space-y-2">
          <div className="h-16 rounded-xl bg-[#EFE6D5]" />
          <div className="h-20 rounded-xl bg-[#F4EFE6]" />
          <div className="h-14 rounded-xl bg-[#EFE6D5]" />
          <div className="h-16 rounded-xl bg-[#F4EFE6]" />
        </div>
      </div>
    );
  }

  if (variant === 'wizard') {
    return (
      <div className="space-y-4 animate-pulse" aria-label="טוען אשף תכנון">
        <div className="h-14 rounded-2xl bg-[#EFE6D5] border border-[#E2D6C5]" />
        <div className="h-40 rounded-2xl bg-[#F4EFE6] border border-[#E2D6C5]" />
        <div className="h-32 rounded-2xl bg-[#F4EFE6] border border-[#E2D6C5]" />
      </div>
    );
  }

  return (
    <div className="space-y-3 animate-pulse" aria-label="טוען מחסן משימות">
      <div className="h-11 rounded-xl bg-[#EFE6D5]" />
      <div className="h-10 rounded-xl bg-[#F4EFE6]" />
      <div className="space-y-2">
        <div className="h-14 rounded-xl bg-[#F4EFE6]" />
        <div className="h-14 rounded-xl bg-[#F4EFE6]" />
        <div className="h-14 rounded-xl bg-[#F4EFE6]" />
        <div className="h-14 rounded-xl bg-[#F4EFE6]" />
        <div className="h-14 rounded-xl bg-[#F4EFE6]" />
      </div>
    </div>
  );
}

export interface EmptyStateActionObject {
  label: string;
  onClick: () => void;
  icon?: ReactNode;
  variant?: ButtonProps['variant'];
}

export type EmptyStateAction = ReactNode | EmptyStateActionObject;

function isActionObject(action: EmptyStateAction): action is EmptyStateActionObject {
  return (
    typeof action === 'object' &&
    action !== null &&
    !isValidElement(action) &&
    'label' in action &&
    'onClick' in action
  );
}

function renderAction(action: EmptyStateAction | undefined, defaultVariant: ButtonProps['variant']) {
  if (!action) return null;
  if (isActionObject(action)) {
    return (
      <Button variant={action.variant ?? defaultVariant} size="md" onClick={action.onClick}>
        {action.icon}
        <span>{action.label}</span>
      </Button>
    );
  }
  return action;
}

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  primaryAction?: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
}

export function EmptyState({
  icon,
  title,
  description,
  primaryAction,
  secondaryAction,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D6C7B4] bg-white/80 px-6 py-10 text-center min-w-0 max-w-full [overflow-wrap:anywhere]">
      {icon && (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F4EFE6] text-[#6B4423]">
          {icon}
        </div>
      )}
      <h3 className="text-base font-bold text-[#2E241C] break-words max-w-full">{title}</h3>
      {description && (
        <p className="mt-1.5 max-w-md text-sm text-[#5E5045] leading-relaxed break-words">{description}</p>
      )}
      {(primaryAction || secondaryAction) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {renderAction(primaryAction, 'primary')}
          {renderAction(secondaryAction, 'outline')}
        </div>
      )}
    </div>
  );
}

export interface ErrorBannerProps {
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
}

export function ErrorBanner({
  message,
  onRetry,
  onDismiss,
  secondaryAction,
}: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5B8B0] bg-[#FDF2F0] px-4 py-3 text-sm text-[#8E2F21]"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1 text-start">
        <AlertCircle className="h-4 w-4 shrink-0 text-[#B44332]" aria-hidden="true" />
        <span className="font-medium leading-snug min-w-0 break-words">{message}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>נסה שוב</span>
          </Button>
        )}
        {secondaryAction && (
          <Button variant="danger" size="sm" onClick={secondaryAction.onClick}>
            <span>{secondaryAction.label}</span>
          </Button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="סגור הודעת שגיאה"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#8E2F21] hover:bg-[#F5DDD9] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
