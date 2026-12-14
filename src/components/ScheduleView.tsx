import { useState } from 'react';
import {
  Bell,
  BellRing,
  CalendarPlus,
  CheckCircle2,
  Download,
  Pencil,
  PhoneCall,
  Search,
  Trash2,
} from 'lucide-react';
import type { ClassStatus, PeerContact, ScheduledClass } from '../types/workspace';
import {
  buildIcsContent,
  formatCountdown,
  getClassTimeState,
  sortClassesByUrgency,
} from '../utils/scheduling';
import { validateClassForm } from '../utils/validation';

interface ScheduleViewProps {
  classes: ScheduledClass[];
  contacts: PeerContact[];
  defaultPeerId: string;
  defaultInstructor: string;
  nowMs: number;
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestNotifications: () => Promise<void>;
  onTriggerTestReminder: () => void;
  onCreateClass: (
    input: Omit<ScheduledClass, 'id' | 'ownerId' | 'status' | 'reminderAcked' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateClass: (
    classId: string,
    input: Omit<ScheduledClass, 'id' | 'ownerId' | 'status' | 'reminderAcked' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onUpdateStatus: (classId: string, status: ClassStatus) => Promise<void>;
  onAckReminder: (classId: string) => Promise<void>;
  onDeleteClass: (classId: string) => Promise<void>;
  onJoinClassCall: (peerRoomId: string) => void;
}

function toLocalDatetimeValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ScheduleView({
  classes,
  contacts,
  defaultPeerId,
  defaultInstructor,
  nowMs,
  notificationPermission,
  onRequestNotifications,
  onTriggerTestReminder,
  onCreateClass,
  onUpdateClass,
  onUpdateStatus,
  onAckReminder,
  onDeleteClass,
  onJoinClassCall,
}: ScheduleViewProps) {
  const [filterTab, setFilterTab] = useState<'upcoming' | 'live' | 'completed' | 'all'>('upcoming');
  const [searchTerm, setSearchTerm] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingClassId, setEditingClassId] = useState<string | null>(null);

  const defaultStartLocal = toLocalDatetimeValue(new Date(Date.now() + 30 * 60_000).toISOString());

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [instructor, setInstructor] = useState(defaultInstructor);
  const [startLocal, setStartLocal] = useState(defaultStartLocal);
  const [durationMinutes, setDurationMinutes] = useState(50);
  const [reminderMinutes, setReminderMinutes] = useState(15);
  const [peerRoomId, setPeerRoomId] = useState(defaultPeerId);
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const openCreateForm = () => {
    setEditingClassId(null);
    setTitle('');
    setSubject('');
    setInstructor(defaultInstructor);
    setStartLocal(toLocalDatetimeValue(new Date(Date.now() + 20 * 60_000).toISOString()));
    setDurationMinutes(50);
    setReminderMinutes(15);
    setPeerRoomId(contacts[0]?.peerId || defaultPeerId);
    setDescription('');
    setFormError(null);
    setShowForm(true);
  };

  const openEditForm = (cls: ScheduledClass) => {
    setEditingClassId(cls.id);
    setTitle(cls.title);
    setSubject(cls.subject);
    setInstructor(cls.instructor);
    setStartLocal(toLocalDatetimeValue(cls.startTimeIso));
    setDurationMinutes(cls.durationMinutes);
    setReminderMinutes(cls.reminderMinutes);
    setPeerRoomId(cls.peerRoomId);
    setDescription(cls.description);
    setFormError(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedStart = startLocal ? new Date(startLocal).toISOString() : '';
    const check = validateClassForm({
      title,
      subject,
      instructor,
      startTimeIso: parsedStart,
      durationMinutes,
      reminderMinutes,
      peerRoomId,
      description,
    });

    if (!check.ok || !check.sanitized) {
      setFormError(check.error || 'Please check the class fields.');
      return;
    }

    setFormError(null);
    setSaving(true);
    try {
      if (editingClassId) {
        await onUpdateClass(editingClassId, check.sanitized);
      } else {
        await onCreateClass(check.sanitized);
      }
      setShowForm(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadIcs = (cls: ScheduledClass) => {
    const ics = buildIcsContent(cls);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${cls.subject.replace(/\s+/g, '_')}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const sorted = sortClassesByUrgency(classes, nowMs);
  const filtered = sorted.filter((cls) => {
    const timing = getClassTimeState(cls, nowMs);
    const matchesTab =
      filterTab === 'all' ||
      (filterTab === 'live' && timing.state === 'live') ||
      (filterTab === 'completed' && (timing.state === 'ended' || timing.state === 'cancelled')) ||
      (filterTab === 'upcoming' &&
        (timing.state === 'upcoming' || timing.state === 'starting-soon' || timing.state === 'live'));

    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      cls.title.toLowerCase().includes(q) ||
      cls.subject.toLowerCase().includes(q) ||
      cls.instructor.toLowerCase().includes(q);

    return matchesTab && matchesSearch;
  });

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Class Schedule &amp; Reminders
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Schedule live PeerJS classes, configure reminder lead times, and export calendar invites.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {notificationPermission !== 'unsupported' && notificationPermission !== 'granted' && (
            <button
              type="button"
              onClick={() => void onRequestNotifications()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Enable Browser Alerts</span>
            </button>
          )}
          <button
            type="button"
            onClick={onTriggerTestReminder}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BellRing className="w-3.5 h-3.5" />
            <span>Test Reminder</span>
          </button>
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            <span>Schedule Class</span>
          </button>
        </div>
      </section>

      {/* Create / Edit Form */}
      {showForm && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              {editingClassId ? 'Edit Scheduled Class' : 'Schedule New Class'}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-6">
              <label htmlFor="cls-title" className="block text-xs font-medium text-slate-700 mb-1">
                Class Title
              </label>
              <input
                id="cls-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. WebRTC Audio & Video Workshop"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="cls-subject" className="block text-xs font-medium text-slate-700 mb-1">
                Course / Subject
              </label>
              <input
                id="cls-subject"
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="CS 402"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="cls-instructor" className="block text-xs font-medium text-slate-700 mb-1">
                Instructor
              </label>
              <input
                id="cls-instructor"
                type="text"
                value={instructor}
                onChange={(e) => setInstructor(e.target.value)}
                placeholder="Dr. Elena Chen"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="md:col-span-4">
              <label htmlFor="cls-start" className="block text-xs font-medium text-slate-700 mb-1">
                Start Date &amp; Time
              </label>
              <input
                id="cls-start"
                type="datetime-local"
                value={startLocal}
                onChange={(e) => setStartLocal(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="cls-duration" className="block text-xs font-medium text-slate-700 mb-1">
                Duration (min)
              </label>
              <input
                id="cls-duration"
                type="number"
                min={5}
                max={480}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="cls-reminder" className="block text-xs font-medium text-slate-700 mb-1">
                Reminder Lead Time
              </label>
              <select
                id="cls-reminder"
                value={reminderMinutes}
                onChange={(e) => setReminderMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value={5}>5 minutes before</option>
                <option value={10}>10 minutes before</option>
                <option value={15}>15 minutes before</option>
                <option value={30}>30 minutes before</option>
                <option value={60}>1 hour before</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <label htmlFor="cls-peer-room" className="block text-xs font-medium text-slate-700 mb-1">
                Host PeerJS Room ID
              </label>
              <input
                id="cls-peer-room"
                type="text"
                value={peerRoomId}
                onChange={(e) => setPeerRoomId(e.target.value)}
                placeholder="quorum-mentor-elena"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="md:col-span-12">
              <label htmlFor="cls-desc" className="block text-xs font-medium text-slate-700 mb-1">
                Agenda / Notes
              </label>
              <input
                id="cls-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Topics, required files, or lab instructions..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {formError && (
              <div className="md:col-span-12">
                <p role="alert" className="text-xs text-red-700">
                  {formError}
                </p>
              </div>
            )}

            <div className="md:col-span-12 flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : editingClassId ? 'Save Changes' : 'Create Class'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Filter Bar & Class List */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            {(
              [
                { id: 'upcoming', label: 'Upcoming' },
                { id: 'live', label: 'Live Now' },
                { id: 'completed', label: 'Completed' },
                { id: 'all', label: 'All' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filterTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search scheduled classes"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search title, subject, instructor..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full sm:w-64"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700">No classes found in this view</p>
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors cursor-pointer"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Schedule Your First Class</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((cls) => {
              const timing = getClassTimeState(cls, nowMs);
              const startDate = new Date(cls.startTimeIso);
              const dateLabel = startDate.toLocaleString([], {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              });

              const stateColor =
                timing.state === 'live'
                  ? 'text-emerald-700'
                  : timing.state === 'starting-soon'
                    ? 'text-amber-700'
                    : timing.state === 'ended'
                      ? 'text-slate-500'
                      : 'text-indigo-700';

              return (
                <div
                  key={cls.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-slate-800">{cls.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span>{cls.instructor}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{dateLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{cls.durationMinutes} min</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-mono font-medium tabular-nums ${stateColor}`}>
                        {formatCountdown(cls, nowMs)}
                      </span>
                    </div>

                    <h3 className="font-display text-base font-semibold text-slate-900">
                      {cls.title}
                    </h3>

                    {cls.description && (
                      <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                        {cls.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 pt-0.5">
                      <span>
                        Peer Room:{' '}
                        <span className="font-mono text-slate-800">{cls.peerRoomId}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Reminder: {cls.reminderMinutes}m prior
                        {cls.reminderAcked ? ' (Acknowledged)' : ''}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {timing.state === 'starting-soon' && !cls.reminderAcked && (
                      <button
                        type="button"
                        onClick={() => void onAckReminder(cls.id)}
                        className="px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-100 hover:bg-amber-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Dismiss Reminder
                      </button>
                    )}

                    {timing.state !== 'ended' && timing.state !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => onJoinClassCall(cls.peerRoomId)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        <span>Join Call</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleDownloadIcs(cls)}
                      aria-label={`Export ${cls.title} to calendar`}
                      className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                    </button>

                    {cls.status !== 'completed' && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditForm(cls)}
                          aria-label={`Edit ${cls.title}`}
                          className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onUpdateStatus(cls.id, 'completed')}
                          aria-label={`Mark ${cls.title} completed`}
                          className="p-2 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => void onDeleteClass(cls.id)}
                      aria-label={`Delete ${cls.title}`}
                      className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
