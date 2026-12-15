import { useRef, useState } from 'react';
import {
  Calendar,
  Check,
  Copy,
  Download,
  Link2,
  MessageSquare,
  PenTool,
  PhoneCall,
  Plus,
  Video,
} from 'lucide-react';
import type {
  ActivePeerConnection,
  ScheduledClass,
  WorkspaceView,
} from '../types/workspace';
import {
  buildIcsContent,
  formatCountdown,
  getClassTimeState,
  sortClassesByUrgency,
} from '../utils/scheduling';
import { buildInviteLink, computeLatencyLabel } from '../utils/transfer';
import { sanitizePeerId } from '../utils/validation';

interface OverviewViewProps {
  connections: ActivePeerConnection[];
  classes: ScheduledClass[];
  activePeerId: string;
  nowMs: number;
  onNavigate: (view: WorkspaceView) => void;
  onQuickConnect: (peerId: string) => void;
  onStartCall: (peerId: string) => void;
  onOpenChat: (peerId: string) => void;
}

export function OverviewView({
  connections,
  classes,
  activePeerId,
  nowMs,
  onNavigate,
  onQuickConnect,
  onStartCall,
  onOpenChat,
}: OverviewViewProps) {
  const [quickPeerId, setQuickPeerId] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const joinInputRef = useRef<HTMLInputElement | null>(null);

  const activePeers = connections.filter((c) => c.state === 'connected');
  const sortedClasses = sortClassesByUrgency(classes, nowMs);
  const upcomingClasses = sortedClasses.filter((c) => {
    const st = getClassTimeState(c, nowMs).state;
    return st === 'live' || st === 'starting-soon' || st === 'upcoming';
  });

  const nowDate = new Date(nowMs);
  const clockLabel = nowDate.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
  const dateLabel = nowDate.toLocaleDateString([], {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(activePeerId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCopyInviteLink = async () => {
    try {
      const link = buildInviteLink(window.location.origin, window.location.pathname, activePeerId);
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleQuickJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizePeerId(quickPeerId);
    if (cleaned.length < 3) {
      setQuickError('Enter a Peer ID (at least 3 characters).');
      return;
    }
    setQuickError(null);
    onQuickConnect(cleaned);
    onStartCall(cleaned);
    setQuickPeerId('');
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
    <div className="py-2 sm:py-6 space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Zoom-style 2x2 Quick Actions + Quick Join */}
        <section className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-[#DCE4F0] rounded-2xl p-6 shadow-[0_14px_40px_-24px_rgba(15,23,42,0.14)] space-y-6">
            <div className="grid grid-cols-2 gap-5 max-w-xs mx-auto sm:max-w-none">
              <button
                type="button"
                onClick={() => onNavigate('call')}
                className="group flex flex-col items-center gap-2.5 p-3 rounded-xl hover:bg-[#F5F8FD] transition-colors cursor-pointer"
              >
                <span className="w-16 h-16 rounded-2xl bg-[#FF742E] group-hover:bg-[#EA611C] text-white flex items-center justify-center shadow-[0_10px_24px_-8px_rgba(255,116,46,0.6)] transition-transform duration-150 group-hover:-translate-y-0.5">
                  <Video className="w-7 h-7" />
                </span>
                <span className="text-xs font-medium text-[#0F172A]">New Meeting</span>
              </button>

              <button
                type="button"
                onClick={() => joinInputRef.current?.focus()}
                className="group flex flex-col items-center gap-2.5 p-3 rounded-xl hover:bg-[#F5F8FD] transition-colors cursor-pointer"
              >
                <span className="w-16 h-16 rounded-2xl bg-[#0B5CFF] group-hover:bg-[#004AD9] text-white flex items-center justify-center shadow-[0_10px_24px_-8px_rgba(11,92,255,0.5)] transition-transform duration-150 group-hover:-translate-y-0.5">
                  <Plus className="w-7 h-7" />
                </span>
                <span className="text-xs font-medium text-[#0F172A]">Join</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('schedule')}
                className="group flex flex-col items-center gap-2.5 p-3 rounded-xl hover:bg-[#F5F8FD] transition-colors cursor-pointer"
              >
                <span className="w-16 h-16 rounded-2xl bg-[#0B5CFF] group-hover:bg-[#004AD9] text-white flex items-center justify-center shadow-[0_10px_24px_-8px_rgba(11,92,255,0.5)] transition-transform duration-150 group-hover:-translate-y-0.5">
                  <Calendar className="w-7 h-7" />
                </span>
                <span className="text-xs font-medium text-[#0F172A]">Schedule</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('whiteboard')}
                className="group flex flex-col items-center gap-2.5 p-3 rounded-xl hover:bg-[#F5F8FD] transition-colors cursor-pointer"
              >
                <span className="w-16 h-16 rounded-2xl bg-[#0B5CFF] group-hover:bg-[#004AD9] text-white flex items-center justify-center shadow-[0_10px_24px_-8px_rgba(11,92,255,0.5)] transition-transform duration-150 group-hover:-translate-y-0.5">
                  <PenTool className="w-7 h-7" />
                </span>
                <span className="text-xs font-medium text-[#0F172A]">Whiteboards</span>
              </button>
            </div>

            <form onSubmit={handleQuickJoinSubmit} className="pt-4 border-t border-[#EEF1F6] space-y-2">
              <label htmlFor="quick-peer-id" className="block text-xs font-medium text-[#5B6472]">
                Join with 4-Digit Code
              </label>
              <div className="flex gap-2">
                <input
                  ref={joinInputRef}
                  id="quick-peer-id"
                  type="text"
                  inputMode="numeric"
                  value={quickPeerId}
                  onChange={(e) => setQuickPeerId(e.target.value)}
                  placeholder="e.g. 4829"
                  className="flex-1 min-w-0 px-3 py-2 text-sm font-mono tabular-nums bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Join
                </button>
              </div>
              {quickError && <p className="text-xs text-red-600">{quickError}</p>}
            </form>

            <div className="pt-3 border-t border-[#EEF1F6] flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-xs text-[#5B6472]">My Code: </span>
                <span className="font-mono text-xs text-[#131619] tabular-nums truncate">{activePeerId}</span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyId()}
                  aria-label="Copy your 4-digit code"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0B5CFF] hover:text-[#004AD9] cursor-pointer whitespace-nowrap"
                >
                  {copiedId ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId ? 'Copied' : 'Copy Code'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyInviteLink()}
                  aria-label="Copy invite link"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#5B6472] hover:text-[#131619] cursor-pointer whitespace-nowrap"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Link2 className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Copied' : 'Invite Link'}</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Zoom-style Clock + Upcoming Schedule & Online Contacts */}
        <section className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-[#DCE4F0] rounded-2xl overflow-hidden shadow-[0_14px_40px_-24px_rgba(15,23,42,0.14)]">
            <div className="bg-gradient-to-br from-[#EEF4FF] via-[#F7FAFF] to-[#E6EFFC] border-b border-[#DCE4F0] px-6 py-5 flex items-center justify-between gap-4">
              <div>
                <p className="font-display text-4xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
                  {clockLabel}
                </p>
                <p className="text-xs text-[#475569] mt-1">{dateLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('schedule')}
                className="px-3.5 py-1.5 text-xs font-medium text-[#0B5CFF] bg-white border border-[#D7DFEA] hover:bg-[#F6F8FB] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                View Calendar
              </button>
            </div>

            {upcomingClasses.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm text-[#5B6472]">No upcoming meetings or classes today.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('schedule')}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg transition-colors cursor-pointer"
                >
                  Schedule Meeting
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-[#EEF1F6]">
                {upcomingClasses.slice(0, 3).map((cls) => {
                  const startLabel = new Date(cls.startTimeIso).toLocaleTimeString([], {
                    hour: 'numeric',
                    minute: '2-digit',
                  });
                  return (
                    <li
                      key={cls.id}
                      className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#F9FBFD] transition-colors"
                    >
                      <div className="min-w-0 space-y-1">
                        <h2 className="font-display text-sm font-semibold text-[#131619] truncate">
                          {cls.title}
                        </h2>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5B6472]">
                          <span className="font-mono tabular-nums text-[#131619]">{startLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>{cls.subject}</span>
                          <span aria-hidden="true">·</span>
                          <span>{cls.instructor}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[#0B5CFF]">
                            {formatCountdown(cls, nowMs)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDownloadIcs(cls)}
                          aria-label={`Export ${cls.title} to calendar`}
                          className="p-2 text-[#5B6472] hover:text-[#131619] hover:bg-[#F2F4F8] rounded-lg transition-colors cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall(cls.peerRoomId)}
                          className="px-4 py-1.5 text-xs font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Start
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Active Peers Quick Strip */}
          <div className="bg-white border border-[#E4E8F0] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#131619]">
                Online Contacts
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('connections')}
                className="text-xs font-medium text-[#0B5CFF] hover:text-[#004AD9] cursor-pointer"
              >
                Manage ({activePeers.length})
              </button>
            </div>

            {activePeers.length === 0 ? (
              <p className="text-xs text-[#5B6472] py-2">No active peer connections.</p>
            ) : (
              <ul className="divide-y divide-[#EEF1F6]">
                {activePeers.slice(0, 4).map((peer) => (
                  <li key={peer.peerId} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-[#EBF3FF] text-[#0B5CFF] flex items-center justify-center text-xs font-semibold shrink-0">
                        {peer.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#131619] truncate">{peer.name}</p>
                        <p className="text-xs font-mono text-[#5B6472] truncate tabular-nums">
                          {peer.peerId} · {computeLatencyLabel(peer.latencyMs)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenChat(peer.peerId)}
                        aria-label={`Chat with ${peer.name}`}
                        className="p-2 text-[#5B6472] hover:text-[#0B5CFF] hover:bg-[#EBF3FF] rounded-lg transition-colors cursor-pointer"
                      >
                        <MessageSquare className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartCall(peer.peerId)}
                        aria-label={`Video call ${peer.name}`}
                        className="p-2 text-[#5B6472] hover:text-[#0B5CFF] hover:bg-[#EBF3FF] rounded-lg transition-colors cursor-pointer"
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
