import {
  Calendar,
  Home,
  Menu,
  MessageSquare,
  PenTool,
  Users,
  Video,
  X,
} from 'lucide-react';
import type { UserProfile, WorkspaceView } from '../types/workspace';

interface TopNavProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  profile: UserProfile;
  activeConnectionsCount: number;
  dueRemindersCount: number;
  inCall: boolean;
  mobileOpen: boolean;
  onOpenMobile: () => void;
  onCloseMobile: () => void;
}

export function TopNav({
  activeView,
  onSelectView,
  profile,
  activeConnectionsCount,
  dueRemindersCount,
  inCall,
  mobileOpen,
  onOpenMobile,
  onCloseMobile,
}: TopNavProps) {
  const navItems: Array<{
    id: WorkspaceView;
    label: string;
    icon: typeof Home;
    count?: number | string;
  }> = [
    { id: 'overview', label: 'Home', icon: Home },
    {
      id: 'call',
      label: 'Meetings',
      icon: Video,
      count: inCall ? 'Live' : undefined,
    },
    { id: 'chat', label: 'Team Chat', icon: MessageSquare },
    {
      id: 'schedule',
      label: 'Calendar',
      icon: Calendar,
      count: dueRemindersCount > 0 ? dueRemindersCount : undefined,
    },
    { id: 'whiteboard', label: 'Whiteboards', icon: PenTool },
    {
      id: 'connections',
      label: 'Contacts',
      icon: Users,
      count: activeConnectionsCount > 0 ? activeConnectionsCount : undefined,
    },
  ];

  return (
    <>
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-[#DCE4F0] px-4 sm:px-6 flex items-center justify-between gap-4">
        {/* Zone 1: Minimal Workspace Trigger */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenMobile}
            aria-label="Open navigation menu"
            className="md:hidden p-1.5 text-[#5B6472] hover:text-[#131619] hover:bg-[#F2F4F8] rounded-lg cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => onSelectView('overview')}
            className="flex items-center gap-2.5 text-left cursor-pointer whitespace-nowrap shrink-0"
          >
            <span className="w-7 h-7 rounded-lg bg-[#0B5CFF] text-white flex items-center justify-center shadow-[0_4px_12px_-3px_rgba(11,92,255,0.45)] shrink-0">
              <Video className="w-4 h-4" />
            </span>
            <span className="font-display text-sm font-semibold tracking-tight text-[#0F172A]">
              Quorum Workspace
            </span>
          </button>
        </div>

        {/* Zone 2: Center Zoom-style Navigation Tabs */}
        <nav aria-label="Workspace navigation" className="hidden md:flex items-center gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#EBF3FF] text-[#0B5CFF]'
                    : 'text-[#5B6472] hover:text-[#131619] hover:bg-[#F3F5F8]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      isActive ? 'text-[#0B5CFF]' : 'text-[#7A8494]'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: User Profile */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSelectView('profile')}
            aria-label="Open profile and settings"
            className={`flex items-center gap-2 p-1 pr-2 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeView === 'profile' ? 'bg-[#EBF3FF]' : 'hover:bg-[#F3F5F8]'
            }`}
          >
            {profile.photoURL ? (
              <img
                src={profile.photoURL}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-lg object-cover border border-[#E4E8F0] shrink-0"
              />
            ) : (
              <span className="w-7 h-7 rounded-lg bg-[#0B5CFF] text-white flex items-center justify-center text-xs font-semibold shrink-0">
                {profile.displayName.slice(0, 2).toUpperCase()}
              </span>
            )}
            <span className="hidden sm:inline text-xs font-medium text-[#0F172A] max-w-[120px] truncate">
              {profile.displayName}
            </span>
            <span className="hidden lg:inline text-xs font-mono text-[#64748B] tabular-nums">
              {profile.peerId}
            </span>
          </button>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-[#131619]/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64 bg-white h-full border-r border-[#E4E8F0] flex flex-col">
            <div className="h-14 px-4 border-b border-[#E4E8F0] flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-[#131619]">Menu</span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="p-1.5 text-[#5B6472] hover:text-[#131619] rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Mobile workspace navigation" className="p-3 space-y-1 flex-1">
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
                    className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#EBF3FF] text-[#0B5CFF]'
                        : 'text-[#5B6472] hover:bg-[#F3F5F8] hover:text-[#131619]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.count !== undefined && (
                      <span className="text-xs font-mono tabular-nums">{item.count}</span>
                    )}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  onSelectView('profile');
                  onCloseMobile();
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  activeView === 'profile'
                    ? 'bg-[#EBF3FF] text-[#0B5CFF]'
                    : 'text-[#5B6472] hover:bg-[#F3F5F8] hover:text-[#131619]'
                }`}
              >
                <span>Profile &amp; Settings</span>
              </button>
            </nav>
          </div>
        </div>
      )}
    </>
  );
}
