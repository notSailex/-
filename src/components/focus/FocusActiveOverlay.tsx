import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { FocusSession, FocusSessionTask, FocusSessionType } from '../../types/journal';
import { toArabicNumerals, cn } from '../../lib/utils';
import {
  X,
  Volume2,
  VolumeX,
  PenTool,
  Hourglass,
  CheckCircle2,
  Coffee,
  Sparkles,
  Plus,
  Trash2,
  BookOpen,
  Briefcase,
  GraduationCap,
  Heart,
  CloudRain,
  Flame,
  Waves,
  Check,
  BookMarked,
  Sprout,
  RotateCcw,
  ArrowRight
} from 'lucide-react';

interface FocusActiveOverlayProps {
  isOpen: boolean;
  isOnBreak: boolean;
  breakSecondsLeft: number;
  breaksRemaining: number;
  timeLeftSeconds: number;
  totalSeconds: number;
  selectedType: FocusSessionType;
  selectedSubject: string;
  sessionIntention: string;
  tasks: FocusSessionTask[];
  onAddTask: (text: string) => void;
  onToggleTask: (id: string) => void;
  onDeleteTask: (id: string) => void;
  activeSound: 'rain' | 'fire' | 'waves' | 'cafe' | 'none';
  onToggleAmbient: (type: 'rain' | 'fire' | 'waves' | 'cafe') => void;
  onStopAmbient: () => void;
  onStartBreak: () => void;
  onResumeFromBreak: () => void;
  onMinimize: () => void;
  onConfirmEndSession: () => void;
  lang: 'ar' | 'en';
}

const SESSION_TYPE_INFO: Record<FocusSessionType, { labelAr: string; labelEn: string; icon: React.ElementType }> = {
  study: { labelAr: 'مذاكرة', labelEn: 'Study', icon: GraduationCap },
  work: { labelAr: 'عمل', labelEn: 'Work', icon: Briefcase },
  reading: { labelAr: 'قراءة', labelEn: 'Reading', icon: BookOpen },
  meditation: { labelAr: 'تأمل', labelEn: 'Meditation', icon: Heart },
};

const formatDisplayTime = (secs: number, isEn: boolean) => {
  const m = Math.floor(Math.max(0, secs) / 60);
  const s = Math.max(0, secs) % 60;
  const formatted = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return isEn ? formatted : toArabicNumerals(formatted);
};

