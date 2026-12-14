import { useCallback, useEffect, useState } from 'react';
import { localDay } from './customerSchedule';

export type CalendarGroup = {
  id: string;
  date: string;
  route: string;
  count: number;
  status: string;
  driverRunId: string | null;
  driverName: string | null;
};

type CalendarData = { groups: CalendarGroup[]; needsReview: number };
type LoadCalendar = (start: string, end: string) => PromiseLike<{ data: CalendarData | null; error: unknown }>;

export function calendarWeek(day: string, offset = 0) {
  const monday = new Date(`${day}T12:00:00`);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) + offset * 7);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(date.getDate() + index);
    return { day: localDay(date), label: date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }) };
  });
}

export function useCollectionCalendar(load: LoadCalendar, day: string, enabled: boolean, scope: string) {
  const days = calendarWeek(day);
  const start = days[0].day;
  const end = days[6].day;
  const [revision, setRevision] = useState(0);
  const [cache, setCache] = useState<{ scope: string; weeks: Map<string, CalendarData> }>();
  const [failure, setFailure] = useState<{ scope: string; start: string }>();
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void (async () => {
      try {
        const { data, error } = await load(start, end);
        if (!active) return;
        if (error || !data) {
          setFailure({ scope, start });
          return;
        }
        setFailure(undefined);
        setCache((previous) => {
          const weeks = previous?.scope === scope ? new Map(previous.weeks) : new Map<string, CalendarData>();
          weeks.delete(start);
          weeks.set(start, data);
          if (weeks.size > 8) {
            const oldest = weeks.keys().next().value;
            if (oldest !== undefined) weeks.delete(oldest);
          }
          return { scope, weeks };
        });
      } catch {
        if (active) setFailure({ scope, start });
      }
    })();
    return () => { active = false; };
  }, [start, end, enabled, load, revision, scope]);

  const current = enabled && cache?.scope === scope ? cache.weeks.get(start) : undefined;
  const requestFailed = enabled && failure?.scope === scope && failure.start === start;
  const groups = current?.groups ?? [];
  return {
    days: days.map((item) => ({ ...item, count: groups.reduce((total, group) => total + (group.date === item.day ? group.count : 0), 0) })),
    groups: groups.filter((group) => group.date === day),
    needsReview: current?.needsReview ?? 0,
    loading: enabled && !current && !requestFailed,
    failed: requestFailed && !current,
    stale: requestFailed && Boolean(current),
    refresh,
  };
}
