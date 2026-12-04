import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FocusSession, FocusSessionTask, FocusSessionType, UserProfile, AppSettings } from '../../types/journal';
import {
  loadStoredFocusSessions,
  saveStoredFocusSessions,
  loadStoredFocusSubjects,
  saveStoredFocusSubjects,
  DEFAULT_FOCUS_SUBJECTS
} from '../../lib/storage';
import {
  fetchUserFocusSessions,
  saveUserFocusSession,
  updateUserFocusSessionNotes,
  deleteUserFocusSession,
  fetchUserFocusSubjects,
  saveUserFocusSubjects
} from '../../lib/supabaseService';
import { getTodayISODate, toArabicNumerals, cn } from '../../lib/utils';
import { getTranslation } from '../../lib/i18n';
import confetti from 'canvas-confetti';
import {
  Play,
  Plus,
  Trash2,
  Check,
  Sparkles,
  BookOpen,
  Briefcase,
  GraduationCap,
  Heart,
  Volume2,
  VolumeX,
  Coffee,
  Flame,
  Clock,
  Layers,
  Target,
  Crown,
  AlertCircle,
  Maximize2,
  CloudRain,
  Waves,
  CheckCircle2,
  ListTodo
} from 'lucide-react';
import { ambientSound } from '../../lib/audio';
import { FocusActiveOverlay, FocusCompletionOverlay } from './FocusActiveOverlay';
import { FocusAnalyticsGrid } from './FocusAnalyticsGrid';

const SESSION_TYPES: { id: FocusSessionType; labelAr: string; labelEn: string; icon: React.ElementType }[] = [
  { id: 'study', labelAr: 'مذاكرة', labelEn: 'Study', icon: GraduationCap },
  { id: 'work', labelAr: 'عمل', labelEn: 'Work', icon: Briefcase },
  { id: 'reading', labelAr: 'قراءة', labelEn: 'Reading', icon: BookOpen },
  { id: 'meditation', labelAr: 'تأمل', labelEn: 'Meditation', icon: Heart },
];

const formatTimerDisplay = (totalSecs: number, isEn: boolean = false) => {
  const m = Math.floor(Math.max(0, totalSecs) / 60);
  const s = Math.max(0, totalSecs) % 60;
  const str = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return isEn ? str : toArabicNumerals(str);
};

interface FocusTimerViewProps {
  user?: UserProfile | null;
  onRequireAuth?: () => void;
  settings?: AppSettings;
}

