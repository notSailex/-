import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { FocusSession, FocusSessionType, UserProfile } from '../../types/journal';
import { ARABIC_MONTHS, ARABIC_DAYS, toArabicNumerals, cn } from '../../lib/utils';
import {
  ChevronRight,
  ChevronLeft,
  Clock,
  Trophy,
  Gauge,
  PieChart,
  BookMarked,
  X,
  Edit3,
  Check,
  Trash2,
  GraduationCap,
  Briefcase,
  BookOpen,
  Heart,
  Calendar,
  Search,
  Sparkles,
  BarChart3
} from 'lucide-react';

type AnalyticsPeriod = 'day' | 'week' | 'month' | 'year';

interface FocusAnalyticsGridProps {
  sessions: FocusSession[];
  lang: 'ar' | 'en';
  user?: UserProfile | null;
  onUpdateSessionNotes: (sessionId: string, notes: string) => Promise<void>;
  onDeleteSession?: (sessionId: string) => Promise<void>;
  externalOpenJournal?: boolean;
  onCloseExternalJournal?: () => void;
}

const ENGLISH_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const WEEK_DAY_INITIALS_AR = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
const WEEK_DAY_INITIALS_EN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const ENGLISH_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function toLocalISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getBaseSubject(subjectStr: string): string {
  if (!subjectStr) return 'عام';
  return subjectStr.split(' — ')[0].trim() || 'عام';
}

function formatDurationHuman(totalMinutes: number, lang: 'ar' | 'en'): string {
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;

  if (lang === 'en') {
    if (hrs === 0) return `${mins} min${mins === 1 ? '' : 's'}`;
    if (mins === 0) return `${hrs} hr${hrs === 1 ? '' : 's'}`;
    return `${hrs} hr${hrs === 1 ? '' : 's'} ${mins} min${mins === 1 ? '' : 's'}`;
  }

  if (totalMinutes === 0) return '٠ دقيقة';
  const minText = mins === 1 ? 'دقيقة' : mins === 2 ? 'دقيقتان' : (mins >= 3 && mins <= 10 ? 'دقائق' : 'دقيقة');
  const hrText = hrs === 1 ? 'ساعة' : hrs === 2 ? 'ساعتان' : (hrs >= 3 && hrs <= 10 ? 'ساعات' : 'ساعة');

  if (hrs === 0) {
    if (mins === 1) return 'دقيقة واحدة';
    if (mins === 2) return 'دقيقتان';
    return `${toArabicNumerals(mins)} ${minText}`;
  }
  if (mins === 0) {
    if (hrs === 1) return 'ساعة واحدة';
    if (hrs === 2) return 'ساعتان';
    return `${toArabicNumerals(hrs)} ${hrText}`;
  }
  return `${toArabicNumerals(hrs)} ${hrText} و${toArabicNumerals(mins)} ${minText}`;
}

