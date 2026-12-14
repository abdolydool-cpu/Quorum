import type { ScheduledClass } from '../types/workspace';

export type ClassTimeState = 'upcoming' | 'starting-soon' | 'live' | 'ended' | 'cancelled';

export interface ClassTimingInfo {
  state: ClassTimeState;
  minutesUntilStart: number;
  minutesRemaining: number;
  progressPercent: number;
}

export function getClassTimeState(cls: ScheduledClass, nowMs: number): ClassTimingInfo {
  if (cls.status === 'cancelled') {
    return {
      state: 'cancelled',
      minutesUntilStart: 0,
      minutesRemaining: 0,
      progressPercent: 0,
    };
  }

  const startMs = Date.parse(cls.startTimeIso);
  const endMs = startMs + cls.durationMinutes * 60_000;

  if (cls.status === 'completed' || nowMs >= endMs) {
    return {
      state: 'ended',
      minutesUntilStart: Math.round((startMs - nowMs) / 60_000),
      minutesRemaining: 0,
      progressPercent: 100,
    };
  }

  if (cls.status === 'live' || (nowMs >= startMs && nowMs < endMs)) {
    const elapsed = Math.max(0, nowMs - startMs);
    const total = Math.max(1, cls.durationMinutes * 60_000);
    return {
      state: 'live',
      minutesUntilStart: 0,
      minutesRemaining: Math.max(1, Math.ceil((endMs - nowMs) / 60_000)),
      progressPercent: Math.min(100, Math.round((elapsed / total) * 100)),
    };
  }

  const minutesUntilStart = Math.max(0, Math.ceil((startMs - nowMs) / 60_000));
  const reminderWindow = Math.max(5, cls.reminderMinutes);

  return {
    state: minutesUntilStart <= reminderWindow ? 'starting-soon' : 'upcoming',
    minutesUntilStart,
    minutesRemaining: cls.durationMinutes,
    progressPercent: 0,
  };
}

export function getDueReminders(classes: ScheduledClass[], nowMs: number): ScheduledClass[] {
  return classes.filter((cls) => {
    if (cls.status === 'cancelled' || cls.status === 'completed' || cls.reminderAcked) {
      return false;
    }
    const startMs = Date.parse(cls.startTimeIso);
    if (!Number.isFinite(startMs)) return false;

    const leadMs = cls.reminderMinutes * 60_000;
    const endMs = startMs + cls.durationMinutes * 60_000;
    return nowMs >= startMs - leadMs && nowMs < endMs;
  });
}

export function formatCountdown(cls: ScheduledClass, nowMs: number): string {
  const info = getClassTimeState(cls, nowMs);
  if (info.state === 'cancelled') return 'Cancelled';
  if (info.state === 'ended') return 'Completed';
  if (info.state === 'live') return `Live · ${info.minutesRemaining}m left`;

  const diffMs = Math.max(0, Date.parse(cls.startTimeIso) - nowMs);
  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;

  if (days > 0) return `In ${days}d ${hours}h`;
  if (hours > 0) return `In ${hours}h ${mins}m`;
  if (mins > 0) return `In ${mins}m ${String(secs).padStart(2, '0')}s`;
  return `In ${secs}s`;
}

export function sortClassesByUrgency(classes: ScheduledClass[], nowMs: number): ScheduledClass[] {
  const rank: Record<ClassTimeState, number> = {
    live: 0,
    'starting-soon': 1,
    upcoming: 2,
    ended: 3,
    cancelled: 4,
  };

  return [...classes].sort((a, b) => {
    const stateA = getClassTimeState(a, nowMs).state;
    const stateB = getClassTimeState(b, nowMs).state;
    if (rank[stateA] !== rank[stateB]) {
      return rank[stateA] - rank[stateB];
    }
    return Date.parse(a.startTimeIso) - Date.parse(b.startTimeIso);
  });
}

function toIcsUtc(iso: string): string {
  const d = new Date(iso);
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function buildIcsContent(cls: ScheduledClass): string {
  const startMs = Date.parse(cls.startTimeIso);
  const endIso = new Date(startMs + cls.durationMinutes * 60_000).toISOString();
  const escapeIcs = (str: string) =>
    str.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Quorum//Class Scheduler//EN',
    'BEGIN:VEVENT',
    `UID:${cls.id}@quorum.app`,
    `DTSTAMP:${toIcsUtc(new Date().toISOString())}`,
    `DTSTART:${toIcsUtc(cls.startTimeIso)}`,
    `DTEND:${toIcsUtc(endIso)}`,
    `SUMMARY:${escapeIcs(`${cls.subject}: ${cls.title}`)}`,
    `DESCRIPTION:${escapeIcs(`Instructor: ${cls.instructor}\\nPeer Room ID: ${cls.peerRoomId}\\n${cls.description}`)}`,
    `LOCATION:${escapeIcs(`Quorum Peer Room (${cls.peerRoomId})`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}
