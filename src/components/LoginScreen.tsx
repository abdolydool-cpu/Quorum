import { useState } from 'react';
import {
  Calendar,
  Disc,
  FileUp,
  Hand,
  LayoutGrid,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PenTool,
  PhoneOff,
  Users,
  Video,
} from 'lucide-react';
import speakerStudioImg from '../assets/images/meeting_speaker_studio_1797273650335.jpg';
import peerCollabImg from '../assets/images/meeting_peer_collab_1797273651129.jpg';

interface LoginScreenProps {
  isSigningIn: boolean;
  authError: string | null;
  onGoogleSignIn: () => Promise<void>;
  onDismissError: () => void;
}

type ShowcaseTab = 'meetings' | 'whiteboard' | 'schedule';

export function LoginScreen({
  isSigningIn,
  authError,
  onGoogleSignIn,
  onDismissError,
}: LoginScreenProps) {
  const [showcaseTab, setShowcaseTab] = useState<ShowcaseTab>('meetings');
  const [previewMuted, setPreviewMuted] = useState(false);
  const [previewVideoOff, setPreviewVideoOff] = useState(false);
  const [previewShare, setPreviewShare] = useState(false);
  const [previewHand, setPreviewHand] = useState(false);
  const [previewGallery, setPreviewGallery] = useState(false);
  const [speakerImgFailed, setSpeakerImgFailed] = useState(false);
  const [peerImgFailed, setPeerImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-workspace-canvas text-[#0F172A] flex flex-col relative overflow-x-hidden">
      {/* Clean Three-Zone Top Bar */}
      <header className="w-full max-w-6xl mx-auto px-5 sm:px-8 py-5 flex items-center justify-between gap-8">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <span className="w-8 h-8 rounded-xl bg-[#0B5CFF] text-white flex items-center justify-center shadow-[0_6px_16px_-4px_rgba(11,92,255,0.45)] shrink-0">
            <Video className="w-4 h-4" />
          </span>
          <span className="font-display text-base font-semibold tracking-tight text-[#0F172A]">
            Quorum Workspace
          </span>
        </div>

        <nav
          aria-label="Workspace preview sections"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-[#475569]"
        >
          <button
            type="button"
            onClick={() => setShowcaseTab('meetings')}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showcaseTab === 'meetings' ? 'text-[#0B5CFF]' : 'hover:text-[#0F172A]'
            }`}
          >
            Meetings
          </button>
          <button
            type="button"
            onClick={() => setShowcaseTab('whiteboard')}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showcaseTab === 'whiteboard' ? 'text-[#0B5CFF]' : 'hover:text-[#0F172A]'
            }`}
          >
            Whiteboards
          </button>
          <button
            type="button"
            onClick={() => setShowcaseTab('schedule')}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showcaseTab === 'schedule' ? 'text-[#0B5CFF]' : 'hover:text-[#0F172A]'
            }`}
          >
            Schedule
          </button>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            disabled={isSigningIn}
            onClick={() => void onGoogleSignIn()}
            className="px-4 py-2 text-xs font-semibold text-[#0F172A] bg-white border border-[#D8E1EE] hover:border-[#B6C5DC] hover:bg-[#F8FAFC] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {isSigningIn ? 'Signing in...' : 'Sign In'}
          </button>
        </div>
      </header>

      {/* Main Hero Split Stage */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-5 sm:px-8 py-6 lg:py-10 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Column: Focal Typography & Google Auth Card */}
          <section className="lg:col-span-5 space-y-6">
            <div className="space-y-3.5">
              <h1 className="font-display text-[clamp(2rem,3.1vw,2.8rem)] font-bold leading-[1.1] tracking-tight text-[#0F172A] text-balance">
                Meet, share, and collaborate in real time.
              </h1>
              <p className="text-[15px] leading-relaxed text-[#475569] max-w-md">
                Start HD video rooms with 4-digit codes, share your screen, sketch on live whiteboards, and keep classes on schedule.
              </p>
            </div>

            {/* Sign-In Card */}
            <div className="bg-white border border-[#DCE4F0] rounded-2xl p-6 shadow-[0_20px_50px_-24px_rgba(15,23,42,0.16)] space-y-4">
              {authError && (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-3.5 py-2.5 text-xs flex items-start justify-between gap-2"
                >
                  <span className="leading-relaxed">{authError}</span>
                  <button
                    type="button"
                    onClick={onDismissError}
                    className="text-red-700 font-medium hover:underline shrink-0 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => void onGoogleSignIn()}
                className="w-full inline-flex items-center justify-center gap-3 px-5 py-3.5 text-sm font-semibold text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-xl shadow-[0_10px_24px_-8px_rgba(11,92,255,0.55)] transition-all cursor-pointer disabled:opacity-60"
              >
                <span className="w-6 h-6 rounded-full bg-white flex items-center justify-center shrink-0">
                  <svg className="w-3.5 h-3.5" viewBox="0 0 48 48" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                </span>
                <span>{isSigningIn ? 'Signing in...' : 'Continue with Google'}</span>
              </button>

              <p className="text-xs text-[#64748B] text-center">
                Google sign-in required · Set your username &amp; photo on first visit
              </p>
            </div>

            {/* Clean Unboxed Feature Grid */}
            <div className="grid grid-cols-2 gap-x-6 gap-y-3 pt-1">
              <div className="flex items-center gap-2.5 text-xs font-medium text-[#334155]">
                <Video className="w-4 h-4 text-[#0B5CFF] shrink-0" />
                <span>4-Digit Video Rooms</span>
              </div>
              <div className="flex items-center gap-2.5 text-xs font-medium text-[#334155]">
                <MonitorUp className="w-4 h-4 text-[#16A34A] shrink-0" />
                <span>Screen Share &amp; Record</span>
              </div>
              <div className="flex items-center gap-2.5 text-xs font-medium text-[#334155]">
                <PenTool className="w-4 h-4 text-[#FF742E] shrink-0" />
                <span>Live Whiteboards</span>
              </div>
              <div className="flex items-center gap-2.5 text-xs font-medium text-[#334155]">
                <FileUp className="w-4 h-4 text-[#0B5CFF] shrink-0" />
                <span>Chat &amp; File Transfer</span>
              </div>
            </div>
          </section>

          {/* Right Column: Interactive Quorum Workspace Product Showcase */}
          <section className="lg:col-span-7">
            <div className="bg-white border border-[#D8E1EE] rounded-2xl overflow-hidden shadow-[0_26px_64px_-24px_rgba(15,23,42,0.22)]">
              {/* Showcase Window Bar */}
              <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#CBD5E1]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#CBD5E1]" />
                    <span className="w-2.5 h-2.5 rounded-full bg-[#CBD5E1]" />
                  </div>
                  <span className="text-xs font-medium text-[#475569]">
                    Quorum Workspace
                  </span>
                </div>

                {/* Interactive Preview Mode Switcher */}
                <div className="flex items-center gap-1 p-0.5 bg-[#E9EEF6] rounded-lg">
                  {(
                    [
                      { id: 'meetings', label: 'Meetings' },
                      { id: 'whiteboard', label: 'Whiteboard' },
                      { id: 'schedule', label: 'Schedule' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setShowcaseTab(tab.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        showcaseTab === tab.id
                          ? 'bg-white text-[#0F172A] shadow-xs'
                          : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Showcase Frame 1: Zoom-Style Meeting Stage */}
              {showcaseTab === 'meetings' && (
                <div className="bg-[#131619] text-white">
                  <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">Design Studio</span>
                      <span className="text-slate-500">·</span>
                      <span className="font-mono text-slate-300 tabular-nums">Code 4829</span>
                      <span className="text-slate-500">·</span>
                      <span className="font-mono text-slate-400 tabular-nums">14:22</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewGallery((v) => !v)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-200 bg-[#23272E] hover:bg-[#313640] rounded-md cursor-pointer"
                    >
                      <LayoutGrid className="w-3 h-3" />
                      <span>{previewGallery ? 'Speaker' : 'Gallery'}</span>
                    </button>
                  </div>

                  {/* Video Grid / Stage */}
                  <div className="p-3 bg-[#1A1D21]">
                    {previewShare ? (
                      <div className="relative aspect-[16/9] rounded-xl overflow-hidden bg-[#0F1318] border border-[#0B5CFF]/40 p-4 flex flex-col justify-between">
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-1.5 font-medium text-[#8BB4FF]">
                            <MonitorUp className="w-3.5 h-3.5" />
                            <span>You are sharing screen</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setPreviewShare(false)}
                            className="px-2 py-0.5 text-[11px] font-medium text-white bg-[#E02828] hover:bg-[#C81E1E] rounded cursor-pointer"
                          >
                            Stop Share
                          </button>
                        </div>
                        <div className="my-auto mx-auto w-full max-w-sm rounded-lg bg-[#1A1F27] border border-white/10 p-3 space-y-2">
                          <div className="h-2.5 w-28 rounded bg-[#0B5CFF]/60" />
                          <div className="grid grid-cols-3 gap-2">
                            <div className="h-12 rounded bg-white/5 border border-white/10" />
                            <div className="h-12 rounded bg-white/5 border border-white/10" />
                            <div className="h-12 rounded bg-white/5 border border-white/10" />
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">1080p · 60fps · WebRTC</div>
                      </div>
                    ) : previewGallery ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="relative aspect-video rounded-xl overflow-hidden bg-[#23272E] border border-white/10">
                          {!speakerImgFailed ? (
                            <img
                              src={speakerStudioImg}
                              alt="Presenter in sunlit architectural office"
                              decoding="async"
                              onError={() => setSpeakerImgFailed(true)}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-sm font-semibold text-slate-300">
                              EC
                            </div>
                          )}
                          <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 to-transparent flex items-end justify-between px-3 pb-2">
                            <span className="text-xs font-medium text-white">Elena Chen</span>
                            <Mic className="w-3.5 h-3.5 text-emerald-400" />
                          </div>
                        </div>
                        <div className="relative aspect-video rounded-xl overflow-hidden bg-[#23272E] border border-white/10">
                          {previewVideoOff || peerImgFailed ? (
                            <div className="w-full h-full flex items-center justify-center text-sm font-semibold text-slate-300">
                              You
                            </div>
                          ) : (
                            <img
                              src={peerCollabImg}
                              alt="Team member collaborating from modern workspace"
                              decoding="async"
                              onError={() => setPeerImgFailed(true)}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          )}
                          <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 to-transparent flex items-end justify-between px-3 pb-2">
                            <span className="text-xs font-medium text-white">You</span>
                            {previewHand && (
                              <span className="px-1.5 py-0.5 bg-amber-500 text-black text-[11px] font-medium rounded">
                                Hand Raised
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="relative aspect-[16/9] rounded-xl overflow-hidden bg-[#23272E] border border-white/10">
                        {!speakerImgFailed ? (
                          <img
                            src={speakerStudioImg}
                            alt="Active speaker in Quorum Workspace video call"
                            decoding="async"
                            onError={() => setSpeakerImgFailed(true)}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#1E293B] to-[#0F172A] text-xl font-semibold text-slate-200">
                            Elena Chen
                          </div>
                        )}
                        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 via-black/35 to-transparent flex items-end justify-between px-3.5 pb-3">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-medium text-white">Elena Chen</span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-300">Host</span>
                          </div>
                        </div>

                        {previewHand && (
                          <div className="absolute top-3 left-3 px-2.5 py-1 bg-amber-500 text-black text-xs font-medium rounded-md inline-flex items-center gap-1">
                            <Hand className="w-3.5 h-3.5" />
                            <span>Hand Raised</span>
                          </div>
                        )}

                        {/* Self-View PiP */}
                        <div className="absolute bottom-3 right-3 w-28 sm:w-36 aspect-video rounded-lg overflow-hidden border border-white/25 bg-[#131619] shadow-lg">
                          {previewVideoOff || peerImgFailed ? (
                            <div className="w-full h-full flex items-center justify-center text-xs text-slate-300">
                              Camera Off
                            </div>
                          ) : (
                            <img
                              src={peerCollabImg}
                              alt="Local camera self-view preview"
                              decoding="async"
                              onError={() => setPeerImgFailed(true)}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          )}
                          <span className="absolute bottom-1 left-1.5 px-1.5 py-0.5 text-[10px] font-medium bg-black/70 text-white rounded">
                            {previewMuted ? 'Muted' : 'You'}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Interactive Bottom Meeting Bar (single clean row) */}
                  <div className="px-3 py-2.5 bg-[#131619] border-t border-white/10 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 min-w-0 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setPreviewMuted((m) => !m)}
                        className={`inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          previewMuted
                            ? 'bg-red-600/25 text-red-300'
                            : 'bg-[#23272E] hover:bg-[#2F343D] text-slate-100'
                        }`}
                      >
                        {previewMuted ? (
                          <MicOff className="w-3.5 h-3.5" />
                        ) : (
                          <Mic className="w-3.5 h-3.5" />
                        )}
                        <span>{previewMuted ? 'Unmute' : 'Mute'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPreviewVideoOff((v) => !v)}
                        className={`inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          previewVideoOff
                            ? 'bg-red-600/25 text-red-300'
                            : 'bg-[#23272E] hover:bg-[#2F343D] text-slate-100'
                        }`}
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{previewVideoOff ? 'Start Video' : 'Video'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPreviewShare((s) => !s)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          previewShare
                            ? 'bg-[#0B5CFF] text-white'
                            : 'bg-[#16A34A] hover:bg-[#15803D] text-white'
                        }`}
                      >
                        <MonitorUp className="w-3.5 h-3.5" />
                        <span>{previewShare ? 'Stop Share' : 'Share Screen'}</span>
                      </button>

                      <span className="hidden sm:inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-lg bg-[#23272E] text-slate-200 whitespace-nowrap shrink-0">
                        <Users className="w-3.5 h-3.5" />
                        <span>2</span>
                      </span>

                      <span className="hidden md:inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-lg bg-[#23272E] text-slate-200 whitespace-nowrap shrink-0">
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Chat</span>
                      </span>

                      <button
                        type="button"
                        onClick={() => setPreviewHand((h) => !h)}
                        className={`inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          previewHand
                            ? 'bg-amber-500 text-black'
                            : 'bg-[#23272E] hover:bg-[#2F343D] text-slate-200'
                        }`}
                      >
                        <Hand className="w-3.5 h-3.5" />
                        <span className="hidden xl:inline">Hand</span>
                      </button>

                      <span className="hidden xl:inline-flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded-lg bg-[#23272E] text-slate-200 whitespace-nowrap shrink-0">
                        <Disc className="w-3.5 h-3.5 text-red-400" />
                        <span>Rec</span>
                      </span>
                    </div>

                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-[#E02828] text-white rounded-lg whitespace-nowrap shrink-0">
                      <PhoneOff className="w-3 h-3" />
                      <span>Leave</span>
                    </span>
                  </div>
                </div>
              )}

              {/* Showcase Frame 2: Live Collaborative Whiteboard */}
              {showcaseTab === 'whiteboard' && (
                <div className="bg-white">
                  <div className="px-4 py-2.5 border-b border-[#E2E8F0] flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#0F172A]">Architecture Sprint Board</span>
                    <span className="font-mono text-[#64748B] tabular-nums">Syncing Peer 4829</span>
                  </div>
                  <div className="p-5 bg-dot-grid min-h-[340px] flex items-center justify-center relative">
                    <svg
                      viewBox="0 0 560 260"
                      className="w-full h-auto max-w-[520px]"
                      aria-label="Collaborative whiteboard vector diagram preview"
                    >
                      <rect
                        x="24"
                        y="38"
                        width="148"
                        height="74"
                        rx="12"
                        fill="#FFFFFF"
                        stroke="#0B5CFF"
                        strokeWidth="2.5"
                      />
                      <text
                        x="98"
                        y="72"
                        textAnchor="middle"
                        fontSize="13"
                        fontWeight="600"
                        fill="#0F172A"
                      >
                        4-Digit Room
                      </text>
                      <text
                        x="98"
                        y="92"
                        textAnchor="middle"
                        fontSize="11"
                        fill="#64748B"
                      >
                        Code: 4829
                      </text>

                      <path
                        d="M 176 75 C 225 75, 225 140, 275 140"
                        fill="none"
                        stroke="#0F172A"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />

                      <rect
                        x="280"
                        y="102"
                        width="160"
                        height="76"
                        rx="12"
                        fill="#FFF7ED"
                        stroke="#FF742E"
                        strokeWidth="2.5"
                      />
                      <text
                        x="360"
                        y="136"
                        textAnchor="middle"
                        fontSize="13"
                        fontWeight="600"
                        fill="#0F172A"
                      >
                        Screen Share + Audio
                      </text>
                      <text
                        x="360"
                        y="156"
                        textAnchor="middle"
                        fontSize="11"
                        fill="#9A3412"
                      >
                        Peer-to-peer WebRTC
                      </text>

                      <path
                        d="M 120 190 Q 210 235 320 205 T 490 198"
                        fill="none"
                        stroke="#16A34A"
                        strokeWidth="3"
                        strokeLinecap="round"
                      />
                      <text x="120" y="176" fontSize="12" fontWeight="600" fill="#15803D">
                        Live vector stroke sync
                      </text>
                    </svg>
                  </div>
                </div>
              )}

              {/* Showcase Frame 3: Class Schedule & Reminders */}
              {showcaseTab === 'schedule' && (
                <div className="bg-white">
                  <div className="px-4 py-4 bg-gradient-to-br from-[#EEF4FF] via-[#F7FAFF] to-[#E7EFFC] border-b border-[#E2E8F0] flex items-center justify-between">
                    <div>
                      <p className="font-display text-2xl font-semibold text-[#0F172A] tabular-nums">
                        10:30 AM
                      </p>
                      <p className="text-xs text-[#64748B]">Monday, Dec 14</p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B5CFF] bg-white border border-[#D8E1EE] rounded-lg">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Reminders Active</span>
                    </span>
                  </div>

                  <div className="divide-y divide-[#EEF2F7] min-h-[268px]">
                    {[
                      {
                        title: 'Distributed Systems Seminar',
                        meta: '10:45 AM · CS 402 · Room 4829',
                        countdown: 'In 15m',
                      },
                      {
                        title: 'Product Design Critique',
                        meta: '1:00 PM · DES 301 · Room 7104',
                        countdown: 'In 2h 30m',
                      },
                      {
                        title: 'Peer Code Review & Lab',
                        meta: '3:30 PM · CS 210 · Room 3391',
                        countdown: 'In 5h',
                      },
                    ].map((row) => (
                      <div
                        key={row.title}
                        className="px-5 py-4 flex items-center justify-between gap-4"
                      >
                        <div className="min-w-0 space-y-1">
                          <p className="text-sm font-semibold text-[#0F172A] truncate">
                            {row.title}
                          </p>
                          <p className="text-xs font-mono text-[#64748B] tabular-nums truncate">
                            {row.meta} · <span className="text-[#0B5CFF]">{row.countdown}</span>
                          </p>
                        </div>
                        <span className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#0B5CFF] rounded-lg shrink-0">
                          Start
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