function formatHourLabel(hour: number, lang: 'ar' | 'en'): string {
  if (lang === 'en') {
    const h12 = hour % 12 === 0 ? 12 : hour % 12;
    return `${h12} ${hour < 12 ? 'AM' : 'PM'}`;
  }
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${toArabicNumerals(h12)} ${hour < 12 ? 'ص' : 'م'}`;
}

const SESSION_TYPE_META: Record<FocusSessionType, { labelAr: string; labelEn: string; icon: React.ElementType }> = {
  study: { labelAr: 'مذاكرة', labelEn: 'Study', icon: GraduationCap },
  work: { labelAr: 'عمل', labelEn: 'Work', icon: Briefcase },
  reading: { labelAr: 'قراءة', labelEn: 'Reading', icon: BookOpen },
  meditation: { labelAr: 'تأمل', labelEn: 'Meditation', icon: Heart },
};

export const FocusAnalyticsGrid: React.FC<FocusAnalyticsGridProps> = ({
  sessions,
  lang,
  onUpdateSessionNotes,
  onDeleteSession,
  externalOpenJournal = false,
  onCloseExternalJournal,
}) => {
  const [period, setPeriod] = useState<AnalyticsPeriod>('week');
  const [offset, setOffset] = useState<number>(0);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  // Modals
  const [isSubjectsModalOpen, setIsSubjectsModalOpen] = useState(false);
  const [isJournalModalOpen, setIsJournalModalOpen] = useState(false);
  const [journalSearch, setJournalSearch] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);

  useEffect(() => {
    if (externalOpenJournal) {
      setIsJournalModalOpen(true);
    }
  }, [externalOpenJournal]);

  const closeJournalModal = () => {
    setIsJournalModalOpen(false);
    onCloseExternalJournal?.();
  };

  const handleChangePeriod = (nextPeriod: AnalyticsPeriod) => {
    setPeriod(nextPeriod);
    setOffset(0);
    setHoveredIdx(null);
  };

  // Compute period boundaries, bars, summary, comparison, and filtered sessions
  const analytics = useMemo(() => {
    const now = new Date();
    const todayAnchor = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    let dateLabel = '';
    let periodSessions: FocusSession[] = [];
    let bars: { key: string; label: string; axisLabel?: string; minutes: number; tooltipTitle: string; isPeak?: boolean }[] = [];
    let bestSummary = '';
    let comparisonBadge: { text: string; positive: boolean } | null = null;

    if (period === 'day') {
      const target = new Date(todayAnchor);
      target.setDate(target.getDate() + offset);
      const targetISO = toLocalISO(target);

      dateLabel = lang === 'en'
        ? `${ENGLISH_DAYS[target.getDay()]}, ${ENGLISH_MONTHS[target.getMonth()]} ${target.getDate()}, ${target.getFullYear()}`
        : `${ARABIC_DAYS[target.getDay()]}، ${toArabicNumerals(target.getDate())} ${ARABIC_MONTHS[target.getMonth()]} ${toArabicNumerals(target.getFullYear())}`;

      periodSessions = sessions.filter(s => s.date === targetISO);

      const hourlyTotals = new Array(24).fill(0);
      periodSessions.forEach(s => {
        const dt = new Date(s.completedAt);
        const h = isNaN(dt.getTime()) ? 12 : dt.getHours();
        hourlyTotals[h] += s.durationMinutes;
      });

      const maxMin = Math.max(0, ...hourlyTotals);
      const peakHour = hourlyTotals.findIndex(m => m === maxMin && m > 0);

      bars = hourlyTotals.map((mins, h) => ({
        key: `h-${h}`,
        label: String(h),
        axisLabel: h % 4 === 0 ? (lang === 'en' ? String(h) : toArabicNumerals(h)) : undefined,
        minutes: mins,
        tooltipTitle: formatHourLabel(h, lang),
        isPeak: maxMin > 0 && h === peakHour,
      }));

      if (maxMin > 0 && peakHour >= 0) {
        bestSummary = lang === 'en'
          ? `Best hour: ${formatHourLabel(peakHour, 'en')} (${formatDurationHuman(maxMin, 'en')}).`
          : `أفضل ساعة: ${formatHourLabel(peakHour, 'ar')} بـ ${formatDurationHuman(maxMin, 'ar')}.`;
      }
    } else if (period === 'week') {
      // Sunday to Saturday week containing today + offset*7
      const ref = new Date(todayAnchor);
      ref.setDate(ref.getDate() + offset * 7);
      const dayOfWeek = ref.getDay(); // 0=Sun..6=Sat
      const weekStart = new Date(ref);
      weekStart.setDate(ref.getDate() - dayOfWeek);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekStart.getDate() + 6);

      const startDay = weekStart.getDate();
      const endDay = weekEnd.getDate();
      const startMonthName = lang === 'en' ? ENGLISH_MONTHS[weekStart.getMonth()].slice(0, 3) : ARABIC_MONTHS[weekStart.getMonth()];
      const endMonthName = lang === 'en' ? ENGLISH_MONTHS[weekEnd.getMonth()].slice(0, 3) : ARABIC_MONTHS[weekEnd.getMonth()];

      if (weekStart.getMonth() === weekEnd.getMonth()) {
        dateLabel = lang === 'en'
          ? `${startMonthName} ${startDay} – ${endDay}, ${weekEnd.getFullYear()}`
          : `${toArabicNumerals(startDay)} - ${toArabicNumerals(endDay)} ${endMonthName} ${toArabicNumerals(weekEnd.getFullYear())}`;
      } else {
        dateLabel = lang === 'en'
          ? `${startMonthName} ${startDay} – ${endMonthName} ${endDay}, ${weekEnd.getFullYear()}`
          : `${toArabicNumerals(startDay)} ${startMonthName} - ${toArabicNumerals(endDay)} ${endMonthName} ${toArabicNumerals(weekEnd.getFullYear())}`;
      }

      const weekDates: Date[] = [];
      const weekISOs: string[] = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(weekStart);
        d.setDate(weekStart.getDate() + i);
        weekDates.push(d);
        weekISOs.push(toLocalISO(d));
      }

      const isoSet = new Set(weekISOs);
      periodSessions = sessions.filter(s => isoSet.has(s.date));

      const dayTotals = weekISOs.map(iso =>
        periodSessions.filter(s => s.date === iso).reduce((sum, s) => sum + s.durationMinutes, 0)
      );
      const maxMin = Math.max(0, ...dayTotals);
      const peakIdx = dayTotals.findIndex(m => m === maxMin && m > 0);

      bars = weekDates.map((d, idx) => ({
        key: weekISOs[idx],
        label: lang === 'en' ? WEEK_DAY_INITIALS_EN[d.getDay()] : WEEK_DAY_INITIALS_AR[d.getDay()],
        axisLabel: lang === 'en' ? WEEK_DAY_INITIALS_EN[d.getDay()] : WEEK_DAY_INITIALS_AR[d.getDay()],
        minutes: dayTotals[idx],
        tooltipTitle: lang === 'en'
          ? `${ENGLISH_DAYS[d.getDay()]} (${d.getDate()} ${ENGLISH_MONTHS[d.getMonth()].slice(0, 3)})`
          : `${ARABIC_DAYS[d.getDay()]} (${toArabicNumerals(d.getDate())} ${ARABIC_MONTHS[d.getMonth()]})`,
        isPeak: maxMin > 0 && idx === peakIdx,
      }));

      if (maxMin > 0 && peakIdx >= 0) {
        const peakDate = weekDates[peakIdx];
        bestSummary = lang === 'en'
          ? `Best day: ${ENGLISH_DAYS[peakDate.getDay()]} (${formatDurationHuman(maxMin, 'en')}).`
          : `أفضل يوم: ${ARABIC_DAYS[peakDate.getDay()]} بـ ${formatDurationHuman(maxMin, 'ar')}.`;
      }
    } else if (period === 'month') {
      const targetMonthDate = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      const y = targetMonthDate.getFullYear();
      const m = targetMonthDate.getMonth(); // 0-indexed
      const daysInMonth = new Date(y, m + 1, 0).getDate();
      const monthPrefix = `${y}-${String(m + 1).padStart(2, '0')}`;

      dateLabel = lang === 'en'
        ? `${ENGLISH_MONTHS[m]} ${y}`
        : `${ARABIC_MONTHS[m]} ${toArabicNumerals(y)}`;

      periodSessions = sessions.filter(s => s.date.startsWith(monthPrefix));

      // Previous month comparison
      const prevMonthDate = new Date(y, m - 1, 1);
      const prevPrefix = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`;
      const prevTotal = sessions.filter(s => s.date.startsWith(prevPrefix)).reduce((sum, s) => sum + s.durationMinutes, 0);
      const curTotal = periodSessions.reduce((sum, s) => sum + s.durationMinutes, 0);

      if (prevTotal > 0) {
        const diffPct = Math.round(((curTotal - prevTotal) / prevTotal) * 100);
        if (diffPct !== 0) {
          comparisonBadge = {
            positive: diffPct > 0,
            text: lang === 'en'
              ? `${diffPct > 0 ? '+' : ''}${diffPct}% vs previous month`
              : `${diffPct > 0 ? `+${toArabicNumerals(diffPct)}٪ أعلى من الشهر الذي قبله` : `${toArabicNumerals(Math.abs(diffPct))}٪ أقل من الشهر الذي قبله`}`,
          };
        }
      }

      const dayTotals: number[] = [];
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${monthPrefix}-${String(d).padStart(2, '0')}`;
        dayTotals.push(periodSessions.filter(s => s.date === iso).reduce((sum, s) => sum + s.durationMinutes, 0));
      }

      const maxMin = Math.max(0, ...dayTotals);
      const peakDayNum = dayTotals.findIndex(v => v === maxMin && v > 0) + 1;
      const axisShowSet = new Set([1, 5, 10, 15, 20, 25, 30]);

      bars = dayTotals.map((mins, idx) => {
        const dayNum = idx + 1;
        return {
          key: `${monthPrefix}-${dayNum}`,
          label: String(dayNum),
          axisLabel: axisShowSet.has(dayNum) ? (lang === 'en' ? String(dayNum) : toArabicNumerals(dayNum)) : undefined,
          minutes: mins,
          tooltipTitle: lang === 'en'
            ? `${ENGLISH_MONTHS[m]} ${dayNum}`
            : `${toArabicNumerals(dayNum)} ${ARABIC_MONTHS[m]}`,
          isPeak: maxMin > 0 && dayNum === peakDayNum,
        };
      });

      if (maxMin > 0 && peakDayNum > 0) {
        bestSummary = lang === 'en'
          ? `Best day: ${ENGLISH_MONTHS[m]} ${peakDayNum} (${formatDurationHuman(maxMin, 'en')}).`
          : `أفضل يوم: ${toArabicNumerals(peakDayNum)} ${ARABIC_MONTHS[m]} بـ ${formatDurationHuman(maxMin, 'ar')}.`;
      }
    } else {
      // Year
      const targetYear = now.getFullYear() + offset;
      const yearPrefix = `${targetYear}-`;

      dateLabel = lang === 'en' ? String(targetYear) : toArabicNumerals(targetYear);
      periodSessions = sessions.filter(s => s.date.startsWith(yearPrefix));

      const monthTotals = new Array(12).fill(0);
      const byDayMap: Record<string, number> = {};

      periodSessions.forEach(s => {
        const parts = s.date.split('-');
        const monthIdx = parseInt(parts[1], 10) - 1;
        if (monthIdx >= 0 && monthIdx < 12) {
          monthTotals[monthIdx] += s.durationMinutes;
        }
        byDayMap[s.date] = (byDayMap[s.date] || 0) + s.durationMinutes;
      });

      const maxMonthMin = Math.max(0, ...monthTotals);
      const peakMonthIdx = monthTotals.findIndex(v => v === maxMonthMin && v > 0);
      const axisMonths = new Set([0, 3, 5, 9]); // يناير، أبريل، يونيو، أكتوبر

      bars = monthTotals.map((mins, mIdx) => ({
        key: `${targetYear}-m-${mIdx}`,
        label: lang === 'en' ? ENGLISH_MONTHS[mIdx].slice(0, 3) : ARABIC_MONTHS[mIdx],
        axisLabel: axisMonths.has(mIdx) ? (lang === 'en' ? ENGLISH_MONTHS[mIdx].slice(0, 3) : ARABIC_MONTHS[mIdx]) : undefined,
        minutes: mins,
        tooltipTitle: lang === 'en' ? ENGLISH_MONTHS[mIdx] : ARABIC_MONTHS[mIdx],
        isPeak: maxMonthMin > 0 && mIdx === peakMonthIdx,
      }));

      // Find single best day in the year
      let bestYearDayISO = '';
      let bestYearDayMins = 0;
      Object.entries(byDayMap).forEach(([iso, mins]) => {
        if (mins > bestYearDayMins) {
          bestYearDayMins = mins;
          bestYearDayISO = iso;
        }
      });

      if (bestYearDayISO && bestYearDayMins > 0) {
        const [, mm, dd] = bestYearDayISO.split('-').map(Number);
        bestSummary = lang === 'en'
          ? `Best day: ${ENGLISH_MONTHS[mm - 1]} ${dd} (${formatDurationHuman(bestYearDayMins, 'en')}).`
          : `أفضل يوم: ${toArabicNumerals(dd)} ${ARABIC_MONTHS[mm - 1]} بـ ${formatDurationHuman(bestYearDayMins, 'ar')}.`;
      }
    }

    const totalMinutes = periodSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
    const sessionsCount = periodSessions.length;
    const longestSession = sessionsCount > 0 ? Math.max(...periodSessions.map(s => s.durationMinutes)) : 0;
    const avgSession = sessionsCount > 0 ? Math.round(totalMinutes / sessionsCount) : 0;
    const maxBarMinutes = Math.max(1, ...bars.map(b => b.minutes));

    // Subject distribution for current period
    const subjectMap: Record<string, { minutes: number; count: number }> = {};
    periodSessions.forEach(s => {
      const subj = getBaseSubject(s.subject);
      if (!subjectMap[subj]) subjectMap[subj] = { minutes: 0, count: 0 };
      subjectMap[subj].minutes += s.durationMinutes;
      subjectMap[subj].count += 1;
    });

    const subjectBreakdown = Object.entries(subjectMap)
      .map(([name, data]) => ({
        name,
        minutes: data.minutes,
        count: data.count,
        percent: totalMinutes > 0 ? Math.round((data.minutes / totalMinutes) * 100) : 0,
      }))
      .sort((a, b) => b.minutes - a.minutes);

    return {
      dateLabel,
      periodSessions,
      bars,
      maxBarMinutes,
      totalMinutes,
      sessionsCount,
      longestSession,
      avgSession,
      bestSummary,
      comparisonBadge,
      subjectBreakdown,
    };
  }, [sessions, period, offset, lang]);

  // All-time subjects distribution (for when period has 0 or inside Subjects modal)
  const allTimeSubjects = useMemo(() => {
    const map: Record<string, { minutes: number; count: number }> = {};
    let total = 0;
    sessions.forEach(s => {
      const subj = getBaseSubject(s.subject);
      if (!map[subj]) map[subj] = { minutes: 0, count: 0 };
      map[subj].minutes += s.durationMinutes;
      map[subj].count += 1;
      total += s.durationMinutes;
    });
    return Object.entries(map)
      .map(([name, data]) => ({
        name,
        minutes: data.minutes,
        count: data.count,
        percent: total > 0 ? Math.round((data.minutes / total) * 100) : 0,
      }))
      .sort((a, b) => b.minutes - a.minutes);
  }, [sessions]);

  const notesCount = useMemo(() => sessions.filter(s => s.notes && s.notes.trim().length > 0).length, [sessions]);

  const filteredJournalSessions = useMemo(() => {
    const q = journalSearch.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(s =>
      s.subject.toLowerCase().includes(q) ||
      (s.notes && s.notes.toLowerCase().includes(q)) ||
      s.date.includes(q)
    );
  }, [sessions, journalSearch]);

  const handleSaveInlineNote = async (sessionId: string) => {
    setSavingNoteId(sessionId);
    await onUpdateSessionNotes(sessionId, editingNoteText.trim());
    setSavingNoteId(null);
    setEditingNoteId(null);
  };

  const PERIOD_TABS: { id: AnalyticsPeriod; labelAr: string; labelEn: string }[] = [
    { id: 'day', labelAr: 'اليوم', labelEn: 'Day' },
    { id: 'week', labelAr: 'الأسبوع', labelEn: 'Week' },
    { id: 'month', labelAr: 'الشهر', labelEn: 'Month' },
    { id: 'year', labelAr: 'السنة', labelEn: 'Year' },
  ];

  return (
    <div className="space-y-5 pt-2">
      {/* Header Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500">
              <BarChart3 className="w-4 h-4" />
            </div>
            <h3 className="text-lg md:text-xl font-display font-bold text-[var(--color-text-primary)]">
              {lang === 'en' ? 'Focus Statistics' : 'إحصائيات التركيز'}
            </h3>
          </div>
          <p className="text-xs text-[var(--color-text-muted)]">
            {lang === 'en' ? 'Your focus time and study habits, backed by real Supabase logs.' : 'وقتك وعاداتك في التركيز، بأرقامك الحقيقية.'}
          </p>
        </div>
      </div>

      {/* Period Segmented Tabs (اليوم | الأسبوع | الشهر | السنة) */}
      <div className="grid grid-cols-4 gap-1 p-1.5 rounded-2xl bg-black/[0.04] dark:bg-[var(--color-bg-card)] border border-[var(--color-border-subtle)]">
        {PERIOD_TABS.map(tab => {
          const isActive = period === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleChangePeriod(tab.id)}
              className={cn(
                "py-2 rounded-xl text-xs sm:text-sm font-bold transition-all",
                isActive
                  ? "bg-gradient-to-r from-[#C88855] to-[#B06F3E] text-white shadow-sm"
                  : "text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
              )}
            >
              {lang === 'en' ? tab.labelEn : tab.labelAr}
            </button>
          );
        })}
      </div>

      {/* Date Navigator Row (<  Date Range Label  >) */}
      <div className="flex items-center justify-between gap-2 px-1">
        <button
          type="button"
          onClick={() => {
            setOffset(prev => prev - 1);
            setHoveredIdx(null);
          }}
          className="w-9 h-9 rounded-full bg-[var(--color-bg-surface)] dark:bg-[var(--color-bg-card)] border border-[var(--color-border-subtle)] flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:border-amber-500/40 transition-all active:scale-95"
          title={lang === 'en' ? 'Previous period' : 'الفترة السابقة'}
        >
          {lang === 'en' ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={() => setOffset(0)}
          className="text-xs sm:text-sm font-bold font-display text-[var(--color-text-primary)] hover:text-amber-500 transition-colors"
          title={lang === 'en' ? 'Return to current' : 'العودة للفترة الحالية'}
        >
          {analytics.dateLabel}
        </button>

        <button
          type="button"
          onClick={() => {
            if (offset < 0) {
              setOffset(prev => prev + 1);
              setHoveredIdx(null);
            }
          }}
          disabled={offset >= 0}
          className="w-9 h-9 rounded-full bg-[var(--color-bg-surface)] dark:bg-[var(--color-bg-card)] border border-[var(--color-border-subtle)] flex items-center justify-center text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:border-amber-500/40 transition-all active:scale-95 disabled:opacity-30 disabled:pointer-events-none"
          title={lang === 'en' ? 'Next period' : 'الفترة التالية'}
        >
          {lang === 'en' ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Main Bar Chart Card */}
      <div className="p-5 sm:p-6 rounded-3xl bg-[var(--color-bg-surface)] dark:bg-[var(--color-bg-card)] border border-[var(--color-border-subtle)] shadow-xl space-y-5 relative overflow-hidden">
        {/* Header Stats inside Chart Card */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <span className="text-xs text-[var(--color-text-muted)] font-semibold block">
              {lang === 'en' ? 'Total Focus' : 'مجموع التركيز'}
            </span>
            <div className="text-2xl sm:text-3xl font-display font-extrabold text-[var(--color-text-primary)]">
              {formatDurationHuman(analytics.totalMinutes, lang)}
            </div>
          </div>

          {analytics.comparisonBadge && (
            <span className={cn(
              "px-3 py-1 rounded-full text-[11px] font-bold border",
              analytics.comparisonBadge.positive
                ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/25"
                : "bg-rose-500/10 text-rose-400 border-rose-500/25"
            )}>
              {analytics.comparisonBadge.text}
            </span>
          )}
        </div>

        {/* Bar Chart Area */}
        <div className="pt-4">
          <div
            className="h-44 sm:h-52 flex items-end gap-1 sm:gap-1.5 border-b border-black/[0.08] dark:border-white/[0.08] pb-2 relative"
            onMouseLeave={() => setHoveredIdx(null)}
          >
            {/* Subtle horizontal dashed guidelines */}
            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none pb-2 opacity-20">
              <div className="w-full border-t border-dashed border-black/20 dark:border-white/20" />
              <div className="w-full border-t border-dashed border-black/20 dark:border-white/20" />
              <div className="w-full border-t border-dashed border-black/20 dark:border-white/20" />
            </div>

            {analytics.bars.map((bar, idx) => {
              const hasValue = bar.minutes > 0;
              const rawPct = analytics.maxBarMinutes > 0 ? (bar.minutes / analytics.maxBarMinutes) * 100 : 0;
              const heightPct = hasValue ? Math.max(10, Math.min(100, rawPct)) : 3;
              const isHovered = hoveredIdx === idx;

              return (
                <div
                  key={bar.key}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onClick={() => setHoveredIdx(isHovered ? null : idx)}
                  className="flex-1 h-full flex flex-col justify-end items-center relative group cursor-pointer"
                >
                  {/* Floating Tooltip */}
                  {isHovered && (
                    <div className="absolute -top-11 left-1/2 -translate-x-1/2 z-30 px-2.5 py-1 rounded-xl bg-neutral-900 dark:bg-stone-100 text-white dark:text-neutral-900 text-[10px] font-bold shadow-lg whitespace-nowrap pointer-events-none">
                      <div>{bar.tooltipTitle}</div>
                      <div className="text-amber-400 dark:text-amber-700">{formatDurationHuman(bar.minutes, lang)}</div>
                    </div>
                  )}

                  {/* Bar */}
                  <div
                    style={{ height: `${heightPct}%` }}
                    className={cn(
                      "w-full rounded-t-lg sm:rounded-t-xl transition-all duration-500",
                      bar.isPeak
                        ? "bg-gradient-to-t from-[#8C5B39] via-[#B87A4F] to-[#D4976C] shadow-md shadow-[#B87A4F]/25"
                        : hasValue
                        ? "bg-[#9A6847]/70 hover:bg-[#B87A4F]"
                        : "bg-black/[0.04] dark:bg-white/[0.04]",
                      isHovered && hasValue && "brightness-110 scale-y-[1.02]"
                    )}
                  />
                </div>
              );
            })}
          </div>

          {/* X-Axis Labels */}
          <div className="flex items-center gap-1 sm:gap-1.5 pt-2">
            {analytics.bars.map((bar) => (
              <div key={`lbl-${bar.key}`} className="flex-1 text-center overflow-visible">
                {bar.axisLabel && (
                  <span className={cn(
                    "text-[10px] sm:text-xs font-semibold block whitespace-nowrap",
                    bar.isPeak ? "text-[#D4976C] font-bold" : "text-[var(--color-text-muted)]"
                  )}>
                    {bar.axisLabel}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Peak Summary Line */}
        <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06] text-xs text-[var(--color-text-secondary)] flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span>
            {analytics.bestSummary || (lang === 'en'
              ? 'No focus sessions recorded in this period yet.'
              : 'لا توجد جلسات تركيز مكتملة في هذه الفترة بعد.')}
          </span>
        </div>
      </div>

      {/* 3 Mini Stat Cards Row (الجلسات | أطول جلسة | متوسط الجلسة) */}
      <div className="grid grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-[var(--color-bg-surface)] dark:bg-[var(--color-bg-card)] border border-[var(--color-border-subtle)] flex flex-col items-center justify-center text-center space-y-1.5 shadow-xs">
          <Clock className="w-4 h-4 text-[#C88855]" />
          <div className="text-xl sm:text-2xl font-display font-extrabold text-[var(--color-text-primary)]">
            {lang === 'en' ? analytics.sessionsCount : toArabicNumerals(analytics.sessionsCount)}
          </div>
          <div className="text-[11px] font-semibold text-[var(--color-text-muted)]">
            {lang === 'en' ? 'Sessions' : 'الجلسات'}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--color-bg-surface)] dark:bg-[var(--color-bg-card)] border border-[var(--color-border-subtle)] flex flex-col items-center justify-center text-center space-y-1.5 shadow-xs">
          <Trophy className="w-4 h-4 text-amber-500" />
          <div className="text-xl sm:text-2xl font-display font-extrabold text-[var(--color-text-primary)]">
            {lang === 'en' ? `${analytics.longestSession}m` : `${toArabicNumerals(analytics.longestSession)} د`}
          </div>
          <div className="text-[11px] font-semibold text-[var(--color-text-muted)]">
            {lang === 'en' ? 'Longest' : 'أطول جلسة'}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[var(--color-bg-surface)] dark:bg-[var(--color-bg-card)] border border-[var(--color-border-subtle)] flex flex-col items-center justify-center text-center space-y-1.5 shadow-xs">
          <Gauge className="w-4 h-4 text-emerald-500" />
          <div className="text-xl sm:text-2xl font-display font-extrabold text-[var(--color-text-primary)]">
            {lang === 'en' ? `${analytics.avgSession}m` : `${toArabicNumerals(analytics.avgSession)} د`}
          </div>
          <div className="text-[11px] font-semibold text-[var(--color-text-muted)]">
            {lang === 'en' ? 'Average' : 'متوسط الجلسة'}
          </div>
        </div>
      </div>

      {/* Bottom 2 Action Cards: حسب المادة & دفتر الجلسات */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {/* Card 1: حسب المادة */}
        <button
          type="button"
          onClick={() => setIsSubjectsModalOpen(true)}
          className="p-4 sm:p-5 rounded-3xl bg-[var(--color-bg-surface)] dark:bg-[var(--color-bg-card)] border border-[var(--color-border-subtle)] hover:border-[#C88855]/60 transition-all text-start group shadow-xs space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#C88855]/15 text-[#C88855] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <PieChart className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-display font-bold text-[var(--color-text-primary)]">
                  {lang === 'en' ? 'By Subject' : 'حسب المادة'}
                </h4>
                <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                  {lang === 'en' ? 'Where your time went across subjects' : 'وين راح وقتك بين موادك'}
                </p>
              </div>
            </div>

            {lang === 'en' ? <ChevronRight className="w-4 h-4 text-[var(--color-text-muted)]" /> : <ChevronLeft className="w-4 h-4 text-[var(--color-text-muted)]" />}
          </div>

          {/* Mini inline subject preview bars */}
          {analytics.subjectBreakdown.length > 0 ? (
            <div className="space-y-1.5 pt-1">
              {analytics.subjectBreakdown.slice(0, 2).map(sub => (
                <div key={sub.name} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[var(--color-text-primary)] truncate">{sub.name}</span>
                    <span className="text-[var(--color-text-muted)] font-mono">
                      {formatDurationHuman(sub.minutes, lang)} ({lang === 'en' ? `${sub.percent}%` : `${toArabicNumerals(sub.percent)}٪`})
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#B87A4F] to-[#E2A97E]"
                      style={{ width: `${Math.max(4, sub.percent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[11px] text-[var(--color-text-muted)] pt-1">
              {lang === 'en' ? 'Tap to view all-time subject distribution' : 'اضغط لعرض التوزيع الكامل للمواد'}
            </div>
          )}
        </button>

        {/* Card 2: دفتر الجلسات */}
        <button
          type="button"
          onClick={() => setIsJournalModalOpen(true)}
          className="p-4 sm:p-5 rounded-3xl bg-[var(--color-bg-surface)] dark:bg-[var(--color-bg-card)] border border-[var(--color-border-subtle)] hover:border-amber-500/60 transition-all text-start group shadow-xs flex flex-col justify-between space-y-3"
        >
          <div className="flex items-start justify-between gap-3 w-full">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <BookMarked className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-display font-bold text-[var(--color-text-primary)]">
                  {lang === 'en' ? 'Sessions Notebook' : 'دفتر الجلسات'}
                </h4>
                <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">
                  {lang === 'en' ? 'Your recorded accomplishments & notes' : 'ملاحظاتك المسجلة وسجل إنجازاتك'}
                </p>
              </div>
            </div>

            {lang === 'en' ? <ChevronRight className="w-4 h-4 text-[var(--color-text-muted)]" /> : <ChevronLeft className="w-4 h-4 text-[var(--color-text-muted)]" />}
          </div>

          <div className="flex items-center justify-between w-full pt-1 text-[11px]">
            <span className="px-2.5 py-1 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-300 font-bold border border-amber-500/20">
              {lang === 'en'
                ? `${sessions.length} Total Sessions`
                : `${toArabicNumerals(sessions.length)} جلسة مسجلة`}
            </span>
            <span className="text-[var(--color-text-muted)]">
              {lang === 'en'
                ? `${notesCount} with notes`
                : `${toArabicNumerals(notesCount)} موثّقة بملاحظة`}
            </span>
          </div>
        </button>
      </div>

      {/* =================================================================== */}
      {/* Modal 1: Subject Breakdown Modal (توزيع الوقت حسب المادة) */}
      {/* =================================================================== */}
      {isSubjectsModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[99998] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fade-in"
          style={{ direction: lang === 'en' ? 'ltr' : 'rtl' }}
          onClick={() => setIsSubjectsModalOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[85vh] flex flex-col rounded-3xl bg-[var(--color-bg-surface)] dark:bg-[#171411] border border-[var(--color-border-subtle)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 border-b border-black/[0.07] dark:border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-[#C88855]/15 text-[#C88855] flex items-center justify-center">
                  <PieChart className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h3 className="text-base font-display font-bold text-[var(--color-text-primary)]">
                    {lang === 'en' ? 'Focus Time by Subject' : 'توزيع التركيز حسب المادة'}
                  </h3>
                  <p className="text-[11px] text-[var(--color-text-muted)]">
                    {analytics.subjectBreakdown.length > 0
                      ? (lang === 'en' ? `Showing period: ${analytics.dateLabel}` : `للفترة المختارة: ${analytics.dateLabel}`)
                      : (lang === 'en' ? 'Showing all-time totals' : 'الإجمالي العام لجميع الفترات')}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsSubjectsModalOpen(false)}
                className="p-2 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {(analytics.subjectBreakdown.length > 0 ? analytics.subjectBreakdown : allTimeSubjects).length === 0 ? (
                <div className="text-center py-10 text-xs text-[var(--color-text-muted)]">
                  {lang === 'en' ? 'No focus sessions recorded yet.' : 'لا توجد جلسات مسجلة بعد.'}
                </div>
              ) : (
                (analytics.subjectBreakdown.length > 0 ? analytics.subjectBreakdown : allTimeSubjects).map((item) => (
                  <div key={item.name} className="p-3.5 rounded-2xl bg-black/[0.02] dark:bg-white/[0.03] border border-[var(--color-border-subtle)] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[var(--color-text-primary)]">{item.name}</span>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#C88855]">{formatDurationHuman(item.minutes, lang)}</span>
                        <span className="px-2 py-0.5 rounded-lg bg-[#C88855]/15 text-[#C88855] text-[10px] font-bold">
                          {lang === 'en' ? `${item.percent}%` : `${toArabicNumerals(item.percent)}٪`}
                        </span>
                      </div>
                    </div>
                    <div className="w-full h-2 rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#B87A4F] to-amber-500 transition-all duration-500"
                        style={{ width: `${Math.max(4, item.percent)}%` }}
                      />
                    </div>
                    <div className="text-[10px] text-[var(--color-text-muted)]">
                      {lang === 'en'
                        ? `${item.count} completed session${item.count === 1 ? '' : 's'}`
                        : `${toArabicNumerals(item.count)} جلسة مكتملة`}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* =================================================================== */}
      {/* Modal 2: Sessions Notebook Modal (دفتر الجلسات وسجل الإنجازات) */}
      {/* =================================================================== */}
      {isJournalModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[99998] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-fade-in"
          style={{ direction: lang === 'en' ? 'ltr' : 'rtl' }}
          onClick={closeJournalModal}
        >
          <div
            className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-3xl bg-[var(--color-bg-surface)] dark:bg-[#171411] border border-[var(--color-border-subtle)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between p-5 border-b border-black/[0.07] dark:border-white/[0.08] shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
                  <BookMarked className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h3 className="text-base font-display font-bold text-[var(--color-text-primary)]">
                    {lang === 'en' ? 'Sessions Notebook & Log' : 'دفتر الجلسات وسجل الإنجازات'}
                  </h3>
                  <p className="text-[11px] text-[var(--color-text-muted)]">
                    {lang === 'en'
                      ? `${sessions.length} recorded sessions saved in Supabase`
                      : `${toArabicNumerals(sessions.length)} جلسة تركيز محفوظة في حسابك`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeJournalModal}
                className="p-2 rounded-xl bg-black/[0.05] dark:bg-white/[0.08] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search bar */}
            <div className="px-5 pt-4 pb-2 shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--color-text-muted)] absolute top-1/2 -translate-y-1/2 right-3.5" />
                <input
                  type="text"
                  value={journalSearch}
                  onChange={(e) => setJournalSearch(e.target.value)}
                  placeholder={lang === 'en' ? 'Search by subject or note...' : 'ابحث باسم المادة أو بما دوّنته...'}
                  className="w-full pr-10 pl-4 py-2.5 rounded-2xl bg-black/[0.04] dark:bg-white/[0.05] border border-[var(--color-border-subtle)] text-xs text-[var(--color-text-primary)] placeholder-[var(--color-text-muted)] focus:outline-none focus:border-amber-500/50"
                />
              </div>
            </div>

            {/* Sessions List */}
            <div className="p-5 pt-2 overflow-y-auto space-y-3 flex-1">
              {filteredJournalSessions.length === 0 ? (
                <div className="text-center py-12 space-y-2 text-xs text-[var(--color-text-muted)]">
                  <BookMarked className="w-8 h-8 mx-auto opacity-30" />
                  <p>{lang === 'en' ? 'No sessions match your view.' : 'لا توجد جلسات مسجلة حتى الآن.'}</p>
                </div>
              ) : (
                filteredJournalSessions.map((session) => {
                  const typeMeta = SESSION_TYPE_META[session.sessionType] || SESSION_TYPE_META.study;
                  const TypeIcon = typeMeta.icon;
                  const isEditing = editingNoteId === session.id;
                  const dt = new Date(session.completedAt);
                  const timeStr = isNaN(dt.getTime())
                    ? ''
                    : dt.toLocaleTimeString(lang === 'en' ? 'en-US' : 'ar-SA', { hour: '2-digit', minute: '2-digit' });

                  return (
                    <div
                      key={session.id}
                      className="p-4 rounded-2xl bg-black/[0.02] dark:bg-white/[0.03] border border-[var(--color-border-subtle)] space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#C88855]/15 text-[#C88855] text-[10px] font-bold">
                              <TypeIcon className="w-3 h-3" />
                              <span>{lang === 'en' ? typeMeta.labelEn : typeMeta.labelAr}</span>
                            </span>
                            <span className="text-sm font-bold text-[var(--color-text-primary)] truncate">
                              {session.subject}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-[var(--color-text-muted)]">
                            <Calendar className="w-3 h-3" />
                            <span className="font-mono">{session.date}</span>
                            {timeStr && <span>• {timeStr}</span>}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="px-2.5 py-1 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300 text-xs font-mono font-bold">
                            {lang === 'en' ? `${session.durationMinutes}m` : `${toArabicNumerals(session.durationMinutes)} د`}
                          </span>
                          {onDeleteSession && (
                            <button
                              type="button"
                              onClick={() => onDeleteSession(session.id)}
                              className="p-1.5 rounded-xl text-[var(--color-text-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                              title={lang === 'en' ? 'Delete session' : 'حذف الجلسة'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Accomplishment Note */}
                      {isEditing ? (
                        <div className="space-y-2 pt-1 animate-fade-in">
                          <textarea
                            value={editingNoteText}
                            onChange={(e) => setEditingNoteText(e.target.value)}
                            placeholder={lang === 'en' ? 'Write what you accomplished or studied...' : 'اكتب ما ذاكرته أو أنجزته في هذه الجلسة...'}
                            rows={2}
                            autoFocus
                            className="w-full p-2.5 rounded-xl bg-black/[0.04] dark:bg-black/40 border border-amber-500/40 text-xs text-[var(--color-text-primary)] focus:outline-none resize-none"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingNoteId(null)}
                              className="px-3 py-1 rounded-xl text-[11px] text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
                            >
                              {lang === 'en' ? 'Cancel' : 'إلغاء'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveInlineNote(session.id)}
                              disabled={savingNoteId === session.id}
                              className="flex items-center gap-1 px-3 py-1 rounded-xl bg-amber-500 text-black text-[11px] font-bold hover:bg-amber-400 transition-colors disabled:opacity-50"
                            >
                              <Check className="w-3 h-3" />
                              <span>{savingNoteId === session.id ? '...' : (lang === 'en' ? 'Save' : 'حفظ الملاحظة')}</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2 p-2.5 rounded-xl bg-black/[0.03] dark:bg-black/25 border border-black/[0.04] dark:border-white/[0.04]">
                          <p className={cn(
                            "text-xs leading-relaxed flex-1",
                            session.notes ? "text-[var(--color-text-primary)]" : "text-[var(--color-text-muted)] italic"
                          )}>
                            {session.notes
                              ? session.notes
                              : (lang === 'en' ? 'No reflection note added yet.' : 'لم تُضف ملاحظة توثيق بعد.')}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(session.id);
                              setEditingNoteText(session.notes || '');
                            }}
                            className="p-1.5 rounded-lg text-[var(--color-text-muted)] hover:text-amber-500 hover:bg-amber-500/10 transition-colors shrink-0"
                            title={lang === 'en' ? 'Edit note' : 'إضافة / تعديل الملاحظة'}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
