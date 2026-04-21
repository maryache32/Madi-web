import { NextRequest, NextResponse } from "next/server";
import * as cheerio from "cheerio";

const BASE = "https://raspisanie.madi.ru";

/* Workaround for raspisanie.madi.ru self-signed / incomplete cert chain */
async function safeFetch(url: string, init?: RequestInit & { body?: string }) {
  return import("https").then(https =>
    new Promise<{ ok: boolean; status: number; text: () => Promise<string> }>((resolve, reject) => {
      const urlObj = new URL(url);
      const req = https.request(url, {
        method: init?.method || "GET",
        hostname: urlObj.hostname,
        path: urlObj.pathname + urlObj.search,
        rejectUnauthorized: false,
        headers: { "Content-Type": "application/x-www-form-urlencoded" } as Record<string, string>,
      }, (res) => {
        let body = "";
        res.on("data", (chunk: Buffer) => { body += chunk; });
        res.on("end", () => resolve({ ok: res.statusCode! >= 200 && res.statusCode! < 300, status: res.statusCode!, text: () => Promise.resolve(body) }));
      });
      req.on("error", reject);
      if (init?.body) req.write(init.body);
      req.end();
    })
  );
}

interface Group {
  id: string;
  name: string;
}

interface Lesson {
  time: string;
  subject: string;
  type: string;
  periodicity: string;
  audience: string;
  teacher: string;
}

interface DaySchedule {
  day: string;
  lessons: Lesson[];
}

interface ScheduleInfo {
  year: string;
  semester: string;
  form: string;
  course: string;
  profile: string;
  group: string;
}

interface ScheduleResponse {
  info: ScheduleInfo;
  days: DaySchedule[];
}

/* ── Cache: groups list ── */
let groupsCache: { data: Group[]; ts: number } | null = null;
const GROUPS_TTL = 1000 * 60 * 30; // 30 min

async function fetchGroups(): Promise<Group[]> {
  if (groupsCache && Date.now() - groupsCache.ts < GROUPS_TTL) {
    return groupsCache.data;
  }

  const res = await safeFetch(`${BASE}/tplan/tasks/task3,7_fastview.php`, {
    method: "POST",
    body: "step_no=1&task_id=7",
  });

  if (!res.ok) throw new Error(`Failed to fetch groups: ${res.status}`);

  const html = await res.text();
  const $ = cheerio.load(html);

  const groups: Group[] = [];
  $("li[value]").each((_, el) => {
    const id = $(el).attr("value") || "";
    const name = $(el).text().trim();
    if (id && name) groups.push({ id, name });
  });

  groupsCache = { data: groups, ts: Date.now() };
  return groups;
}

/* ── Cache: schedule per group ── */
const schedCache = new Map<string, { data: ScheduleResponse; ts: number }>();
const SCHED_TTL = 1000 * 60 * 10; // 10 min

async function fetchSchedule(groupId: string, groupName: string): Promise<ScheduleResponse> {
  const cacheKey = `${groupId}-${groupName}`;
  const cached = schedCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < SCHED_TTL) {
    return cached.data;
  }

  const res = await safeFetch(`${BASE}/tplan/tasks/tableFiller.php`, {
    method: "POST",
    body: new URLSearchParams({
      tab: "7",
      gp_id: groupId,
      gp_name: groupName,
    }).toString(),
  });

  if (!res.ok) throw new Error(`Failed to fetch schedule: ${res.status}`);

  const html = await res.text();

  if (html.includes("информация не найдена")) {
    throw new Error("Расписание не найдено для данной группы");
  }

  const $ = cheerio.load(html);
  const result: ScheduleResponse = {
    info: { year: "", semester: "", form: "", course: "", profile: "", group: groupName },
    days: [],
  };

  // Parse info table
  const infoRows = $("table.selectors tr");
  infoRows.each((_, row) => {
    const th = $(row).find("th").text().trim();
    const td = $(row).find("td").text().trim();
    if (th.includes("Учебный год")) result.info.year = td;
    else if (th.includes("Семестр")) result.info.semester = td;
    else if (th.includes("Форма")) result.info.form = td;
    else if (th.includes("Курс")) result.info.course = td;
    else if (th.includes("Профиль")) result.info.profile = td;
  });

  // Parse timetable
  const timetable = $("table.timetable");
  let currentDay = "";

  timetable.find("tr").each((_, row) => {
    const header = $(row).find("th[colspan]");
    if (header.length) {
      currentDay = header.text().trim();
      // Пропускаем "Полнодневные занятия" — не создаём для них день
      if (!currentDay.includes("Полнодневные")) {
        result.days.push({ day: currentDay, lessons: [] });
      }
      return;
    }

    // Skip header row with column names
    const firstTd = $(row).find("td:first-child b");
    if (firstTd.text().includes("Время занятий")) return;

    // Skip non-day headers like "Полнодневные занятия"
    if (currentDay === "Полнодневные занятия") return;

    // Lesson row
    const cells = $(row).find("td");
    if (cells.length < 6) return;

    const time = cells.eq(0).text().trim();
    if (!time) return;

    const subject = cells.eq(1).text().trim();
    if (!subject) return;

    const dayEntry = result.days[result.days.length - 1];
    if (!dayEntry) return;

    dayEntry.lessons.push({
      time,
      subject,
      type: cells.eq(2).text().trim(),
      periodicity: cells.eq(3).text().trim(),
      audience: cells.eq(4).text().trim(),
      teacher: cells.eq(5).text().trim().replace(/\s{2,}/g, " "),
    });
  });

  schedCache.set(cacheKey, { data: result, ts: Date.now() });
  return result;
}

/* ── API handlers ── */

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");

  try {
    if (action === "groups") {
      const groups = await fetchGroups();
      return NextResponse.json(groups);
    }

    const groupId = searchParams.get("group_id");
    const groupName = searchParams.get("group_name");

    if (!groupId || !groupName) {
      return NextResponse.json(
        { error: "Missing group_id or group_name" },
        { status: 400 },
      );
    }

    const schedule = await fetchSchedule(groupId, groupName);
    return NextResponse.json(schedule);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