export const FocusActiveOverlay: React.FC<FocusActiveOverlayProps> = ({
  isOpen,
  isOnBreak,
  breakSecondsLeft,
  breaksRemaining,
  timeLeftSeconds,
  totalSeconds,
  selectedType,
  selectedSubject,
  sessionIntention,
  tasks,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  activeSound,
  onToggleAmbient,
  onStopAmbient,
  onStartBreak,
  onResumeFromBreak,
  onMinimize,
  onConfirmEndSession,
  lang,
}) => {
  const [showSoundsDrawer, setShowSoundsDrawer] = useState(false);
  const [showTasksDrawer, setShowTasksDrawer] = useState(false);
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [newTaskText, setNewTaskText] = useState('');

  // Lock background body scroll while overlay is visible
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  const isEn = lang === 'en';
  const typeInfo = SESSION_TYPE_INFO[selectedType] || SESSION_TYPE_INFO.study;
  const TypeIcon = typeInfo.icon;

  // Progress calculation for SVG ring + orbiting indicator dot
  const displaySecs = isOnBreak ? breakSecondsLeft : timeLeftSeconds;
  const denominator = isOnBreak ? 5 * 60 : Math.max(1, totalSeconds);
  const progressRatio = Math.max(0, Math.min(1, displaySecs / denominator));

  const size = 250;
  const center = size / 2;
  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - progressRatio * circumference;

  // Knob coordinates (SVG is rotated -90deg or calculated directly from top -PI/2)
  // Using top = -PI/2, sweeping clockwise as progressRatio goes from 1 down to 0:
  const angleRad = -Math.PI / 2 + progressRatio * 2 * Math.PI;
  const knobX = center + radius * Math.cos(angleRad);
  const knobY = center + radius * Math.sin(angleRad);

  const completedTasksCount = tasks.filter(t => t.done).length;

  const handleTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskText.trim()) return;
    onAddTask(newTaskText.trim());
    setNewTaskText('');
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[99999] w-screen h-screen bg-[#15120F] text-[#F5EFE6] flex flex-col justify-between p-4 sm:p-6 md:p-8 select-none overflow-y-auto animate-fade-in"
      style={{ direction: isEn ? 'ltr' : 'rtl' }}
    >
      {/* Subtle warm atmospheric dust dots */}
      <div
        className="fixed inset-0 pointer-events-none opacity-40"
        style={{
          backgroundImage: 'radial-gradient(circle at 50% 25%, rgba(200, 136, 85, 0.14) 0%, transparent 55%)',
        }}
        aria-hidden="true"
      />

      {/* =================================================================== */}
      {/* Top Bar: Minimize (X), Status Pill, Soundscapes & Quick Tasks */}
      {/* =================================================================== */}
      <div className="relative z-10 w-full max-w-lg mx-auto flex items-center justify-between gap-2 shrink-0">
        {/* Right (in RTL): Minimize / Close back to Focus hub */}
        <button
          type="button"
          onClick={onMinimize}
          className="w-10 h-10 rounded-2xl bg-[#221D18] hover:bg-[#2C251F] border border-white/10 flex items-center justify-center text-[#E8DFD3] transition-all active:scale-95"
          title={isEn ? 'Minimize session view' : 'تصغير وإخفاء مؤقتاً (تبقى الجلسة شغّالة)'}
        >
          <X className="w-4.5 h-4.5" />
        </button>

        {/* Center Status Badge: جلسة شغّالة */}
        <div className={cn(
          "flex items-center gap-2 px-4 py-1.5 rounded-full border text-xs font-bold shadow-sm transition-colors",
          isOnBreak
            ? "bg-emerald-950/60 border-emerald-500/35 text-emerald-300"
            : "bg-[#221D18] border-[#C88855]/30 text-[#EBD9C5]"
        )}>
          <span className={cn(
            "w-2.5 h-2.5 rounded-full animate-pulse",
            isOnBreak ? "bg-emerald-400 shadow-[0_0_8px_#34D399]" : "bg-[#C88855] shadow-[0_0_8px_#C88855]"
          )} />
          <span>
            {isOnBreak
              ? (isEn ? 'Short Break' : 'في استراحة قصيرة')
              : (isEn ? 'Active Session' : 'جلسة شغّالة')}
          </span>
        </div>

        {/* Left (in RTL): Soundscape + Tasks shortcut */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowSoundsDrawer(prev => !prev);
              setShowTasksDrawer(false);
            }}
            className={cn(
              "w-10 h-10 rounded-2xl border flex items-center justify-center transition-all active:scale-95",
              activeSound !== 'none' || showSoundsDrawer
                ? "bg-[#C88855] text-[#15120F] border-[#E2A97E]"
                : "bg-[#221D18] hover:bg-[#2C251F] border-white/10 text-[#E8DFD3]"
            )}
            title={isEn ? 'Ambient Sounds' : 'الأصوات المحيطية'}
          >
            {activeSound !== 'none' ? <Volume2 className="w-4.5 h-4.5" /> : <VolumeX className="w-4.5 h-4.5 opacity-80" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setShowTasksDrawer(prev => !prev);
              setShowSoundsDrawer(false);
            }}
            className={cn(
              "w-10 h-10 rounded-2xl border flex items-center justify-center transition-all active:scale-95 relative",
              showTasksDrawer || tasks.length > 0
                ? "bg-[#2C241D] border-[#C88855]/50 text-[#E2A97E]"
                : "bg-[#221D18] hover:bg-[#2C251F] border-white/10 text-[#E8DFD3]"
            )}
            title={isEn ? 'Session Tasks' : 'مهام الجلسة'}
          >
            <PenTool className="w-4 h-4" />
            {tasks.length > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#C88855] text-[#15120F] text-[9px] font-black flex items-center justify-center">
                {isEn ? tasks.length : toArabicNumerals(tasks.length)}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Collapsible Ambient Sounds Drawer */}
      <AnimatePresence>
        {showSoundsDrawer && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="relative z-20 w-full max-w-lg mx-auto mt-2 p-3 rounded-2xl bg-[#221D18] border border-white/10 flex items-center justify-center gap-2 flex-wrap shadow-xl"
          >
            {[
              { id: 'rain', label: isEn ? 'Rain' : 'مطر', icon: CloudRain },
              { id: 'fire', label: isEn ? 'Fireplace' : 'موقد', icon: Flame },
              { id: 'waves', label: isEn ? 'Waves' : 'أمواج', icon: Waves },
              { id: 'cafe', label: isEn ? 'Cafe' : 'مقهى', icon: Coffee },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onToggleAmbient(id as 'rain' | 'fire' | 'waves' | 'cafe')}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all",
                  activeSound === id
                    ? "bg-[#C88855] text-[#15120F] border-[#E2A97E]"
                    : "bg-white/5 border-white/10 text-[#D3C7B8] hover:text-white"
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
            {activeSound !== 'none' && (
              <button
                type="button"
                onClick={onStopAmbient}
                className="px-2.5 py-1.5 rounded-xl text-xs font-bold text-rose-400 hover:bg-rose-500/15 transition-colors"
              >
                {isEn ? 'Mute' : 'كتم'}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* =================================================================== */}
      {/* Main Center Stack: Timer Card + Details Card */}
      {/* =================================================================== */}
      <div className="relative z-10 w-full max-w-lg mx-auto my-auto py-3 space-y-3.5">
        {/* 1. Circular Timer Card */}
        <div className="p-5 sm:p-6 rounded-3xl bg-[#1D1915] border border-white/[0.08] shadow-2xl space-y-4">
          {/* Card Top Header: Type Pill & Subject/Intention */}
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5 text-start">
              <h3 className="text-base sm:text-lg font-display font-bold text-[#F5EFE6]">
                {selectedSubject}
              </h3>
              <p className="text-xs text-[#9C9184]">
                {sessionIntention.trim()
                  ? `🎯 ${sessionIntention.trim()}`
                  : (isEn ? 'Stay steady, great things grow bit by bit.' : 'كمّل، الإنجاز العظيم يبدأ بدقائق من الثبات.')}
              </p>
            </div>

            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2B231C] border border-[#C88855]/25 text-[#D89B6C] text-xs font-bold shrink-0">
              <TypeIcon className="w-3.5 h-3.5" />
              <span>{isEn ? typeInfo.labelEn : typeInfo.labelAr}</span>
            </div>
          </div>

          {/* Circular Countdown Dial */}
          <div className="flex flex-col items-center justify-center py-2">
            <div className="relative w-60 h-60 sm:w-64 sm:h-64 flex items-center justify-center">
              <svg className="w-full h-full" viewBox={`0 0 ${size} ${size}`}>
                <defs>
                  <linearGradient id="active-amber-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#A66B3E" />
                    <stop offset="100%" stopColor="#E0A576" />
                  </linearGradient>
                  <linearGradient id="active-emerald-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#10B981" />
                    <stop offset="100%" stopColor="#6EE7B7" />
                  </linearGradient>
                </defs>

                {/* Subtle watch face radial ticks */}
                {Array.from({ length: 12 }).map((_, i) => {
                  const a = (i * 30 * Math.PI) / 180;
                  const x1 = center + (radius - 11) * Math.cos(a);
                  const y1 = center + (radius - 11) * Math.sin(a);
                  const x2 = center + (radius - 5) * Math.cos(a);
                  const y2 = center + (radius - 5) * Math.sin(a);
                  return (
                    <line
                      key={i}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="rgba(255,255,255,0.08)"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  );
                })}

                {/* Inner Soft Circle Background */}
                <circle
                  cx={center}
                  cy={center}
                  r={radius - 6}
                  fill="rgba(20, 17, 14, 0.7)"
                />

                {/* Track Ring */}
                <circle
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="none"
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth="8"
                />

                {/* Animated Remaining Progress Ring (rotates from 12 o'clock) */}
                <circle
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="none"
                  stroke={isOnBreak ? 'url(#active-emerald-grad)' : 'url(#active-amber-grad)'}
                  strokeWidth="8"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                  transform={`rotate(-90 ${center} ${center})`}
                  className="transition-all duration-700 ease-linear"
                />

                {/* Glowing Orbiting Knob */}
                <circle
                  cx={knobX}
                  cy={knobY}
                  r="11"
                  fill={isOnBreak ? 'rgba(52, 211, 153, 0.28)' : 'rgba(200, 136, 85, 0.28)'}
                />
                <circle
                  cx={knobX}
                  cy={knobY}
                  r="6"
                  fill={isOnBreak ? '#34D399' : '#E0A576'}
                  stroke="#15120F"
                  strokeWidth="2"
                />
              </svg>

              {/* Center Emblem + Countdown Time inside Circle */}
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none pt-4">
                <div className={cn(
                  "w-11 h-11 rounded-2xl flex items-center justify-center mb-2 transition-colors",
                  isOnBreak ? "bg-emerald-500/15 text-emerald-400" : "bg-[#C88855]/15 text-[#E0A576]"
                )}>
                  {isOnBreak ? <Coffee className="w-5 h-5" /> : <Sprout className="w-5 h-5" />}
                </div>

                <div className="text-4xl sm:text-5xl font-mono font-black tracking-tight text-white">
                  {formatDisplayTime(displaySecs, isEn)}
                </div>

                {isOnBreak && (
                  <span className="mt-1.5 text-[11px] font-bold text-emerald-400">
                    {isEn ? 'Break Timer' : 'مؤقت الاستراحة'}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 2. Details Card below Timer (3-Column Info + Quick Tasks Drawer) */}
        <div className="p-4 sm:p-5 rounded-3xl bg-[#1D1915] border border-white/[0.08] shadow-xl space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-display font-bold text-[#F5EFE6]">
                <span>{isOnBreak ? (isEn ? 'Mindful Break' : 'استراحة تنفّس') : (isEn ? 'Session in Progress' : 'جلسة شغّالة')}</span>
              </div>
              <p className="text-[11px] text-[#9C9184] mt-0.5">
                {isOnBreak
                  ? (isEn ? 'Rest your eyes briefly, then return to complete your session.' : 'أرح ذهنك قليلاً ثم عُد لإكمال جلستك بنشاط.')
                  : (isEn ? 'Set distractions aside; every focused minute compounds.' : 'ضع مشتتاتك جانباً، وإنجازك يثمر مع كل دقيقة.')}
              </p>
            </div>
            <div className="w-8 h-8 rounded-full bg-[#2A221B] border border-[#C88855]/25 flex items-center justify-center text-[#C88855] shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 3-Column Metrics Row */}
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.06] text-center">
            {/* 1. Remaining Time */}
            <div className="flex flex-col items-center justify-center p-2 rounded-2xl bg-black/20">
              <Hourglass className="w-3.5 h-3.5 text-[#9C9184] mb-1" />
              <div className="text-xs sm:text-sm font-mono font-bold text-[#F5EFE6]">
                {formatDisplayTime(timeLeftSeconds, isEn)}
              </div>
              <div className="text-[10px] text-[#8A8075] mt-0.5">
                {isEn ? 'Remaining' : 'الباقي'}
              </div>
            </div>

            {/* 2. Subject / Field */}
            <div className="flex flex-col items-center justify-center p-2 rounded-2xl bg-black/20 min-w-0">
              <Sprout className="w-3.5 h-3.5 text-[#98B478] mb-1" />
              <div className="text-xs font-bold text-[#F5EFE6] truncate max-w-full px-1">
                {selectedSubject}
              </div>
              <div className="text-[10px] text-[#8A8075] mt-0.5">
                {isEn ? 'Subject' : 'المادة'}
              </div>
            </div>

            {/* 3. My Tasks Quick Toggle */}
            <button
              type="button"
              onClick={() => setShowTasksDrawer(prev => !prev)}
              className="flex flex-col items-center justify-center p-2 rounded-2xl bg-black/20 hover:bg-[#2A221B] border border-transparent hover:border-[#C88855]/35 transition-all"
            >
              <CheckCircle2 className={cn("w-3.5 h-3.5 mb-1", tasks.length > 0 ? "text-[#E0A576]" : "text-[#9C9184]")} />
              <div className="text-xs font-bold text-[#F5EFE6]">
                {tasks.length > 0
                  ? (isEn ? `${completedTasksCount}/${tasks.length}` : `${toArabicNumerals(completedTasksCount)}/${toArabicNumerals(tasks.length)}`)
                  : (isEn ? 'Add' : 'أضف')}
              </div>
              <div className="text-[10px] text-[#8A8075] mt-0.5">
                {isEn ? 'My Tasks' : 'مهامي'}
              </div>
            </button>
          </div>

          {/* Expandable Session Tasks Drawer inside Details Card */}
          <AnimatePresence>
            {showTasksDrawer && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden pt-2 border-t border-white/[0.06] space-y-2.5"
              >
                <form onSubmit={handleTaskSubmit} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newTaskText}
                    onChange={(e) => setNewTaskText(e.target.value)}
                    placeholder={isEn ? 'Add a task for this session...' : 'أضف مهمة تريد إنجازها الآن...'}
                    className="flex-1 px-3 py-2 rounded-xl bg-black/35 border border-white/10 text-xs text-white placeholder-white/40 focus:outline-none focus:border-[#C88855]"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-xl bg-[#C88855] text-[#15120F] text-xs font-bold hover:bg-[#D89B6C] transition-colors flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Add' : 'إضافة'}</span>
                  </button>
                </form>

                {tasks.length === 0 ? (
                  <p className="text-[11px] text-center text-[#8A8075] py-1">
                    {isEn ? 'No tasks added yet.' : 'لا توجد مهام مضافة لهذه الجلسة بعد.'}
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {tasks.map(task => (
                      <div
                        key={task.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-black/25 border border-white/[0.05]"
                      >
                        <button
                          type="button"
                          onClick={() => onToggleTask(task.id)}
                          className="flex items-center gap-2 text-start flex-1 min-w-0"
                        >
                          <span className={cn(
                            "w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors",
                            task.done ? "bg-emerald-500 border-emerald-400 text-black" : "border-white/25"
                          )}>
                            {task.done && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                          <span className={cn(
                            "text-xs truncate",
                            task.done ? "line-through text-white/40" : "text-[#F5EFE6]"
                          )}>
                            {task.text}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.id)}
                          className="text-white/30 hover:text-rose-400 p-1 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* =================================================================== */}
      {/* Bottom Controls: استراحة (Break) & أنهِ الجلسة (End Session) */}
      {/* =================================================================== */}
      <div className="relative z-10 w-full max-w-lg mx-auto shrink-0 space-y-2.5 pt-2">
        {confirmEndOpen ? (
          <div className="p-4 rounded-2xl bg-rose-950/50 border border-rose-500/40 space-y-3 animate-fade-in">
            <p className="text-xs text-rose-200 font-semibold text-center leading-relaxed">
              {isEn
                ? 'Ending the session before 100% completion will discard elapsed time. Are you sure?'
                : 'إنهاء الجلسة قبل اكتمالها لن يحتسب أي وقت في السجل. هل تريد الإنهاء بالفعل؟'}
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmEndOpen(false)}
                className="py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isEn ? 'Resume Focus' : 'تراجع (استكمال)'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmEndOpen(false);
                  onConfirmEndSession();
                }}
                className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors"
              >
                {isEn ? 'Yes, End Session' : 'نعم، أنهِ الجلسة'}
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {/* Break / Resume Button */}
            {isOnBreak ? (
              <button
                type="button"
                onClick={onResumeFromBreak}
                className="py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all active:scale-95"
              >
                <ArrowRight className="w-4 h-4" />
                <span>{isEn ? 'Back to Focus' : 'العودة للجلسة'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartBreak}
                disabled={breaksRemaining <= 0}
                className="py-3.5 px-4 rounded-2xl bg-[#C88855] hover:bg-[#D59663] disabled:opacity-40 disabled:pointer-events-none text-[#15120F] text-sm font-black flex items-center justify-center gap-2 shadow-lg shadow-[#C88855]/20 transition-all active:scale-95"
              >
                <Coffee className="w-4 h-4" />
                <span>{isEn ? 'Break' : 'استراحة'}</span>
                <span className="px-2 py-0.5 rounded-full bg-black/15 text-[10px] font-bold">
                  {isEn ? `${breaksRemaining} left` : `باقي ${toArabicNumerals(breaksRemaining)}`}
                </span>
              </button>
            )}

            {/* End Session Button */}
            <button
              type="button"
              onClick={() => setConfirmEndOpen(true)}
              className="py-3.5 px-4 rounded-2xl bg-[#26201B] hover:bg-[#312922] border border-white/10 text-[#E8DFD3] text-sm font-bold flex items-center justify-center gap-2 transition-all active:scale-95"
            >
              <X className="w-4 h-4" />
              <span>{isEn ? 'End Session' : 'أنهِ الجلسة'}</span>
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};

// ============================================================================
// Session Completion Celebration & Reflection Screen (شاشة اكتمال الجلسة)
// ============================================================================

interface FocusCompletionOverlayProps {
  completedSession: FocusSession | null;
  onSaveReflection: (sessionId: string, notes: string) => Promise<void>;
  onStartNewSession: () => void;
  onOpenSessionsLog: () => void;
  onClose: () => void;
  lang: 'ar' | 'en';
}

export const FocusCompletionOverlay: React.FC<FocusCompletionOverlayProps> = ({
  completedSession,
  onSaveReflection,
  onStartNewSession,
  onOpenSessionsLog,
  onClose,
  lang,
}) => {
  const [reflectionText, setReflectionText] = useState('');
  const [isNoteOpen, setIsNoteOpen] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (completedSession) {
      setReflectionText(completedSession.notes || '');
      setSavedSuccess(false);
      setIsNoteOpen(true);
    }
  }, [completedSession]);

  useEffect(() => {
    if (!completedSession) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [completedSession]);

  if (!completedSession || typeof document === 'undefined') return null;

  const isEn = lang === 'en';
  const durationLabel = isEn
    ? `Focused for ${completedSession.durationMinutes} min${completedSession.durationMinutes === 1 ? '' : 's'}`
    : `ركّزت ${toArabicNumerals(completedSession.durationMinutes)} دقيقة`;

  const handleSaveNote = async () => {
    if (!reflectionText.trim()) return;
    setIsSaving(true);
    await onSaveReflection(completedSession.id, reflectionText.trim());
    setIsSaving(false);
    setSavedSuccess(true);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[99999] w-screen h-screen bg-[#15120F] text-[#F5EFE6] flex flex-col justify-between p-5 sm:p-8 select-none overflow-y-auto animate-fade-in"
      style={{ direction: isEn ? 'ltr' : 'rtl' }}
    >
      {/* Ambient Warm Radial Backdrop */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          backgroundImage: 'radial-gradient(circle at 50% 30%, rgba(200, 136, 85, 0.2) 0%, transparent 55%)',
        }}
        aria-hidden="true"
      />

      {/* Top Close Button */}
      <div className="relative z-10 w-full max-w-md mx-auto flex justify-end shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="px-3.5 py-1.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-[#D3C7B8] flex items-center gap-1.5 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
          <span>{isEn ? 'Close' : 'إغلاق'}</span>
        </button>
      </div>

      {/* Center Celebration Content */}
      <div className="relative z-10 w-full max-w-md mx-auto my-auto py-4 flex flex-col items-center text-center space-y-5">
        {/* Elegant Symbolic Achievement Emblem */}
        <motion.div
          initial={{ scale: 0.7, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 220, damping: 18 }}
          className="relative flex items-center justify-center"
        >
          <div className="w-36 h-36 rounded-full bg-gradient-to-b from-[#33271D] to-[#1D1712] border border-[#C88855]/35 shadow-[0_0_60px_rgba(200,136,85,0.28)] flex items-center justify-center relative">
            {/* Subtle decorative golden ring */}
            <svg className="w-28 h-28" viewBox="0 0 120 120" fill="none">
              <circle cx="60" cy="60" r="50" stroke="rgba(224,165,118,0.22)" strokeWidth="1.5" strokeDasharray="4 4" />
              {/* Stylized Citadel / Achievement Crown + Sprout SVG */}
              <path
                d="M36 74 L36 48 L46 48 L46 56 L55 56 L55 40 L65 40 L65 56 L74 56 L74 48 L84 48 L84 74 Z"
                fill="url(#trophy-grad)"
                stroke="#F2C8A0"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <path d="M28 78 Q60 88 92 78" stroke="#C88855" strokeWidth="2.5" strokeLinecap="round" />
              <circle cx="60" cy="27" r="4" fill="#FDE68A" />
              <defs>
                <linearGradient id="trophy-grad" x1="36" y1="40" x2="84" y2="74" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#E2A97E" />
                  <stop offset="1" stopColor="#8C5B39" />
                </linearGradient>
              </defs>
            </svg>
          </div>
        </motion.div>

        {/* Big Headline */}
        <div className="space-y-2">
          <h2 className="text-3xl sm:text-4xl font-display font-black text-white tracking-tight">
            {durationLabel}
          </h2>
          <p className="text-sm text-[#B8ABA0]">
            {isEn
              ? 'Your focus bore fruit, and your milestone is complete.'
              : 'تركيزك أثمر، وخطوتك اكتملت.'}
          </p>
        </div>

        {/* Reward / Confirmation Pills (matching screenshot) */}
        <div className="flex flex-col items-center gap-2">
          <div className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#31251B] border border-[#C88855]/35 text-[#E8B288] text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {isEn
                ? `+${completedSession.durationMinutes} min • ${completedSession.subject}`
                : `+${toArabicNumerals(completedSession.durationMinutes)} دقيقة • ${completedSession.subject}`}
            </span>
          </div>

          <div className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-emerald-950/60 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
            <Check className="w-3.5 h-3.5" />
            <span>
              {isEn ? 'Session saved to your Supabase log' : 'إنجاز مكتمل • حُفظت الجلسة في سجلّك'}
            </span>
          </div>
        </div>

        {/* Direct Reflection Input Box (اكتب وش خلصت / وش ذاكرت) */}
        {isNoteOpen && (
          <div className="w-full p-4 rounded-3xl bg-[#1E1915] border border-[#C88855]/30 space-y-2.5 text-start shadow-xl animate-fade-in">
            <label className="text-xs font-bold text-[#E8B288] flex items-center gap-1.5">
              <PenTool className="w-3.5 h-3.5" />
              <span>{isEn ? 'What did you study or accomplish?' : 'اكتب وش خلصت أو وش ذاكرت في هذي المدة:'}</span>
            </label>
            <textarea
              ref={textareaRef}
              value={reflectionText}
              onChange={(e) => {
                setReflectionText(e.target.value);
                if (savedSuccess) setSavedSuccess(false);
              }}
              placeholder={isEn ? 'e.g., Finished chapter 3 and solved 10 practice problems...' : 'مثال: أنهيت الفصل الثالث وحلّيت تمارين المراجعة...'}
              rows={2}
              className="w-full p-3 rounded-2xl bg-black/35 border border-white/10 text-xs text-white placeholder-white/35 focus:outline-none focus:border-[#C88855] resize-none leading-relaxed"
            />
            <div className="flex items-center justify-between gap-2">
              {savedSuccess ? (
                <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Saved to Sessions Notebook!' : 'تم الحفظ في دفتر الجلسات ✓'}</span>
                </span>
              ) : (
                <span className="text-[10px] text-[#8A8075]">
                  {isEn ? 'Saved securely with this session' : 'يُحفظ مباشرة مع سجل هذه الجلسة'}
                </span>
              )}

              <button
                type="button"
                onClick={handleSaveNote}
                disabled={isSaving || !reflectionText.trim()}
                className="px-4 py-1.5 rounded-xl bg-[#C88855] hover:bg-[#D89B6C] disabled:opacity-40 text-[#15120F] text-xs font-black transition-all"
              >
                {isSaving ? '...' : (isEn ? 'Save Note' : 'حفظ التوثيق')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Action Buttons (matching screenshot layout) */}
      <div className="relative z-10 w-full max-w-md mx-auto shrink-0 space-y-2.5 pt-2">
        {/* Primary: جلسة جديدة */}
        <button
          type="button"
          onClick={onStartNewSession}
          className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-[#C88855] to-[#D4976C] hover:brightness-105 text-[#15120F] text-base font-black flex items-center justify-center gap-2 shadow-lg shadow-[#C88855]/25 transition-all active:scale-95"
        >
          <Plus className="w-5 h-5 stroke-[2.5]" />
          <span>{isEn ? 'New Session' : 'جلسة جديدة'}</span>
        </button>

        {/* Secondary Duo Buttons: اكتب وش ذاكرت | سجل الجلسات */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (!isNoteOpen) {
                setIsNoteOpen(true);
              }
              setTimeout(() => textareaRef.current?.focus(), 60);
            }}
            className="py-3 px-4 rounded-2xl bg-[#241E19] hover:bg-[#2F2721] border border-white/10 text-[#E8DFD3] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all"
          >
            <PenTool className="w-3.5 h-3.5 text-[#E0A576]" />
            <span>{isEn ? 'Write Note' : 'اكتب وش ذاكرت'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSessionsLog}
            className="py-3 px-4 rounded-2xl bg-[#241E19] hover:bg-[#2F2721] border border-white/10 text-[#E8DFD3] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all"
          >
            <BookMarked className="w-3.5 h-3.5 text-[#E0A576]" />
            <span>{isEn ? 'Sessions Log' : 'سجل الجلسات'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
