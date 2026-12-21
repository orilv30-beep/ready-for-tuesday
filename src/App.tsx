import { useCallback, useEffect, useRef, useState } from 'react';
import { formatCountdown, formatHebrewFullDate } from './lib/dateUtils';
import { unlockFocusAudio } from './lib/focusAudio';
import { useFocusTimer } from './hooks/useFocusTimer';
import { useNightGuardStatus } from './hooks/useNightGuardStatus';
import { useNotificationScheduler } from './hooks/useNotificationScheduler';
import { usePwaAutoUpdate } from './hooks/usePwaAutoUpdate';
import { SprintProvider, useSprint } from './store/SprintContext';
import type { AppTab, NavigationTarget, WeekSubTab } from './types';
import { BacklogView } from './components/backlog/BacklogView';
import { FocusModeScreen } from './components/focus/FocusModeScreen';
import { MiniFocusBar } from './components/focus/MiniFocusBar';
import { AppHeader } from './components/layout/AppHeader';
import { DesktopShell } from './components/layout/DesktopShell';
import { MondayWrapUpModal } from './components/modals/MondayWrapUpModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { NightGuardScreen } from './components/night/NightGuardScreen';
import { TodayView } from './components/today/TodayView';
import { WeekHubView } from './components/week/WeekHubView';

const DEFAULT_DOCUMENT_TITLE = 'מוכן לשלישי • ספרינט ראשון–שני';

function getInitialWeekSubTab(): WeekSubTab {
  const day = new Date().getDay();
  if (day === 6) return 'motzash';
  if (day >= 2 && day <= 5) return 'midweek';
  return 'calendar';
}

function AppShell() {
  const {
    settings,
    activeSprint,
    activeFocusSession,
    tasks,
    cloudSync,
    startFocusSession,
    logNightOutcome,
    activateNightGuardOverride,
    cancelNightGuardOverride,
    addParkingLotItem,
  } = useSprint();
  const nightGuard = useNightGuardStatus();
  useNotificationScheduler(settings);
  const timer = useFocusTimer(activeFocusSession);
  usePwaAutoUpdate(Boolean(activeFocusSession && !timer.isPaused));

  const [activeTab, setActiveTab] = useState<AppTab>('today');
  const [weekSubTab, setWeekSubTab] = useState<WeekSubTab>(getInitialWeekSubTab);
  const [isFocusMinimized, setIsFocusMinimized] = useState(false);
  const lastFocusSessionIdRef = useRef<string | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsFocusSection, setSettingsFocusSection] = useState<
    'general' | 'calendar' | 'focus' | 'night_guard'
  >('general');
  const [wrapUpOpen, setWrapUpOpen] = useState(false);

  // Reset minimized state whenever a brand-new focus session begins
  useEffect(() => {
    const currentId = activeFocusSession?.id ?? null;
    if (currentId !== lastFocusSessionIdRef.current) {
      lastFocusSessionIdRef.current = currentId;
      if (currentId) {
        setIsFocusMinimized(false);
      }
    }
  }, [activeFocusSession?.id]);

  // Keep live countdown visible in browser tab title while a focus session is active
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (!activeFocusSession) {
      document.title = DEFAULT_DOCUMENT_TITLE;
      return;
    }
    const label = timer.isPaused ? 'מושהה' : 'פוקוס';
    document.title = `${formatCountdown(timer.remainingSeconds)} • ${label}`;
    return () => {
      document.title = DEFAULT_DOCUMENT_TITLE;
    };
  }, [activeFocusSession, timer.remainingSeconds, timer.isPaused]);

  const navigateTo = useCallback((target: NavigationTarget) => {
    if (target === 'calendar' || target === 'midweek' || target === 'motzash') {
      setWeekSubTab(target);
      setActiveTab('week');
      return;
    }
    setActiveTab(target);
  }, []);

  if (activeFocusSession && !isFocusMinimized) {
    return <FocusModeScreen onMinimize={() => setIsFocusMinimized(true)} />;
  }

  const todayDate = new Date(nightGuard.nowMs);
  const dateLabel = formatHebrewFullDate(todayDate.toISOString());

  const sprintTasks = activeSprint
    ? tasks.filter((t) => t.sprint_id === activeSprint.id)
    : [];
  const allSprintTasksDone =
    sprintTasks.length > 0 && sprintTasks.every((t) => t.status === 'done');
  const showWrapUpAction = todayDate.getDay() === 1 || allSprintTasksDone;

  const handleStartFocus = (taskId: string, plannedMinutes?: number) => {
    unlockFocusAudio();
    setIsFocusMinimized(false);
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
          onSelectTab={navigateTo}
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
              showWrapUpAction={showWrapUpAction}
              nightPhase={nightGuard.status.phase}
              cloudSync={cloudSync}
              onOpenSyncSettings={openCalendarSettings}
              onOpenNightGuard={nightGuard.openNightGuardManually}
              onOpenSettings={openGeneralSettings}
              onOpenWrapUp={() => setWrapUpOpen(true)}
            />
          }
        >
          {activeTab === 'today' && (
            <TodayView
              onNavigateTab={navigateTo}
              onStartFocus={handleStartFocus}
              onOpenWrapUp={() => setWrapUpOpen(true)}
              onOpenCalendarSettings={openCalendarSettings}
              onOpenNightGuard={nightGuard.openNightGuardManually}
              onOpenNightSettings={openNightGuardSettings}
            />
          )}
          {activeTab === 'week' && (
            <WeekHubView
              activeSubTab={weekSubTab}
              onSelectSubTab={setWeekSubTab}
              onStartFocus={handleStartFocus}
              onOpenCalendarSettings={openCalendarSettings}
              onNavigateTab={navigateTo}
            />
          )}
          {activeTab === 'backlog' && <BacklogView />}
        </DesktopShell>
      )}

      {activeFocusSession && isFocusMinimized && (
        <MiniFocusBar onExpand={() => setIsFocusMinimized(false)} />
      )}

      <SettingsModal
        isOpen={settingsOpen}
        initialFocus={settingsFocusSection}
        onClose={() => setSettingsOpen(false)}
      />
      <MondayWrapUpModal
        isOpen={wrapUpOpen}
        onClose={() => setWrapUpOpen(false)}
        onCompleted={() => navigateTo('motzash')}
        onGoToMidweek={() => navigateTo('midweek')}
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
