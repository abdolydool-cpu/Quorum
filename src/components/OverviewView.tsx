import { useState } from 'react';
import {
  ArrowUpRight,
  CalendarPlus,
  Download,
  MessageSquare,
  PhoneCall,
  Plus,
  Sparkles,
} from 'lucide-react';
import type {
  ActivePeerConnection,
  PeerContact,
  ScheduledClass,
  WorkspaceView,
} from '../types/workspace';
import { buildIcsContent, formatCountdown, getClassTimeState, sortClassesByUrgency } from '../utils/scheduling';
import { computeLatencyLabel, formatBytes } from '../utils/transfer';
import { sanitizePeerId } from '../utils/validation';

interface OverviewViewProps {
  connections: ActivePeerConnection[];
  classes: ScheduledClass[];
  contacts: PeerContact[];
  nowMs: number;
  isDemoMode: boolean;
  onNavigate: (view: WorkspaceView) => void;
  onQuickConnect: (peerId: string) => void;
  onStartCall: (peerId: string) => void;
  onOpenChat: (peerId: string) => void;
  onLoadSampleData?: () => Promise<void>;
}

export function OverviewView({
  connections,
  classes,
  contacts,
  nowMs,
  isDemoMode,
  onNavigate,
  onQuickConnect,
  onStartCall,
  onOpenChat,
  onLoadSampleData,
}: OverviewViewProps) {
  const [quickPeerId, setQuickPeerId] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);

  const activePeers = connections.filter((c) => c.state === 'connected');
  const sortedClasses = sortClassesByUrgency(classes, nowMs);
  const nextClass = sortedClasses.find((c) => {
    const st = getClassTimeState(c, nowMs).state;
    return st === 'live' || st === 'starting-soon' || st === 'upcoming';
  });

  const upcomingCount = classes.filter((c) => {
    const st = getClassTimeState(c, nowMs).state;
    return st === 'live' || st === 'starting-soon' || st === 'upcoming';
  }).length;

  const totalBytes = connections.reduce((acc, c) => acc + c.bytesTransferred, 0);

  const handleQuickConnectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizePeerId(quickPeerId);
    if (cleaned.length < 3) {
      setQuickError('Enter a valid PeerJS ID (at least 3 characters).');
      return;
    }
    setQuickError(null);
    onQuickConnect(cleaned);
    setQuickPeerId('');
    onNavigate('connections');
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

  return (
    <div className="space-y-6">
      {!isDemoMode && contacts.length === 0 && classes.length === 0 && onLoadSampleData && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Your cloud workspace is ready</h2>
            <p className="text-xs text-slate-600 mt-1">
              Load sample instructors and scheduled classes to explore reminders, chat, and PeerJS calling immediately.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingSample}
            onClick={async () => {
              setLoadingSample(true);
              try {
                await onLoadSampleData();
              } finally {
                setLoadingSample(false);
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{loadingSample ? 'Loading...' : 'Load Sample Classes & Contacts'}</span>
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <section aria-label="Workspace metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Active Peer Connections</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {activePeers.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {contacts.length} saved in directory
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Scheduled Classes</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {upcomingCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {nextClass ? formatCountdown(nextClass, nowMs) : 'No upcoming sessions'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Data Transferred</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {formatBytes(totalBytes)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            WebRTC direct channel volume
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Average Peer Ping</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {activePeers.length > 0
              ? computeLatencyLabel(
                  activePeers.reduce((acc, p) => acc + (p.latencyMs ?? 25), 0) / activePeers.length
                )
              : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {activePeers.some((p) => p.mediaActive) ? 'Media stream active' : 'Data channels idle'}
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Next Class Spotlight */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Next Scheduled Class
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('schedule')}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Manage Schedule</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {nextClass ? (
            <div className="space-y-4 pt-1">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-medium text-indigo-700">{nextClass.subject}</span>
                  <span aria-hidden="true">·</span>
                  <span>{nextClass.instructor}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{nextClass.durationMinutes} min</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-amber-700 font-medium">
                    {formatCountdown(nextClass, nowMs)}
                  </span>
                </div>
                <h3 className="mt-1.5 font-display text-xl font-semibold text-slate-900">
                  {nextClass.title}
                </h3>
                {nextClass.description && (
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                    {nextClass.description}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                <div className="text-xs text-slate-500">
                  Room Peer ID:{' '}
                  <span className="font-mono text-slate-800">{nextClass.peerRoomId}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadIcs(nextClass)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export .ics</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartCall(nextClass.peerRoomId)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>Join Class Call</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-slate-600">No upcoming classes scheduled yet.</p>
              <button
                type="button"
                onClick={() => onNavigate('schedule')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors cursor-pointer"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>Schedule a Class</span>
              </button>
            </div>
          )}
        </section>

        {/* Quick PeerJS Connect */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Quick PeerJS Connect
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Paste a classmate or instructor&apos;s PeerJS ID to establish a direct WebRTC link.
            </p>
          </div>

          <form onSubmit={handleQuickConnectSubmit} className="space-y-3">
            <div>
              <label htmlFor="quick-peer-id" className="block text-xs font-medium text-slate-700 mb-1">
                Remote PeerJS ID
              </label>
              <div className="flex gap-2">
                <input
                  id="quick-peer-id"
                  type="text"
                  value={quickPeerId}
                  onChange={(e) => setQuickPeerId(e.target.value)}
                  placeholder="e.g. quorum-mentor-elena"
                  className="flex-1 min-w-0 px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Connect</span>
                </button>
              </div>
              {quickError && <p className="mt-1.5 text-xs text-red-600">{quickError}</p>}
            </div>
          </form>

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Live Peer Channels</span>
              <button
                type="button"
                onClick={() => onNavigate('connections')}
                className="text-xs font-medium text-indigo-700 hover:text-indigo-800 cursor-pointer"
              >
                View all
              </button>
            </div>
            {activePeers.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">No active peer channels right now.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {activePeers.slice(0, 3).map((peer) => (
                  <li key={peer.peerId} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{peer.name}</p>
                      <p className="text-xs font-mono text-slate-500 truncate tabular-nums">
                        {peer.peerId} · {computeLatencyLabel(peer.latencyMs)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenChat(peer.peerId)}
                        aria-label={`Chat with ${peer.name}`}
                        className="p-2 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartCall(peer.peerId)}
                        aria-label={`Video call ${peer.name}`}
                        className="p-2 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                      >
                        <PhoneCall className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
