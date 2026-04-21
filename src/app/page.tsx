"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  CalendarDays,
  MapPinned,
  UserCircle,
  LogOut,
  Sun,
  Moon,
  Search,
  Loader2,
  AlertCircle,
  X,
} from "lucide-react";
import ModelViewer from "@/components/ModelViewer";
import { Button } from "@/components/ui/glass-button";
import GlowSearch from "@/components/ui/glow-search";
import { GradientBackground } from "@/components/ui/gradient-background";

const NAV = [
  { id: "schedule", label: "Расписание", icon: CalendarDays },
  { id: "map",      label: "Карта",      icon: MapPinned },
  { id: "profile",  label: "Профиль",    icon: UserCircle },
] as const;

type Tab = (typeof NAV)[number]["id"];

/* ────────────────────────────────────────────────────── */
/*  Sidebar                                               */
/* ────────────────────────────────────────────────────── */

function Sidebar({
  active,
  onTab,
  dark,
  onToggleTheme,
  loggedIn,
  onLogout,
}: {
  active: Tab;
  onTab: (t: Tab) => void;
  dark: boolean;
  onToggleTheme: () => void;
  loggedIn: boolean;
  onLogout: () => void;
}) {
  return (
    <aside className="flex h-full w-[260px] shrink-0 flex-col border-r border-white/[0.06]
                       bg-gradient-to-b from-[#0d0f18] to-[#0a0c14]">
        {/* ── Logo ── */}
        <div className="flex flex-col items-center px-5 pt-7 pb-5">
          <img
            src="/madi-logo.png"
            alt="МАДИ"
            className="h-16 w-16 rounded-2xl object-cover shadow-[0_0_24px_rgba(108,92,231,0.35)]"
          />
          <div className="mt-3 flex flex-col items-center">
            <span className="text-lg font-extrabold tracking-tight text-white">
              МАДИ
            </span>
            <span className="text-[11px] tracking-wide text-white/40 font-medium uppercase">
              Университет
            </span>
          </div>
        </div>

        {/* ── Accent line ── */}
        <div className="mx-5 h-px bg-gradient-to-r from-transparent via-[#6C5CE7]/50 to-transparent" />

        {/* ── Navigation ── */}
        <nav className="mt-4 flex flex-col gap-1.5 px-3">
          <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-widest text-white/25">
            Меню
          </p>
          {NAV.map(({ id, label, icon: Icon }) => {
            const isActive = id === active;
            return (
              <button
                key={id}
                onClick={() => onTab(id)}
                className={`group relative flex items-center gap-3.5 rounded-xl px-4 py-3 text-[13px] font-medium
                            transition-all duration-200 outline-none
                            ${isActive
                              ? "bg-[#6C5CE7]/15 text-white shadow-[inset_0_0_0_1px_rgba(108,92,231,0.25)]"
                              : "text-white/45 hover:bg-white/[0.04] hover:text-white/75"
                            }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="nav-glow"
                    className="absolute inset-0 rounded-xl bg-[#6C5CE7]/10"
                    transition={{ type: "spring", damping: 28, stiffness: 300 }}
                  />
                )}
                <Icon className="relative h-[18px] w-[18px]" />
                <span className="relative">{label}</span>
                {isActive && (
                  <motion.div
                    layoutId="nav-dot"
                    className="absolute right-3 h-1.5 w-1.5 rounded-full bg-[#6C5CE7]
                               shadow-[0_0_6px_rgba(108,92,231,0.8)]"
                    transition={{ type: "spring", damping: 28, stiffness: 400 }}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* ── Bottom: Settings ── */}
        <div className="mt-auto px-3 pb-5 pt-3">
          <div className="mx-2 mb-3 h-px bg-white/[0.06]" />
          <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-widest text-white/25">
            Настройки
          </p>

          {/* Theme toggle */}
          <button
            onClick={onToggleTheme}
            className="flex w-full items-center gap-3.5 rounded-xl px-4 py-2.5 text-[13px] font-medium
                       text-white/45 transition-all duration-200 hover:bg-white/[0.04] hover:text-white/75"
          >
            {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            {dark ? "Светлая тема" : "Тёмная тема"}
          </button>

          {/* Logout (visible when logged in) */}
          <AnimatePresence>
            {loggedIn && (
              <motion.button
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                onClick={onLogout}
                className="flex w-full items-center gap-3.5 rounded-xl px-4 py-2.5 text-[13px] font-medium
                           text-red-400/60 transition-all duration-200 hover:bg-red-500/[0.08] hover:text-red-400"
              >
                <LogOut className="h-[18px] w-[18px]" />
                Выйти из профиля
              </motion.button>
            )}
          </AnimatePresence>

          {/* Version */}
          <p className="mt-4 px-4 text-[10px] text-white/20">v2.0 web</p>
        </div>
      </aside>
  );
}

/* ────────────────────────────────────────────────────── */
/*  App Shell                                             */
/* ────────────────────────────────────────────────────── */

export default function AppShell() {
  const [tab, setTab] = useState<Tab>("schedule");
  const [dark, setDark] = useState(true);
  const [student, setStudent] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const logout = () => {
    setStudent(null);
    setTab("profile");
  };

  return (
    <>
      {/* Mobile menu backdrop */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setMenuOpen(false)}
            className="fixed inset-0 z-40 bg-black/60 md:hidden"
          />
        )}
      </AnimatePresence>

      <div className="flex h-screen overflow-hidden">
        {/* Sidebar — desktop: always visible, mobile: slide-in overlay */}
        <div
          className={`fixed inset-y-0 left-0 z-50 md:relative md:z-auto transition-transform duration-300 ease-out shadow-2xl md:shadow-none ${
            menuOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
          }`}
        >
          <Sidebar
            active={tab}
            onTab={(t) => { setTab(t); setMenuOpen(false); }}
            dark={dark}
            onToggleTheme={() => setDark((v) => !v)}
            loggedIn={student !== null}
            onLogout={() => { logout(); setMenuOpen(false); }}
          />
        </div>

        {/* Content */}
        <div className={`flex min-w-0 flex-1 flex-col overflow-hidden ${dark
          ? "bg-[#12141C] text-[#E8ECF4]"
          : "bg-[#F0F2F8] text-[#1A1D2E]"
        }`}>
          {/* Mobile header with hamburger */}
          <div className={`md:hidden flex items-center gap-3 px-4 py-3 border-b shrink-0 ${
            dark ? "border-white/[0.06]" : "border-gray-200"
          }`}>
            <button
              onClick={() => setMenuOpen(true)}
              className={`flex items-center justify-center w-9 h-9 rounded-lg transition-colors ${
                dark ? "hover:bg-white/[0.06] text-white" : "hover:bg-gray-100 text-gray-900"
              }`}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>
            <span className={`text-sm font-bold ${dark ? "text-white" : "text-gray-900"}`}>МАДИ</span>
            <span className={`text-[11px] ${dark ? "text-white/40" : "text-gray-400"}`}>Университет</span>
          </div>

          <main className="flex-1 overflow-y-auto">
            <AnimatePresence mode="wait">
              <motion.div
                key={tab}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12, ease: "easeOut" }}
                className="h-full"
              >
                {tab === "schedule" && <SchedulePage dark={dark} />}
                {tab === "map"      && <MapPage />}
                {tab === "profile"  && (
                  <ProfilePage
                    dark={dark}
                    student={student}
                    onLogin={setStudent}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>
    </>
  );
}

/* ────────────────────────────────────────────────────── */
/*  Schedule — live from raspisanie.madi.ru               */
/* ────────────────────────────────────────────────────── */

const DAYS_SHORT: Record<string, string> = {
  Понедельник: "Пн", Вторник: "Вт", Среда: "Ср",
  Четверг: "Чт", Пятница: "Пт", Суббота: "Сб", Воскресенье: "Вс",
};

const TYPE_STYLE: Record<string, { bg: string; text: string; border: string }> = {
  Лекции: { bg: "rgba(90,156,255,0.12)", text: "#8CBCFF", border: "rgba(90,156,255,0.25)" },
  "Практические занятия /семинар/": { bg: "rgba(62,216,138,0.12)", text: "#70E8A8", border: "rgba(62,216,138,0.25)" },
  "Лабораторные занятия": { bg: "rgba(240,96,96,0.12)", text: "#FF9090", border: "rgba(240,96,96,0.25)" },
};

const TYPE_STYLE_LIGHT: Record<string, { bg: string; text: string; border: string }> = {
  Лекции: { bg: "rgba(74,141,248,0.10)", text: "#2563EB", border: "rgba(74,141,248,0.20)" },
  "Практические занятия /семинар/": { bg: "rgba(52,199,123,0.10)", text: "#16A34A", border: "rgba(52,199,123,0.20)" },
  "Лабораторные занятия": { bg: "rgba(239,68,68,0.10)", text: "#DC2626", border: "rgba(239,68,68,0.20)" },
};

const DEFAULT_TYPE = { bg: "rgba(240,184,64,0.12)", text: "#FFD870", border: "rgba(240,184,64,0.25)" };
const DEFAULT_TYPE_LIGHT = { bg: "rgba(245,158,11,0.10)", text: "#D97706", border: "rgba(245,158,11,0.20)" };

interface Group { id: string; name: string; }
interface Lesson { time: string; subject: string; type: string; periodicity: string; audience: string; teacher: string; }
interface DaySchedule { day: string; lessons: Lesson[]; }
interface ScheduleInfo { year: string; semester: string; form: string; course: string; profile: string; group: string; }

function normalizeType(raw: string): string {
  if (!raw) return "";
  const lower = raw.toLowerCase();
  if (lower.includes("лекц")) return "Лекции";
  if (lower.includes("практ") || lower.includes("семин")) return "Практические занятия /семинар/";
  if (lower.includes("лабор")) return "Лабораторные занятия";
  return raw;
}

/** Returns "числитель" or "знаменатель" based on the current week within the month.
 *  Even week of month → знаменатель, odd week → числитель. */
function getWeekType(): "числитель" | "знаменатель" {
  const now = new Date();
  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
  let startOffset = firstDay.getDay() - 1; // Monday = 0
  if (startOffset < 0) startOffset = 6; // Sunday wraps to 6
  const weekNum = Math.ceil((now.getDate() + startOffset) / 7);
  return weekNum % 2 === 0 ? "знаменатель" : "числитель";
}

function SchedulePage({ dark }: { dark: boolean }) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [query, setQuery] = useState("");
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);
  const [schedule, setSchedule] = useState<{ info: ScheduleInfo; days: DaySchedule[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [dayFilter, setDayFilter] = useState<string | null>(null);
  const [weekFilter, setWeekFilter] = useState<"auto" | "числитель" | "знаменатель" | "все">("auto");
  const [groupsLoaded, setGroupsLoaded] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Load groups list on mount
  useEffect(() => {
    fetch("/api/schedule?action=groups")
      .then((r) => r.json())
      .then((data: Group[]) => { setGroups(data); setGroupsLoaded(true); })
      .catch(() => setError("Не удалось загрузить список групп"));
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const loadSchedule = useCallback(async (group: Group) => {
    setLoading(true);
    setError("");
    setSchedule(null);
    setDayFilter(null);
    try {
      const r = await fetch(`/api/schedule?group_id=${encodeURIComponent(group.id)}&group_name=${encodeURIComponent(group.name)}`);
      const data = await r.json();
      if (data.error) throw new Error(data.error);
      setSchedule(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSelect = (group: Group) => {
    setSelectedGroup(group);
    setQuery(group.name);
    setShowDropdown(false);
    loadSchedule(group);
  };

  const handleClear = () => {
    setSelectedGroup(null);
    setQuery("");
    setSchedule(null);
    setError("");
    setDayFilter(null);
    inputRef.current?.focus();
  };

  const filteredGroups = query.length > 0
    ? groups.filter((g) => g.name.toLowerCase().includes(query.toLowerCase()))
    : groups;

  const days = schedule?.days ?? [];
  const filtered = dayFilter ? days.filter((d) => d.day === dayFilter) : days;

  // Week type filter — "auto" resolves to current week type
  const currentWeekType = getWeekType();
  const effectiveWeek = weekFilter === "auto" ? currentWeekType : weekFilter === "все" ? null : weekFilter;

  const typeMap = dark ? TYPE_STYLE : TYPE_STYLE_LIGHT;
  const defaultType = dark ? DEFAULT_TYPE : DEFAULT_TYPE_LIGHT;
  const pillBase = dark
    ? "border-white/[0.08] bg-white/[0.03] text-white/45 hover:text-white/70"
    : "border-black/[0.08] bg-white text-gray-500 hover:text-gray-700";
  const pillActive = dark
    ? "border-[#6C5CE7]/40 bg-[#6C5CE7]/15 text-[#a29bfe]"
    : "border-indigo-300 bg-indigo-50 text-indigo-600";
  const cardBg = dark ? "bg-white/[0.03] border-white/[0.06] hover:bg-white/[0.05]" : "bg-white border-gray-200 hover:shadow-lg";
  const headingColor = dark ? "text-white" : "text-gray-900";
  const subColor = dark ? "text-white/40" : "text-gray-500";
  const mutedColor = dark ? "text-white/35" : "text-gray-400";
  const inputClass = dark
    ? "border-white/[0.08] bg-white/[0.04] text-white placeholder:text-white/20 focus:border-[#6C5CE7] focus:ring-[#6C5CE7]"
    : "border-gray-200 bg-gray-50 text-gray-900 placeholder:text-gray-400 focus:border-indigo-400 focus:ring-indigo-400";

  return (
    <GradientBackground dark={dark} className="min-h-full">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-6">
          <h1 className={`text-2xl font-bold tracking-tight ${headingColor}`}>
            Расписание
          </h1>
          <p className={`mt-1 text-sm ${subColor}`}>
            {schedule
              ? ""
              : "Данные с сайта raspisanie.madi.ru"
            }
          </p>
        </div>

      {/* Week type filter (числитель/знаменатель) */}
      <div className="mb-6 flex items-center gap-2 overflow-x-auto pb-2 md:flex-wrap md:overflow-x-visible md:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <span className={`text-xs font-medium ${subColor}`}>
          Неделя
        </span>
        {([
          { key: "auto" as const, label: currentWeekType === "числитель" ? "Авто (Числитель)" : "Авто (Знаменатель)" },
          { key: "числитель" as const, label: "Числитель" },
          { key: "знаменатель" as const, label: "Знаменатель" },
          { key: "все" as const, label: "Все" },
        ]).map((opt) => {
          const isActive = weekFilter === opt.key;
          return (
            <Button
              key={opt.key}
              dark={dark}
              onClick={() => setWeekFilter(opt.key)}
              variant={isActive ? "solid" : "default"}
              size="sm"
            >
              {opt.label}
            </Button>
          );
        })}
        <span className={`ml-auto text-[11px] font-mono ${subColor}`}>
          {currentWeekType === "числитель" ? "● Нечётная" : "● Чётная"}
        </span>
      </div>

      {/* Group search */}
      <div className="relative mb-6 flex justify-center" ref={dropdownRef}>
        <div className="w-full max-w-md">
          <GlowSearch
            ref={inputRef}
            value={query}
            onChange={(v) => { setQuery(v); setShowDropdown(true); }}
            onFocus={() => setShowDropdown(true)}
            onClear={handleClear}
            placeholder="Начните вводить название группы..."
          />
        </div>

        {/* Dropdown */}
        <AnimatePresence>
          {showDropdown && !selectedGroup && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.15 }}
              className={`absolute top-full left-1/2 -translate-x-1/2 mt-2 max-h-64 w-full max-w-md overflow-y-auto rounded-xl border
                         ${dark ? "border-white/[0.08] bg-[#16182A]" : "border-gray-200 bg-white"}
                         shadow-xl z-50 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}
            >
              {!groupsLoaded ? (
                <div className={`flex items-center gap-2 px-4 py-3 text-sm ${mutedColor}`}>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Загрузка групп...
                </div>
              ) : filteredGroups.length === 0 ? (
                <div className={`px-4 py-3 text-sm ${mutedColor}`}>Группа не найдена</div>
              ) : (
                filteredGroups.slice(0, 50).map((g) => (
                  <button
                    key={g.id}
                    onClick={() => handleSelect(g)}
                    className={`w-full px-4 py-2 text-left text-sm transition-colors
                               ${dark ? "text-white/70 hover:bg-white/[0.06] hover:text-white" : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"}`}
                  >
                    {g.name}
                  </button>
                ))
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Loading */}
      {loading && (
        <div className={`flex items-center gap-2 text-sm ${mutedColor}`}>
          <Loader2 className="h-4 w-4 animate-spin" /> Загрузка расписания...
        </div>
      )}

      {/* Error */}
      {error && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          className="mb-4 flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/5 px-4 py-3 text-sm text-red-400"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </motion.div>
      )}

      {/* Day pills */}
      {schedule && !loading && (
        <div className="mb-6 flex gap-2 overflow-x-auto pb-2 md:flex-wrap md:overflow-x-visible md:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <Button
            dark={dark}
            onClick={() => setDayFilter(null)}
            variant={dayFilter === null ? "solid" : "default"}
          >
            Все дни
          </Button>
          {days.map((d) => {
            const isActive = dayFilter === d.day;
            return (
              <Button
                key={d.day}
                dark={dark}
                onClick={() => setDayFilter(isActive ? null : d.day)}
                variant={isActive ? "solid" : "default"}
              >
                {DAYS_SHORT[d.day] ?? d.day}
              </Button>
            );
          })}
        </div>
      )}

      {/* Schedule grid */}
      {schedule && !loading && (
        <div className="grid gap-3 lg:grid-cols-2">
          <AnimatePresence mode="wait">
            <motion.div
              key={dayFilter ?? "__all__"}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.15, ease: "easeOut" }}
              className="contents"
            >
              {filtered.flatMap((day) =>
                day.lessons
                  .filter((l) => {
                    if (!effectiveWeek) return true;
                    const p = l.periodicity;
                    if (!p || p === "Еженедельно") return true;
                    const pLow = p.toLowerCase();
                    const wLow = effectiveWeek.toLowerCase();
                    if (pLow === wLow) return true;
                    if (pLow.startsWith(wLow.substring(0, 4))) return true;
                    return false;
                  })
                  .map((lesson, i) => (
                  <LessonCardLive
                    key={`${day.day}-${i}`}
                    lesson={lesson}
                    cardBg={cardBg}
                    typeMap={typeMap}
                    defaultType={defaultType}
                    mutedColor={mutedColor}
                    headingColor={headingColor}
                  />
                ))
              )}
              {filtered.length === 0 && (
                <div
                  className={`col-span-full text-center py-12 ${mutedColor}`}
                >
                  <p className="text-sm">Нет занятий</p>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      )}
      </div>
    </GradientBackground>
  );
}

function LessonCardLive({
  lesson, cardBg, typeMap, defaultType, mutedColor, headingColor,
}: {
  lesson: Lesson;
  cardBg: string;
  typeMap: Record<string, { bg: string; text: string; border: string }>;
  defaultType: { bg: string; text: string; border: string };
  mutedColor: string;
  headingColor: string;
}) {
  const normType = normalizeType(lesson.type);
  const ts = typeMap[normType] ?? defaultType;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={`group rounded-xl border p-4 transition-all duration-200 ${cardBg}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className={`text-[13px] font-semibold leading-tight ${headingColor}`}>
            {lesson.subject}
          </p>
          <p className={`mt-1 text-xs ${mutedColor}`}>{lesson.teacher}</p>
          {lesson.audience && <p className={`mt-0.5 text-xs ${mutedColor}`}>Ауд. {lesson.audience}</p>}
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <span className={`text-xs font-mono ${mutedColor}`}>{lesson.time}</span>
          <span
            className="inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
            style={{ background: ts.bg, color: ts.text, borderColor: ts.border }}
          >
            {normType || lesson.type}
          </span>
        </div>
      </div>
    </motion.div>
  );
}

/* ────────────────────────────────────────────────────── */
/*  Map                                                   */
/* ────────────────────────────────────────────────────── */

function MapPage() {
  return <ModelViewer />;
}

/* ────────────────────────────────────────────────────── */
/*  Profile                                               */
/* ────────────────────────────────────────────────────── */

const STUDENTS: Record<string, {
  full_name: string;
  group: string;
  course: number;
  faculty: string;
}> = {
  АБ123456: { full_name: "Сидоренко Иван Денисович",     group: "1НТ5",  course: 1, faculty: "АТФ" },
  ВГ789012: { full_name: "Петрова Мария Сергеевна",      group: "УК2-03", course: 3, faculty: "Транспортное строительство" },
  ДЕ345678: { full_name: "Сидоров Алексей Дмитриевич",   group: "АТ1-02", course: 1, faculty: "Автомобильный транспорт" },
};

function ProfilePage({
  dark, student, onLogin,
}: {
  dark: boolean;
  student: string | null;
  onLogin: (code: string) => void;
}) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return localStorage.getItem("madi_avatar") ?? null;
  });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const data = student ? STUDENTS[student] : null;

  const headingColor = dark ? "text-white" : "text-gray-900";
  const subColor = dark ? "text-white/40" : "text-gray-500";
  const cardBg = dark ? "bg-white/[0.03] border-white/[0.06]" : "bg-white border-gray-200";
  const mutedColor = dark ? "text-white/35" : "text-gray-400";
  const inputClass = dark
    ? "border-white/[0.08] bg-white/[0.04] text-white placeholder:text-white/20 focus:border-[#6C5CE7] focus:ring-[#6C5CE7]"
    : "border-gray-200 bg-gray-50 text-gray-900 placeholder:text-gray-400 focus:border-indigo-400 focus:ring-indigo-400";
  const btnPrimary = "bg-[#6C5CE7] text-white hover:brightness-110";
  const initialsBg = dark ? "bg-[#6C5CE7]/15 text-[#a29bfe]" : "bg-indigo-100 text-indigo-600";

  // Login
  if (!data) {
    return (
      <GradientBackground dark={dark} className="min-h-full flex items-center justify-center">
        <div className="flex min-h-full items-center justify-center px-4 py-12">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className={`w-full max-w-sm rounded-2xl border p-8 ${cardBg}`}
        >
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl
                            bg-[linear-gradient(135deg,#6C5CE7,#a29bfe)] shadow-[0_0_20px_rgba(108,92,231,0.3)]">
              <UserCircle className="h-7 w-7 text-white" />
            </div>
            <h2 className={`text-xl font-bold ${headingColor}`}>Вход в профиль</h2>
            <p className={`mt-1 text-sm ${subColor}`}>Введите номер зачётной книжки</p>
          </div>

          <div className="space-y-4">
            <div>
              <label className={`mb-1.5 block text-sm font-medium ${subColor}`}>
                Номер зачётки
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => { setCode(e.target.value); setError(""); }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    const key = code.trim().toUpperCase();
                    if (STUDENTS[key]) { onLogin(key); setError(""); }
                    else setError("Зачётная книжка не найдена");
                  }
                }}
                placeholder="АБ123456"
                className={`w-full rounded-xl border px-4 py-2.5 text-sm outline-none ring-1 ring-transparent
                           focus:outline-none transition-all duration-150 ${inputClass}`}
              />
              <p className={`mt-1 text-xs ${mutedColor}`}>
                Демо: АБ123456, ВГ789012, ДЕ345678
              </p>
            </div>

            {error && (
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-sm text-red-400">
                {error}
              </motion.p>
            )}

            <button
              onClick={() => {
                const key = code.trim().toUpperCase();
                if (STUDENTS[key]) { onLogin(key); setError(""); }
                else setError("Зачётная книжка не найдена");
              }}
              className={`w-full rounded-xl py-2.5 text-sm font-semibold transition-all duration-150
                         active:scale-[0.98] ${btnPrimary}`}
            >
              Войти
            </button>
          </div>
        </motion.div>
      </div>
      </GradientBackground>
    );
  }

  // Profile
  const initials = data.full_name.split(" ").map((w) => w[0]).join("").slice(0, 2);

  return (
    <GradientBackground dark={dark} className="min-h-full">
      <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 lg:px-8">
      <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
        <div className={`rounded-2xl border p-6 ${cardBg}`}>
          <div className="flex items-center gap-4">
            {/* Avatar with upload */}
            <div className="relative group">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt="Аватар"
                  className="h-16 w-16 shrink-0 rounded-2xl object-cover"
                />
              ) : (
                <div className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl
                                text-lg font-bold ${initialsBg}`}>
                  {initials}
                </div>
              )}
              {/* Upload overlay */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="absolute inset-0 flex items-center justify-center rounded-2xl
                           bg-black/50 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                title="Загрузить аватар"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-white" fill="none"
                     viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round"
                        d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                </svg>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 5 * 1024 * 1024) {
                    setError("Файл слишком большой (макс. 5 МБ)");
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => {
                    const url = reader.result as string;
                    setAvatarUrl(url);
                    localStorage.setItem("madi_avatar", url);
                  };
                  reader.readAsDataURL(file);
                }}
              />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className={`truncate text-lg font-bold ${headingColor}`}>{data.full_name}</h2>
              <p className={`text-sm ${subColor}`}>
                {data.group} &bull; {data.course} курс &bull; {data.faculty}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {[
            { label: "ФИО",       value: data.full_name },
            { label: "Группа",    value: data.group },
            { label: "Курс",      value: String(data.course) },
            { label: "Факультет", value: data.faculty },
          ].map(({ label, value }) => (
            <div key={label} className={`rounded-xl border p-4 ${cardBg}`}>
              <p className={`text-xs ${mutedColor}`}>{label}</p>
              <p className={`mt-0.5 text-sm font-semibold ${headingColor}`}>{value}</p>
            </div>
          ))}
        </div>
      </motion.div>
      </div>
    </GradientBackground>
  );
}
