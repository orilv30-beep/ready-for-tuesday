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
import { MidweekView } from './components/midweek/MidweekView';
import { MotzashWizardView } from './components/motzash/MotzashWizardView';
import { TodayView } from './components/today/TodayView';

function AppShell() {
  const { activeSprint, activeFocusSession, startFocusSession } = useSprint();
  const [activeTab, setActiveTab] = useState<AppTab>('today');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsFocusSection, setSettingsFocusSection] = useState<'general' | 'calendar'>('general');
  const [wrapUpOpen, setWrapUpOpen] = useState(false);

  if (activeFocusSession) {
    return <FocusModeScreen />;
  }

  const todayIso = activeSprint
    ? getSprintDayDateIso(activeSprint.week_start_date, getTodaySprintDayKey())
    : new Date().toISOString();
  const dateLabel = formatHebrewFullDate(todayIso);

  const handleStartFocus = (taskId: string, plannedMinutes?: number) => {
    void startFocusSession(taskId, plannedMinutes);
  };

  const openGeneralSettings = () => {
    setSettingsFocusSection('general');
    setSettingsOpen(true);
  };

  const openCalendarSettings = () => {
    setSettingsFocusSection('calendar');
    setSettingsOpen(true);
  };

  return (
    <>
      <DesktopShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        hasActiveSprint={Boolean(activeSprint)}
        onOpenSettings={openGeneralSettings}
        onOpenWrapUp={() => setWrapUpOpen(true)}
        header={
          <AppHeader
            activeTab={activeTab}
            dateLabel={dateLabel}
            hasActiveStudioProject={Boolean(activeSprint?.has_active_studio_project)}
            hasActiveSprint={Boolean(activeSprint)}
            onOpenSettings={openGeneralSettings}
            onOpenWrapUp={() => setWrapUpOpen(true)}
          />
        }
      >
        {activeTab === 'today' && (
          <TodayView
            onNavigateTab={setActiveTab}
            onStartFocus={handleStartFocus}
            onOpenWrapUp={() => setWrapUpOpen(true)}
            onOpenCalendarSettings={openCalendarSettings}
          />
        )}
        {activeTab === 'midweek' && (
          <MidweekView
            onStartFocus={handleStartFocus}
            onOpenCalendarSettings={openCalendarSettings}
            onNavigateTab={setActiveTab}
          />
        )}
        {activeTab === 'calendar' && (
          <CalendarView
            onStartFocus={handleStartFocus}
            onOpenCalendarSettings={openCalendarSettings}
          />
        )}
        {activeTab === 'motzash' && (
          <MotzashWizardView
            onComplete={() => setActiveTab('today')}
            onOpenCalendarSettings={openCalendarSettings}
          />
        )}
        {activeTab === 'backlog' && <BacklogView />}
      </DesktopShell>

      <SettingsModal
        isOpen={settingsOpen}
        initialFocus={settingsFocusSection}
        onClose={() => setSettingsOpen(false)}
      />
      <MondayWrapUpModal
        isOpen={wrapUpOpen}
        onClose={() => setWrapUpOpen(false)}
        onCompleted={() => setActiveTab('motzash')}
        onGoToMidweek={() => setActiveTab('midweek')}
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