export const FocusTimerView: React.FC<FocusTimerViewProps> = ({ user, onRequireAuth, settings }) => {
  const lang = settings?.language || 'ar';
  const isEn = lang === 'en';

  // Setup Configuration States
  const [workMinutes, setWorkMinutes] = useState<number>(25);
  const [selectedType, setSelectedType] = useState<FocusSessionType>('study');
  const [subjects, setSubjects] = useState<string[]>(() => (user && !user.isGuest ? loadStoredFocusSubjects() : DEFAULT_FOCUS_SUBJECTS));
  const [selectedSubject, setSelectedSubject] = useState<string>(() => subjects[0] || 'عام');
  const [newSubjectName, setNewSubjectName] = useState<string>('');
  const [isAddingSubject, setIsAddingSubject] = useState<boolean>(false);
  const [sessionIntention, setSessionIntention] = useState<string>('');
  const [sessionTasks, setSessionTasks] = useState<FocusSessionTask[]>([]);
  const [newTaskInput, setNewTaskInput] = useState<string>('');

  // Active Session Flow States
  const [isSessionActive, setIsSessionActive] = useState<boolean>(false);
  const [isOverlayOpen, setIsOverlayOpen] = useState<boolean>(false);
  const [timeLeftSeconds, setTimeLeftSeconds] = useState<number>(25 * 60);
  const [isOnBreak, setIsOnBreak] = useState<boolean>(false);
  const [breakSecondsLeft, setBreakSecondsLeft] = useState<number>(5 * 60);
  const [breaksRemaining, setBreaksRemaining] = useState<number>(2);
  const [cancelledMessage, setCancelledMessage] = useState<string | null>(null);

  // Completion Celebration State
  const [completedSession, setCompletedSession] = useState<FocusSession | null>(null);
  const [openJournalModalTrigger, setOpenJournalModalTrigger] = useState<boolean>(false);

  // Guard to prevent duplicate completion fires
  const completingRef = useRef<boolean>(false);

  // Daily target hours
  const [dailyTargetHours, setDailyTargetHours] = useState<number>(() => {
    try {
      const stored = localStorage.getItem('trmez_focus_daily_target_v1');
      return stored ? Number(stored) || 2 : 2;
    } catch {
      return 2;
    }
  });

  // Audio feedback & ambient soundscapes
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [activeSound, setActiveSound] = useState<'rain' | 'fire' | 'waves' | 'cafe' | 'none'>('none');
  const [soundVol] = useState<number>(0.3);

  const handleToggleAmbient = (type: 'rain' | 'fire' | 'waves' | 'cafe') => {
    if (activeSound === type) {
      ambientSound.stop();
      setActiveSound('none');
    } else {
      ambientSound.play(type, soundVol);
      setActiveSound(type);
    }
  };

  const handleStopAmbient = () => {
    ambientSound.stop();
    setActiveSound('none');
  };

  useEffect(() => {
    return () => {
      ambientSound.stop();
    };
  }, []);

  // User Sessions State (Single source of truth synced with Supabase)
  const [allUserSessions, setAllUserSessions] = useState<FocusSession[]>(() => {
    if (!user || user.isGuest) return [];
    return loadStoredFocusSessions();
  });

  const [todaySessions, setTodaySessions] = useState<FocusSession[]>(() => {
    if (!user || user.isGuest) return [];
    const today = getTodayISODate();
    return loadStoredFocusSessions().filter(s => s.date === today);
  });

  const handleUpdateDailyTarget = (hours: number) => {
    setDailyTargetHours(hours);
    try {
      localStorage.setItem('trmez_focus_daily_target_v1', String(hours));
    } catch {
      // Ignore
    }
  };

  // Global wipe event listener
  useEffect(() => {
    const handleWipe = () => {
      setAllUserSessions([]);
      setTodaySessions([]);
      setSubjects(DEFAULT_FOCUS_SUBJECTS);
      setSelectedSubject(DEFAULT_FOCUS_SUBJECTS[0] || 'عام');
    };
    window.addEventListener('trmez_wipe_user_data', handleWipe);
    return () => window.removeEventListener('trmez_wipe_user_data', handleWipe);
  }, []);

  // Wipe when user becomes null or guest
  useEffect(() => {
    if (!user || user.isGuest) {
      setAllUserSessions([]);
      setTodaySessions([]);
      setSubjects(DEFAULT_FOCUS_SUBJECTS);
      setSelectedSubject(DEFAULT_FOCUS_SUBJECTS[0] || 'عام');
    }
  }, [user]);

  // Fetch sessions & subjects from Supabase on mount / user change
  useEffect(() => {
    if (!user?.id || user.isGuest) return;
    let isMounted = true;

    fetchUserFocusSessions(user.id).then((remoteSessions) => {
      if (!isMounted) return;
      const cleanSessions = (remoteSessions || []).filter(s =>
        !['focus-1', 'focus-2', 'focus-3', 'focus-4'].includes(s.id)
      );
      saveStoredFocusSessions(cleanSessions);
      setAllUserSessions(cleanSessions);
      const today = getTodayISODate();
      setTodaySessions(cleanSessions.filter(s => s.date === today));
    });

    fetchUserFocusSubjects(user.id).then((remoteSubjects) => {
      if (!isMounted) return;
      if (remoteSubjects && remoteSubjects.length > 0) {
        setSubjects(remoteSubjects);
        saveStoredFocusSubjects(remoteSubjects);
        setSelectedSubject(prev => (remoteSubjects.includes(prev) ? prev : remoteSubjects[0]));
      }
    });

    return () => {
      isMounted = false;
    };
  }, [user?.id, user?.isGuest]);

  // Synthesize soft, relaxing Tibetan chime
  const playChimeSound = useCallback(() => {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(528, now);
      gain1.gain.setValueAtTime(0, now);
      gain1.gain.linearRampToValueAtTime(0.3, now + 0.05);
      gain1.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 3.3);

      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(1056, now + 0.1);
      gain2.gain.setValueAtTime(0, now + 0.1);
      gain2.gain.linearRampToValueAtTime(0.12, now + 0.15);
      gain2.gain.exponentialRampToValueAtTime(0.0001, now + 2.8);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.1);
      osc2.stop(now + 2.9);
    } catch {
      // AudioContext unavailable
    }
  }, [soundEnabled]);

  // Complete Work Session Handler
  const handleCompleteWorkSession = useCallback(() => {
    if (completingRef.current) return;
    completingRef.current = true;

    playChimeSound();

    try {
      confetti({
        particleCount: 65,
        spread: 75,
        origin: { y: 0.55 },
        colors: ['#D49838', '#F59E0B', '#10B981', '#E0A576']
      });
    } catch {
      // Ignore confetti errors
    }

    const fullSubject = selectedSubject + (sessionIntention.trim() ? ` — ${sessionIntention.trim()}` : '');
    const newSession: FocusSession = {
      id: `focus-${Date.now()}`,
      durationMinutes: workMinutes,
      sessionType: selectedType,
      subject: fullSubject,
      completedAt: new Date().toISOString(),
      date: getTodayISODate(),
      notes: '',
    };

    if (user?.id && !user.isGuest) {
      const existing = loadStoredFocusSessions();
      const updated = [newSession, ...existing];
      saveStoredFocusSessions(updated);
      setAllUserSessions(updated);
      setTodaySessions(prev => [newSession, ...prev]);
      saveUserFocusSession(user.id, newSession);
    }

    setIsSessionActive(false);
    setIsOverlayOpen(false);
    setIsOnBreak(false);
    setSessionIntention('');
    setSessionTasks([]);
    setCompletedSession(newSession);
  }, [playChimeSound, selectedSubject, sessionIntention, workMinutes, selectedType, user]);

  // Countdown Interval
  useEffect(() => {
    if (!isSessionActive) return;

    const interval = setInterval(() => {
      if (isOnBreak) {
        setBreakSecondsLeft(prev => {
          if (prev <= 1) {
            playChimeSound();
            setIsOnBreak(false);
            return 5 * 60;
          }
          return prev - 1;
        });
      } else {
        setTimeLeftSeconds(prev => (prev <= 1 ? 0 : prev - 1));
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [isSessionActive, isOnBreak, playChimeSound]);

  // Detect 00:00 work countdown completion cleanly
  useEffect(() => {
    if (isSessionActive && !isOnBreak && timeLeftSeconds === 0) {
      handleCompleteWorkSession();
    }
  }, [isSessionActive, isOnBreak, timeLeftSeconds, handleCompleteWorkSession]);

  // Start Session CTA
  const handleStartSession = () => {
    if (!user || user.isGuest) {
      onRequireAuth?.();
      return;
    }
    completingRef.current = false;
    setCancelledMessage(null);
    setTimeLeftSeconds(workMinutes * 60);
    setBreakSecondsLeft(5 * 60);
    setBreaksRemaining(2);
    setIsOnBreak(false);
    setIsSessionActive(true);
    setIsOverlayOpen(true);
  };

  // End Session Early (Strict Mode: discards elapsed time)
  const handleConfirmEndSession = () => {
    setIsSessionActive(false);
    setIsOverlayOpen(false);
    setIsOnBreak(false);
    setTimeLeftSeconds(workMinutes * 60);
    setCancelledMessage(getTranslation('focus_cancelled_notice', lang));
    setTimeout(() => {
      setCancelledMessage(null);
    }, 5000);
  };

  // Take a 5-min Break during Active Session
  const handleStartBreak = () => {
    if (breaksRemaining <= 0 || isOnBreak) return;
    setBreaksRemaining(prev => Math.max(0, prev - 1));
    setBreakSecondsLeft(5 * 60);
    setIsOnBreak(true);
  };

  const handleResumeFromBreak = () => {
    setIsOnBreak(false);
  };

  // Save/Update Reflection Notes in LocalStorage + Supabase
  const handleUpdateSessionNotes = async (sessionId: string, notes: string) => {
    setAllUserSessions(prev => {
      const updated = prev.map(s => (s.id === sessionId ? { ...s, notes } : s));
      saveStoredFocusSessions(updated);
      return updated;
    });
    setTodaySessions(prev => prev.map(s => (s.id === sessionId ? { ...s, notes } : s)));
    setCompletedSession(prev => (prev && prev.id === sessionId ? { ...prev, notes } : prev));

    if (user?.id && !user.isGuest) {
      await updateUserFocusSessionNotes(user.id, sessionId, notes);
    }
  };

  // Delete a Focus Session from Supabase & Local
  const handleDeleteSession = async (sessionId: string) => {
    setAllUserSessions(prev => {
      const updated = prev.filter(s => s.id !== sessionId);
      saveStoredFocusSessions(updated);
      return updated;
    });
    setTodaySessions(prev => prev.filter(s => s.id !== sessionId));

    if (user?.id && !user.isGuest) {
      await deleteUserFocusSession(user.id, sessionId);
    }
  };

  // Session Tasks Handlers
  const handleAddTask = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setSessionTasks(prev => [...prev, { id: `task-${Date.now()}`, text: trimmed, done: false }]);
  };

  const handleToggleTask = (id: string) => {
    setSessionTasks(prev => prev.map(t => (t.id === id ? { ...t, done: !t.done } : t)));
  };

  const handleDeleteTask = (id: string) => {
    setSessionTasks(prev => prev.filter(t => t.id !== id));
  };

  const handleSetupAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskInput.trim()) return;
    handleAddTask(newTaskInput);
    setNewTaskInput('');
  };

  // Adjust duration
  const handleSetWorkMinutes = (mins: number) => {
    if (isSessionActive) return;
    const clamped = Math.max(5, Math.min(180, mins));
    setWorkMinutes(clamped);
    setTimeLeftSeconds(clamped * 60);
  };

  // Subject management
  const handleAddSubject = async () => {
    if (!user || user.isGuest) {
      onRequireAuth?.();
      return;
    }
    const trimmed = newSubjectName.trim();
    if (!trimmed || subjects.includes(trimmed)) return;
    const updated = [...subjects, trimmed];
    setSubjects(updated);
    saveStoredFocusSubjects(updated);
    setSelectedSubject(trimmed);
    setNewSubjectName('');
    setIsAddingSubject(false);
    if (user?.id) {
      await saveUserFocusSubjects(user.id, updated);
    }
  };

  const handleDeleteSubject = async (subjToDelete: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user || user.isGuest) {
      onRequireAuth?.();
      return;
    }
    if (subjects.length <= 1) return;
    const updated = subjects.filter(s => s !== subjToDelete);
    setSubjects(updated);
    saveStoredFocusSubjects(updated);
    if (selectedSubject === subjToDelete) {
      setSelectedSubject(updated[0] || 'عام');
    }
    if (user?.id) {
      await saveUserFocusSubjects(user.id, updated);
    }
  };

  // Daily Progress Metrics
  const totalTodayMinutes = todaySessions.reduce((sum, s) => sum + s.durationMinutes, 0);
  const targetTotalMinutes = dailyTargetHours * 60;
  const progressPercent = Math.min(100, Math.round((totalTodayMinutes / targetTotalMinutes) * 100));

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6 animate-fade-in pb-24 select-none">
      {/* =================================================================== */}
      {/* 1. Top Header Banner */}
      {/* =================================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 sm:p-6 rounded-3xl bg-[var(--color-bg-surface)] dark:bg-[var(--color-bg-card)] border border-[var(--color-border-subtle)] shadow-subtle dark:shadow-subtle-dark">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Flame className="w-5 h-5 text-[var(--color-accent-warm)]" />
            <h2 className="text-xl md:text-2xl font-display font-bold text-[var(--color-text-primary)]">
              {getTranslation('focus_title', lang)}
            </h2>
          </div>
          <p className="text-xs text-[var(--color-text-muted)] font-text">
            {getTranslation('focus_subtitle', lang)}
          </p>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-black/[0.04] dark:bg-[var(--color-bg-surface)] border border-[var(--color-border-subtle)] text-xs">
            <Clock className="w-4 h-4 text-[var(--color-accent-warm)]" />
            <span className="font-semibold text-[var(--color-text-primary)]">
              {isEn ? `Today: ${totalTodayMinutes} mins` : `اليوم: ${toArabicNumerals(totalTodayMinutes)} دقيقة`}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSoundEnabled(prev => !prev)}
            className="p-2 rounded-2xl bg-black/[0.04] dark:bg-[var(--color-bg-surface)] border border-[var(--color-border-subtle)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
            title={soundEnabled ? 'كتم جرس النهاية' : 'تفعيل جرس النهاية'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-[var(--color-accent-warm)]" /> : <VolumeX className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* Minimized Active Session Live Banner (if minimized while running) */}
      {/* =================================================================== */}
      <AnimatePresence>
        {isSessionActive && !isOverlayOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-[#2B2017] to-[#1D1712] border border-[#C88855]/45 text-white shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#C88855]/20 border border-[#C88855]/40 flex items-center justify-center shrink-0">
                <span className="w-3 h-3 rounded-full bg-[#E0A576] animate-pulse" />
              </div>
              <div>
                <div className="text-sm font-display font-bold flex items-center gap-2">
                  <span>{isOnBreak ? (isEn ? 'Break Running' : 'استراحة شغّالة') : (isEn ? 'Focus Session Active' : 'جلسة التركيز شغّالة الآن')}</span>
                  <span className="font-mono text-[#E0A576] bg-black/30 px-2 py-0.5 rounded-lg text-xs">
                    {formatTimerDisplay(isOnBreak ? breakSecondsLeft : timeLeftSeconds, isEn)}
                  </span>
                </div>
                <p className="text-xs text-[#C5B8AA] mt-0.5">
                  {selectedSubject} • {SESSION_TYPES.find(t => t.id === selectedType)?.[isEn ? 'labelEn' : 'labelAr']}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOverlayOpen(true)}
              className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#C88855] to-[#D4976C] text-[#15120F] text-xs font-black flex items-center justify-center gap-2 shadow-md hover:brightness-105 transition-all"
            >
              <Maximize2 className="w-4 h-4" />
              <span>{isEn ? 'Return to Session View' : 'فتح شاشة الجلسة'}</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Cancelled Session Strict Alert */}
      <AnimatePresence>
        {cancelledMessage && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-500 text-xs flex items-center gap-3 shadow-xs"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="font-semibold">{cancelledMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* =================================================================== */}
      {/* 2. Daily Focus Target Progress Card */}
      {/* =================================================================== */}
      <div className="relative overflow-hidden p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-[var(--color-bg-surface)] via-[var(--color-bg-card)] to-[var(--color-bg-base)] border border-amber-500/25 shadow-lg space-y-4">
        <div
          className="absolute -top-16 right-1/4 w-80 h-28 rounded-full bg-amber-500/10 blur-3xl pointer-events-none"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className={cn(
              "w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border transition-all",
              progressPercent >= 100
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-500"
                : "bg-gradient-to-tr from-amber-500/20 to-amber-500/5 border-amber-500/30 text-amber-500"
            )}>
              {progressPercent >= 100 ? <Crown className="w-5 h-5 animate-bounce" /> : <Target className="w-5 h-5" />}
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-display font-bold text-[var(--color-text-primary)]">
                  {isEn ? 'Daily Focus Target' : 'الهدف اليومي لساعات التركيز'}
                </h3>
                <span className={cn(
                  "px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold border",
                  progressPercent >= 100
                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                    : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                )}>
                  {isEn ? `${progressPercent}%` : `${toArabicNumerals(progressPercent)}٪ منجز`}
                </span>
              </div>
              <p className="text-[11px] text-[var(--color-text-muted)]">
                {progressPercent >= 100
                  ? (isEn ? 'Goal conquered today! ✦' : 'إنجاز استثنائي! حققت هدف اليوم ببراعة ✦')
                  : (isEn
                    ? `Logged ${totalTodayMinutes}m of ${targetTotalMinutes}m • ${Math.max(0, targetTotalMinutes - totalTodayMinutes)}m left`
                    : `المسجل: ${toArabicNumerals(totalTodayMinutes)} د من ${toArabicNumerals(targetTotalMinutes)} د • متبقي ${toArabicNumerals(Math.max(0, targetTotalMinutes - totalTodayMinutes))} دقيقة`)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-semibold text-[var(--color-text-muted)]">
              {isEn ? 'Goal:' : 'الهدف:'}
            </span>
            {[1, 2, 3, 4, 6, 8].map(hours => (
              <button
                key={hours}
                type="button"
                onClick={() => handleUpdateDailyTarget(hours)}
                className={cn(
                  "px-2.5 py-1 rounded-xl text-xs font-bold transition-all border",
                  dailyTargetHours === hours
                    ? "bg-gradient-to-r from-amber-500 to-amber-600 text-black border-amber-400 font-black shadow-xs scale-105"
                    : "bg-black/[0.03] dark:bg-white/[0.04] border-[var(--color-border-subtle)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                )}
              >
                {isEn ? `${hours}h` : `${toArabicNumerals(hours)} س`}
              </button>
            ))}
          </div>
        </div>

        <div className="w-full h-2.5 rounded-full bg-black/[0.06] dark:bg-white/[0.08] p-0.5 overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${Math.min(100, progressPercent)}%` }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
            className={cn(
              "h-full rounded-full",
              progressPercent >= 100
                ? "bg-gradient-to-r from-emerald-500 to-teal-400"
                : "bg-gradient-to-r from-[#B87B22] via-[#D49838] to-[#F59E0B]"
            )}
          />
        </div>
      </div>

      {/* =================================================================== */}
      {/* 3. Clean Session Setup Card (بدون الدائرة الثابتة الكبيرة) */}
      {/* =================================================================== */}
      <div className="p-5 sm:p-7 rounded-3xl bg-[var(--color-bg-surface)] dark:bg-[var(--color-bg-card)] border border-[var(--color-border-subtle)] shadow-xl space-y-6 relative overflow-hidden">
        <div
          className="absolute -top-24 inset-x-1/4 h-56 rounded-full opacity-25 blur-3xl pointer-events-none"
          style={{ background: 'radial-gradient(circle, var(--color-accent-warm) 0%, transparent 70%)' }}
          aria-hidden="true"
        />

        {/* Setup Title + Chosen Duration Preview */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-black/[0.06] dark:border-white/[0.06]">
          <div>
            <h3 className="text-lg font-display font-bold text-[var(--color-text-primary)] flex items-center gap-2">
              <Sparkles className="w-4.5 h-4.5 text-[var(--color-accent-warm)]" />
              <span>{isEn ? 'Prepare Your Focus Session' : 'تجهيز جلسة التركيز'}</span>
            </h3>
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
              {isEn ? 'Choose duration, session type, subject, and tasks, then enter full focus mode.' : 'اختر المدة ونوع الجلسة والمادة، ثم ادخل إلى عالم التركيز الكامل.'}
            </p>
          </div>

          <div className="px-4 py-2 rounded-2xl bg-[#C88855]/15 border border-[#C88855]/35 text-center">
            <span className="text-xl sm:text-2xl font-mono font-black text-[var(--color-accent-warm)]">
              {isEn ? `${workMinutes} min` : `${toArabicNumerals(workMinutes)} دقيقة`}
            </span>
          </div>
        </div>

        {/* Step A: Duration Selector */}
        <div className="relative z-10 space-y-2.5">
          <label className="text-xs font-bold text-[var(--color-text-secondary)] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[var(--color-accent-warm)]" />
            <span>{isEn ? 'Session Duration' : 'مدة الجلسة'}</span>
          </label>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => handleSetWorkMinutes(workMinutes - 5)}
              disabled={isSessionActive}
              className="px-3 py-2 rounded-2xl text-xs font-bold border border-[var(--color-border-subtle)] bg-black/[0.02] dark:bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] disabled:opacity-40 transition-all"
            >
              {isEn ? '-5m' : '-٥ د'}
            </button>

            {[15, 25, 45, 60, 90].map(mins => (
              <button
                key={mins}
                type="button"
                onClick={() => handleSetWorkMinutes(mins)}
                disabled={isSessionActive}
                className={cn(
                  "px-4 py-2 rounded-2xl text-xs sm:text-sm font-bold border transition-all active:scale-95 disabled:opacity-50",
                  workMinutes === mins
                    ? "bg-gradient-to-r from-[#C88855] to-[#B06F3E] text-white border-[#C88855] shadow-sm"
                    : "border-[var(--color-border-subtle)] bg-black/[0.02] dark:bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:border-[#C88855]/40"
                )}
              >
                {isEn ? `${mins}m` : `${toArabicNumerals(mins)} د`}
              </button>
            ))}

            <button
              type="button"
              onClick={() => handleSetWorkMinutes(workMinutes + 5)}
              disabled={isSessionActive}
              className="px-3 py-2 rounded-2xl text-xs font-bold border border-[var(--color-border-subtle)] bg-black/[0.02] dark:bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] disabled:opacity-40 transition-all"
            >
              {isEn ? '+5m' : '+٥ د'}
            </button>
          </div>
        </div>

        {/* Step B: Session Type & Subject Grid */}
        <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Session Type */}
          <div className="space-y-2.5">
            <label className="text-xs font-bold text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[var(--color-accent-warm)]" />
              <span>{isEn ? 'Session Type' : 'نوع الجلسة'}</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              {SESSION_TYPES.map(type => {
                const Icon = type.icon;
                const isSelected = selectedType === type.id;
                return (
                  <button
                    key={type.id}
                    type="button"
                    onClick={() => setSelectedType(type.id)}
                    className={cn(
                      "flex items-center gap-2.5 p-3 rounded-2xl border text-start transition-all",
                      isSelected
                        ? "bg-[var(--color-active-card)] text-[var(--color-text-primary)] border-[1.5px] border-[var(--color-active-border)] shadow-xs font-bold"
                        : "bg-black/[0.02] dark:bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] border-[var(--color-border-subtle)] hover:border-[var(--color-active-border)]/40"
                    )}
                  >
                    <Icon className={cn("w-4 h-4", isSelected ? "text-[var(--color-accent-warm)]" : "text-[#8C8476]")} />
                    <span className="text-xs">{isEn ? type.labelEn : type.labelAr}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Subject / Field */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[var(--color-text-secondary)] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[var(--color-accent-warm)]" />
                <span>{isEn ? 'Subject / Field' : 'المادة أو المجال'}</span>
              </label>

              {!isAddingSubject && (
                <button
                  type="button"
                  onClick={() => setIsAddingSubject(true)}
                  className="text-[11px] text-[var(--color-accent-warm)] hover:underline font-bold flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>{isEn ? 'Add Subject' : 'إضافة مادة'}</span>
                </button>
              )}
            </div>

            {isAddingSubject && (
              <div className="flex items-center gap-2 p-2 rounded-2xl bg-black/[0.03] dark:bg-[var(--color-bg-surface)] border border-[var(--color-border-subtle)] animate-fade-in">
                <input
                  type="text"
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  placeholder={isEn ? 'Subject name...' : 'اسم المادة (برمجة، فيزياء...)'}
                  autoFocus
                  className="flex-1 px-2.5 py-1 text-xs bg-transparent text-[var(--color-text-primary)] placeholder-[var(--color-text-muted)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddSubject}
                  className="px-3 py-1 rounded-xl bg-[var(--color-accent-warm)] text-white text-xs font-bold"
                >
                  {isEn ? 'Save' : 'حفظ'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsAddingSubject(false)}
                  className="px-2 py-1 text-xs text-[var(--color-text-muted)]"
                >
                  {isEn ? 'Cancel' : 'إلغاء'}
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {subjects.map(subj => {
                const isSelected = selectedSubject === subj;
                return (
                  <div
                    key={subj}
                    onClick={() => setSelectedSubject(subj)}
                    className={cn(
                      "group flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs cursor-pointer transition-all",
                      isSelected
                        ? "bg-[var(--color-accent-warm)] text-white border-[var(--color-accent-warm)] font-semibold shadow-xs"
                        : "bg-black/[0.02] dark:bg-[var(--color-bg-surface)] text-[var(--color-text-secondary)] border-[var(--color-border-subtle)] hover:border-[var(--color-active-border)]/40"
                    )}
                  >
                    <span>{subj}</span>
                    {subjects.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSubject(subj, e)}
                        className={cn(
                          "opacity-0 group-hover:opacity-100 transition-opacity",
                          isSelected ? "text-white/80 hover:text-white" : "text-rose-500"
                        )}
                        title="حذف"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Step C: Optional Intention & Session Tasks Checklist */}
        <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-black/[0.05] dark:border-white/[0.05]">
          {/* Session Intention */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <span>🎯</span>
              <span>{isEn ? 'Session Intention (Optional)' : 'هدف الجلسة المختصر (اختياري)'}</span>
            </label>
            <input
              type="text"
              value={sessionIntention}
              onChange={(e) => setSessionIntention(e.target.value)}
              placeholder={getTranslation('focus_intention_placeholder', lang)}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-black/[0.03] dark:bg-black/30 border border-[var(--color-border-subtle)] text-xs text-[var(--color-text-primary)] placeholder-[var(--color-text-muted)] focus:outline-none focus:border-amber-500/50"
            />
          </div>

          {/* Session Tasks Setup */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <ListTodo className="w-3.5 h-3.5 text-[var(--color-accent-warm)]" />
              <span>{isEn ? 'Session Tasks (Optional)' : 'مهام الجلسة (اختياري)'}</span>
            </label>
            <form onSubmit={handleSetupAddTask} className="flex items-center gap-2">
              <input
                type="text"
                value={newTaskInput}
                onChange={(e) => setNewTaskInput(e.target.value)}
                placeholder={isEn ? 'Add a checklist item...' : 'أضف مهمة سريعة لهذه الجلسة...'}
                className="flex-1 px-3.5 py-2.5 rounded-2xl bg-black/[0.03] dark:bg-black/30 border border-[var(--color-border-subtle)] text-xs text-[var(--color-text-primary)] placeholder-[var(--color-text-muted)] focus:outline-none focus:border-amber-500/50"
              />
              <button
                type="submit"
                className="px-3.5 py-2.5 rounded-2xl bg-black/[0.06] dark:bg-white/[0.08] hover:bg-[#C88855]/20 text-xs font-bold text-[var(--color-text-primary)] transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
            </form>

            {sessionTasks.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {sessionTasks.map(task => (
                  <span
                    key={task.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] font-semibold text-[var(--color-text-primary)]"
                  >
                    <CheckCircle2 className="w-3 h-3 text-amber-500" />
                    <span>{task.text}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteTask(task.id)}
                      className="text-rose-400 hover:text-rose-500"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Step D: Ambient Sounds Pre-selector */}
        <div className="relative z-10 flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-black/[0.05] dark:border-white/[0.05]">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-semibold text-[var(--color-text-muted)]">
              {isEn ? 'Ambient Sound:' : 'أجواء صوتية:'}
            </span>
            {[
              { id: 'rain', label: isEn ? 'Rain' : 'مطر', icon: CloudRain },
              { id: 'fire', label: isEn ? 'Fireplace' : 'موقد', icon: Flame },
              { id: 'waves', label: isEn ? 'Waves' : 'أمواج', icon: Waves },
              { id: 'cafe', label: isEn ? 'Cafe' : 'مقهى', icon: Coffee },
            ].map(({ id, label, icon: Icon }) => {
              const isActive = activeSound === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleToggleAmbient(id as 'rain' | 'fire' | 'waves' | 'cafe')}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all",
                    isActive
                      ? "bg-amber-500 text-black border-amber-400 font-bold"
                      : "bg-black/[0.02] dark:bg-[var(--color-bg-surface)] border-[var(--color-border-subtle)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                  )}
                >
                  <Icon className={cn("w-3.5 h-3.5", isActive ? "text-black" : "text-amber-500")} />
                  <span>{label}</span>
                </button>
              );
            })}
            {activeSound !== 'none' && (
              <button
                type="button"
                onClick={handleStopAmbient}
                className="text-[11px] text-rose-500 hover:underline px-1 font-semibold"
              >
                {isEn ? 'Stop' : 'إيقاف'}
              </button>
            )}
          </div>
        </div>

        {/* Primary CTA Button: ابدأ الجلسة */}
        <div className="relative z-10 pt-2 space-y-2.5">
          {isSessionActive ? (
            <button
              type="button"
              onClick={() => setIsOverlayOpen(true)}
              className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-[#C88855] to-[#D4976C] text-[#15120F] font-black text-base flex items-center justify-center gap-2.5 shadow-lg shadow-[#C88855]/25 hover:brightness-105 active:scale-[0.99] transition-all"
            >
              <Maximize2 className="w-5 h-5" />
              <span>
                {isEn
                  ? `Resume Active Session (${formatTimerDisplay(timeLeftSeconds, true)})`
                  : `متابعة الجلسة الشغّالة (${formatTimerDisplay(timeLeftSeconds, false)})`}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStartSession}
              className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-[#B87B22] via-[#C88855] to-[#D49838] text-white font-black text-base flex items-center justify-center gap-2.5 shadow-lg shadow-amber-500/20 hover:brightness-105 active:scale-[0.99] transition-all"
            >
              <Play className="w-5 h-5 fill-current" />
              <span>{isEn ? 'Start Session' : 'ابدأ الجلسة'}</span>
            </button>
          )}

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-[var(--color-text-muted)] text-center">
            <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>{getTranslation('focus_strict_warning', lang)}</span>
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* 4. Focus Analytics Grid (اليوم | الأسبوع | الشهر | السنة + المواد + دفتر الجلسات) */}
      {/* =================================================================== */}
      <FocusAnalyticsGrid
        sessions={allUserSessions}
        lang={lang}
        user={user}
        onUpdateSessionNotes={handleUpdateSessionNotes}
        onDeleteSession={handleDeleteSession}
        externalOpenJournal={openJournalModalTrigger}
        onCloseExternalJournal={() => setOpenJournalModalTrigger(false)}
      />

      {/* =================================================================== */}
      {/* 5. Active Focus Session Fullscreen Portal Overlay */}
      {/* =================================================================== */}
      <FocusActiveOverlay
        isOpen={isSessionActive && isOverlayOpen}
        isOnBreak={isOnBreak}
        breakSecondsLeft={breakSecondsLeft}
        breaksRemaining={breaksRemaining}
        timeLeftSeconds={timeLeftSeconds}
        totalSeconds={workMinutes * 60}
        selectedType={selectedType}
        selectedSubject={selectedSubject}
        sessionIntention={sessionIntention}
        tasks={sessionTasks}
        onAddTask={handleAddTask}
        onToggleTask={handleToggleTask}
        onDeleteTask={handleDeleteTask}
        activeSound={activeSound}
        onToggleAmbient={handleToggleAmbient}
        onStopAmbient={handleStopAmbient}
        onStartBreak={handleStartBreak}
        onResumeFromBreak={handleResumeFromBreak}
        onMinimize={() => setIsOverlayOpen(false)}
        onConfirmEndSession={handleConfirmEndSession}
        lang={lang}
      />

      {/* =================================================================== */}
      {/* 6. Session Completion Celebration & Reflection Screen Portal */}
      {/* =================================================================== */}
      <FocusCompletionOverlay
        completedSession={completedSession}
        onSaveReflection={handleUpdateSessionNotes}
        onStartNewSession={() => {
          setCompletedSession(null);
        }}
        onOpenSessionsLog={() => {
          setCompletedSession(null);
          setOpenJournalModalTrigger(true);
        }}
        onClose={() => {
          setCompletedSession(null);
        }}
        lang={lang}
      />
    </div>
  );
};
