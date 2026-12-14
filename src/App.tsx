import { useState } from 'react';
import { formatHebrewFullDate, getSprintDayDateIso, getTodaySprintDayKey } from './lib/dateUtils';
import { useNightGuardStatus } from './hooks/useNightGuardStatus';
import { useNotificationScheduler } from './hooks/useNotificationScheduler';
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
import { NightGuardScreen } from './components/night/NightGuardScreen';
import { TodayView } from './components/today/TodayView';

function AppShell() {
  const {
    settings,
    activeSprint,
    activeFocusSession,
    startFocusSession,
    logNightOutcome,
    activateNightGuardOverride,
    cancelNightGuardOverride,
    addParkingLotItem,
  } = useSprint();
  const nightGuard = useNightGuardStatus();
  useNotificationScheduler(settings);
  const [activeTab, setActiveTab] = useState<AppTab>('today');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsFocusSection, setSettingsFocusSection] = useState<
    'general' | 'calendar' | 'night_guard'
  >('general');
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

  const openNightGuardSettings = () => {
    setSettingsFocusSection('night_guard');
    setSettingsOpen(true);
  };

  const showNightGuardScreen =
    nightGuard.isHashForced ||
    nightGuard.manualOpen ||
    (!nightGuard.status.is_override_active &&
      (nightGuard.status.phase === 'locked' ||
        nightGuard.status.phase === 'sleep') &&
      !nightGuard.todayLog &&
      !nightGuard.isOverlaySnoozed);

  return (
    <>
      {showNightGuardScreen ? (
        <NightGuardScreen
          status={nightGuard.status}
          config={settings.night_guard}
          todayLog={nightGuard.todayLog}
          cameFromSafari={nightGuard.cameFromSafari}
          onLogOutcome={async (entry) => {
            nightGuard.openNightGuardManually();
            await logNightOutcome(entry);
          }}
          onActivateOverride={async (mode, password) => {
            const res = await activateNightGuardOverride(mode, password);
            if (res.ok) {
              nightGuard.openNightGuardManually();
            }
            return res;
          }}
          onCancelOverride={cancelNightGuardOverride}
          onAddParkingLotItem={(text) => addParkingLotItem(text)}
          onCloseBack={nightGuard.closeNightGuardView}
          onOpenSettings={openNightGuardSettings}
        />
      ) : (
        <DesktopShell
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          hasActiveSprint={Boolean(activeSprint)}
          nightPhase={nightGuard.status.phase}
          onOpenNightGuard={nightGuard.openNightGuardManually}
          onOpenSettings={openGeneralSettings}
          onOpenWrapUp={() => setWrapUpOpen(true)}
          header={
            <AppHeader
              activeTab={activeTab}
              dateLabel={dateLabel}
              hasActiveStudioProject={Boolean(activeSprint?.has_active_studio_project)}
              hasActiveSprint={Boolean(activeSprint)}
              nightPhase={nightGuard.status.phase}
              onOpenNightGuard={nightGuard.openNightGuardManually}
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
              onOpenNightGuard={nightGuard.openNightGuardManually}
              onOpenNightSettings={openNightGuardSettings}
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
      )}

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
