import { useState } from 'react';
import {
  Activity,
  CalendarClock,
  Check,
  Copy,
  LayoutDashboard,
  MessageSquare,
  UserCircle,
  Video,
  X,
} from 'lucide-react';
import type { UserProfile, WorkspaceView } from '../types/workspace';

interface SidebarNavProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  profile: UserProfile;
  activePeerId: string;
  activeConnectionsCount: number;
  dueRemindersCount: number;
  inCall: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function SidebarNav({
  activeView,
  onSelectView,
  profile,
  activePeerId,
  activeConnectionsCount,
  dueRemindersCount,
  inCall,
  mobileOpen,
  onCloseMobile,
}: SidebarNavProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(activePeerId || profile.peerId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const navItems: Array<{
    id: WorkspaceView;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number | string;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    {
      id: 'connections',
      label: 'Connections',
      icon: Activity,
      count: activeConnectionsCount > 0 ? activeConnectionsCount : undefined,
    },
    { id: 'chat', label: 'Chat & Files', icon: MessageSquare },
    {
      id: 'schedule',
      label: 'Class Schedule',
      icon: CalendarClock,
      count: dueRemindersCount > 0 ? dueRemindersCount : undefined,
    },
    {
      id: 'call',
      label: 'Video Studio',
      icon: Video,
      count: inCall ? 'Live' : undefined,
    },
    { id: 'profile', label: 'Profile', icon: UserCircle },
  ];

  const statusLabels: Record<UserProfile['status'], string> = {
    available: 'Available',
    'in-class': 'In Class',
    busy: 'Busy',
    away: 'Away',
  };

  const content = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64 shrink-0">
      <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          Quorum
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Workspace navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.count !== undefined && (
                <span
                  className={`text-xs font-mono tabular-nums shrink-0 ${
                    isActive ? 'text-indigo-700 font-semibold' : 'text-slate-500'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-3">
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Your PeerJS ID</span>
            <button
              type="button"
              onClick={() => void handleCopyId()}
              aria-label="Copy your PeerJS ID"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <p className="mt-1 font-mono text-xs text-slate-800 truncate tabular-nums">
            {activePeerId || profile.peerId}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            onSelectView('profile');
            onCloseMobile();
          }}
          className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-slate-100 transition-colors text-left cursor-pointer"
        >
          {profile.photoURL ? (
            <img
              src={profile.photoURL}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-sm font-semibold shrink-0">
              {profile.displayName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900 truncate">{profile.displayName}</p>
            <p className="text-xs text-slate-500 truncate">
              {statusLabels[profile.status]} · {profile.role}
            </p>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex h-screen sticky top-0">{content}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
