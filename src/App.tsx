import { useState } from 'react';
import { formatHebrewFullDate, getSprintDayDateIso, getTodaySprintDayKey } from './lib/dateUtils';
import { SprintProvider, useSprint } from './store/SprintContext';
import type { AppTab } from './types';
import { BacklogView } from './components/backlog/BacklogView';
import { CalendarView } from './components/calendar/CalendarView';
import { FocusModeScreen } from './components/focus/FocusModeScreen';
import { AppHeader } from './components/layout/AppHeader';
import { DesktopShell } from './components/layout/DesktopShell';
import { MondayWrapUpModal } from './components/modals/MondayWrapUpModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { MotzashWizardView } from './components/motzash/MotzashWizardView';
import { TodayView } from './components/today/TodayView';

function AppShell() {
  const { activeSprint, activeFocusSession, startFocusSession } = useSprint();
  const [activeTab, setActiveTab] = useState<AppTab>('today');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [wrapUpOpen, setWrapUpOpen] = useState(false);

  if (activeFocusSession) {
    return <FocusModeScreen />;
  }

  const todayIso = activeSprint
    ? getSprintDayDateIso(activeSprint.week_start_date, getTodaySprintDayKey())
    : new Date().toISOString();
  const dateLabel = formatHebrewFullDate(todayIso);

  const handleStartFocus = (taskId: string) => {
    void startFocusSession(taskId);
  };

  return (
    <>
      <DesktopShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        hasActiveSprint={Boolean(activeSprint)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenWrapUp={() => setWrapUpOpen(true)}
        header={
          <AppHeader
            activeTab={activeTab}
            dateLabel={dateLabel}
            hasActiveStudioProject={Boolean(activeSprint?.has_active_studio_project)}
            hasActiveSprint={Boolean(activeSprint)}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenWrapUp={() => setWrapUpOpen(true)}
          />
        }
      >
        {activeTab === 'today' && (
          <TodayView
            onNavigateTab={setActiveTab}
            onStartFocus={handleStartFocus}
            onOpenWrapUp={() => setWrapUpOpen(true)}
          />
        )}
        {activeTab === 'calendar' && (
          <CalendarView onStartFocus={handleStartFocus} />
        )}
        {activeTab === 'motzash' && (
          <MotzashWizardView onComplete={() => setActiveTab('today')} />
        )}
        {activeTab === 'backlog' && <BacklogView />}
      </DesktopShell>

      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <MondayWrapUpModal
        isOpen={wrapUpOpen}
        onClose={() => setWrapUpOpen(false)}
        onCompleted={() => setActiveTab('motzash')}
      />
    </>
  );
}

export default function App() {
  return (
    <SprintProvider>
      <AppShell />
    </SprintProvider>
  );
}
