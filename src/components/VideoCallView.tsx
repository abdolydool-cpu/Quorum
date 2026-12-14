import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronUp,
  Copy,
  Disc,
  Download,
  Hand,
  LayoutGrid,
  Link2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  MoreHorizontal,
  Paperclip,
  PenTool,
  PhoneCall,
  Send,
  SmilePlus,
  UserPlus,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type { ActivePeerConnection, ChatMessage, PeerContact } from '../types/workspace';
import type { MeetingReaction } from '../hooks/usePeerEngine';
import { buildInviteLink, formatBytes } from '../utils/transfer';
import { sanitizePeerId } from '../utils/validation';

const REACTION_EMOJIS = ['👍', '👏', '❤️', '😂', '🎉'] as const;

interface VideoCallViewProps {
  selfPeerId: string;
  selfName: string;
  activeCallPeerId: string | null;
  contacts: PeerContact[];
  connections: ActivePeerConnection[];
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  screenStream: MediaStream | null;
  audioMuted: boolean;
  videoMuted: boolean;
  screenSharing: boolean;
  remoteScreenSharing: boolean;
  handRaised: boolean;
  remoteHandRaised: boolean;
  reactions: MeetingReaction[];
  audioDevices: MediaDeviceInfo[];
  videoDevices: MediaDeviceInfo[];
  selectedAudioDeviceId: string;
  selectedVideoDeviceId: string;
  isRecording: boolean;
  mediaNotice: string | null;
  messagesByPeer: Record<string, ChatMessage[]>;
  onStartInstantMeeting: (options?: {
    video?: boolean;
    audio?: boolean;
    shareScreen?: boolean;
  }) => Promise<void>;
  onStartCall: (peerId: string, options?: { video?: boolean; audio?: boolean }) => Promise<void>;
  onEndCall: () => void;
  onToggleAudio: () => void;
  onToggleVideo: () => void;
  onToggleScreenShare: () => Promise<void>;
  onSwitchAudioDevice: (deviceId: string) => Promise<void>;
  onSwitchVideoDevice: (deviceId: string) => Promise<void>;
  onToggleHandRaise: () => void;
  onSendReaction: (emoji: string) => void;
  onToggleRecording: () => void;
  onSendText: (peerId: string, text: string) => void;
  onSendFile: (peerId: string, file: File) => Promise<void>;
  onOpenWhiteboard?: () => void;
}

export function VideoCallView({
  selfPeerId,
  selfName,
  activeCallPeerId,
  contacts,
  connections,
  localStream,
  remoteStream,
  screenStream,
  audioMuted,
  videoMuted,
  screenSharing,
  remoteScreenSharing,
  handRaised,
  remoteHandRaised,
  reactions,
  audioDevices,
  videoDevices,
  selectedAudioDeviceId,
  selectedVideoDeviceId,
  isRecording,
  mediaNotice,
  messagesByPeer,
  onStartInstantMeeting,
  onStartCall,
  onEndCall,
  onToggleAudio,
  onToggleVideo,
  onToggleScreenShare,
  onSwitchAudioDevice,
  onSwitchVideoDevice,
  onToggleHandRaise,
  onSendReaction,
  onToggleRecording,
  onSendText,
  onSendFile,
  onOpenWhiteboard,
}: VideoCallViewProps) {
  const [targetPeerInput, setTargetPeerInput] = useState(contacts[0]?.peerId || '');
  const [invitePeerInput, setInvitePeerInput] = useState('');
  const [sideTab, setSideTab] = useState<'chat' | 'participants' | null>('chat');
  const [layoutMode, setLayoutMode] = useState<'speaker' | 'gallery'>('speaker');
  const [mirrorSelfView, setMirrorSelfView] = useState(true);
  const [hideSelfView, setHideSelfView] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [openMenu, setOpenMenu] = useState<'audio' | 'video' | 'reactions' | 'more' | null>(null);
  const [chatDraft, setChatDraft] = useState('');
  const [callSeconds, setCallSeconds] = useState(0);
  const [callError, setCallError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const sideFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, layoutMode, hideSelfView, activeCallPeerId]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream, layoutMode, activeCallPeerId]);

  useEffect(() => {
    if (screenVideoRef.current) {
      screenVideoRef.current.srcObject = screenStream;
    }
  }, [screenStream, screenSharing, activeCallPeerId]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  useEffect(() => {
    if (!activeCallPeerId) {
      setCallSeconds(0);
      setOpenMenu(null);
      return;
    }
    const timer = window.setInterval(() => {
      setCallSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeCallPeerId]);

  const formatDuration = (total: number) => {
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(selfPeerId);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCopyInvite = async () => {
    try {
      const link = buildInviteLink(window.location.origin, window.location.pathname, selfPeerId);
      await navigator.clipboard.writeText(link);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (stageContainerRef.current?.requestFullscreen) {
        await stageContainerRef.current.requestFullscreen();
      }
    } catch {
      // Fullscreen unavailable
    }
    setOpenMenu(null);
  };

  const isSoloRoom = activeCallPeerId === selfPeerId;
  const activeContact = contacts.find((c) => c.peerId === activeCallPeerId);
  const activeConn = connections.find((c) => c.peerId === activeCallPeerId);
  const callPeerName = isSoloRoom
    ? `${selfName}'s Meeting`
    : activeContact?.name || activeConn?.name || activeCallPeerId || 'Meeting Peer';
  const sideMessages = activeCallPeerId ? messagesByPeer[activeCallPeerId] || [] : [];

  const handleLaunchCall = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizePeerId(targetPeerInput);
    if (cleaned.length < 3) {
      setCallError('Enter a valid 4-digit meeting code (or room ID of 3+ chars).');
      return;
    }
    setCallError(null);
    void onStartCall(cleaned, { video: true, audio: true });
  };

  const handleInvitePeerInCall = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizePeerId(invitePeerInput);
    if (cleaned.length < 3) return;
    setInvitePeerInput('');
    void onStartCall(cleaned, { video: !videoMuted, audio: !audioMuted });
  };

  if (!activeCallPeerId) {
    return (
      <div className="bg-white border border-[#E4E8F0] rounded-2xl p-6 sm:p-8 max-w-3xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg font-semibold text-[#131619]">Meetings</h1>
            <p className="text-xs text-[#5B6472] mt-0.5">
              Personal Code: <span className="font-mono text-[#131619] tabular-nums">{selfPeerId}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#131619] bg-[#F3F5F8] hover:bg-[#E7EBF2] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyInvite()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B5CFF] bg-[#EBF3FF] hover:bg-[#DCEAFE] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Link2 className="w-3.5 h-3.5" />}
              <span>{copiedInvite ? 'Link Copied' : 'Invite Link'}</span>
            </button>
          </div>
        </div>

        {/* Quick Meeting Launchers */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => void onStartInstantMeeting({ video: true, audio: true })}
            className="flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-white bg-[#FF742E] hover:bg-[#EA611C] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <Video className="w-4 h-4" />
            <span>New Meeting</span>
          </button>

          <button
            type="button"
            onClick={() => void onStartInstantMeeting({ video: true, audio: true, shareScreen: true })}
            className="flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <MonitorUp className="w-4 h-4" />
            <span>Share Screen</span>
          </button>

          <button
            type="button"
            onClick={() => void onStartInstantMeeting({ video: false, audio: true })}
            className="flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-[#131619] bg-[#F3F5F8] hover:bg-[#E7EBF2] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <Mic className="w-4 h-4" />
            <span>Audio Only</span>
          </button>
        </div>

        {/* Join via 4-Digit Code */}
        <form onSubmit={handleLaunchCall} className="pt-4 border-t border-[#EEF1F6] space-y-2">
          <label htmlFor="call-peer-id" className="block text-xs font-medium text-[#5B6472]">
            Join with 4-Digit Code
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              id="call-peer-id"
              type="text"
              inputMode="numeric"
              value={targetPeerInput}
              onChange={(e) => setTargetPeerInput(e.target.value)}
              placeholder="e.g. 4829"
              className="flex-1 px-3.5 py-2.5 text-sm font-mono tabular-nums bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <PhoneCall className="w-4 h-4" />
              <span>Join Meeting</span>
            </button>
          </div>
        </form>

        {callError && <p className="text-xs text-red-600">{callError}</p>}

        {contacts.length > 0 && (
          <div className="pt-4 border-t border-[#EEF1F6] space-y-3">
            <h2 className="text-xs font-medium text-[#5B6472]">Contacts</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {contacts.map((contact) => (
                <div
                  key={contact.id}
                  className="p-3.5 border border-[#E4E8F0] rounded-xl flex items-center justify-between gap-3 hover:bg-[#F9FBFD] transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#131619] truncate">{contact.name}</p>
                    <p className="text-xs font-mono text-[#5B6472] truncate tabular-nums">
                      {contact.peerId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onStartCall(contact.peerId, { video: true, audio: true })}
                    aria-label={`Call ${contact.name}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg transition-colors shrink-0 cursor-pointer"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>Meet</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={stageContainerRef} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Main Dark Zoom Stage */}
      <section
        className={`${
          sideTab ? 'lg:col-span-8' : 'lg:col-span-12'
        } bg-[#131619] text-slate-100 rounded-2xl overflow-hidden border border-[#262A30] flex flex-col min-h-[590px] relative`}
      >
        {/* Stage Header Bar */}
        <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex flex-wrap items-center gap-2.5">
            <span className="font-display text-sm font-semibold text-white truncate">
              {callPeerName}
            </span>
            <span className="text-xs text-slate-500">·</span>
            <span className="text-xs font-mono text-slate-300 tabular-nums">
              {formatDuration(callSeconds)}
            </span>
            <span className="text-xs text-slate-500">·</span>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="inline-flex items-center gap-1 text-xs font-mono text-slate-300 hover:text-white tabular-nums cursor-pointer"
              aria-label="Copy meeting code"
            >
              <span>Code {selfPeerId}</span>
              {copiedCode ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            </button>
            {isRecording && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-red-400">
                <Disc className="w-3.5 h-3.5 animate-pulse" />
                <span>REC</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-0.5 p-0.5 bg-[#23272E] rounded-lg">
              <button
                type="button"
                onClick={() => setLayoutMode('speaker')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  layoutMode === 'speaker'
                    ? 'bg-[#343A44] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Speaker
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('gallery')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  layoutMode === 'gallery'
                    ? 'bg-[#343A44] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3 h-3" />
                <span>Gallery</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="p-1.5 text-slate-300 hover:text-white hover:bg-[#23272E] rounded-lg transition-colors cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mediaNotice && (
          <div className="px-4 py-2 bg-amber-950/60 border-b border-amber-800/50 text-xs text-amber-200">
            {mediaNotice}
          </div>
        )}

        {/* Active Video Stage */}
        <div className="relative flex-1 bg-[#1A1D21] flex items-center justify-center p-4 min-h-[420px]">
          {screenSharing && screenStream ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 relative">
              <div className="w-full flex items-center justify-between px-3 py-2 bg-[#0B5CFF]/15 border border-[#0B5CFF]/40 rounded-lg text-xs">
                <span className="font-medium text-[#8BB4FF] inline-flex items-center gap-1.5">
                  <MonitorUp className="w-3.5 h-3.5" />
                  <span>You are sharing your screen</span>
                </span>
                <button
                  type="button"
                  onClick={() => void onToggleScreenShare()}
                  className="px-2.5 py-1 text-xs font-medium text-white bg-[#E02828] hover:bg-[#C81E1E] rounded-md cursor-pointer"
                >
                  Stop Share
                </button>
              </div>
              <video
                ref={screenVideoRef}
                autoPlay
                muted
                playsInline
                className="w-full flex-1 max-h-[390px] object-contain rounded-xl bg-black border border-white/10"
              />
            </div>
          ) : layoutMode === 'gallery' ? (
            <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 h-full">
              {/* Local Tile */}
              <div className="relative bg-[#23272E] border border-white/10 rounded-xl overflow-hidden min-h-[220px] flex items-center justify-center">
                {localStream && !videoMuted ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className={`w-full h-full max-h-[380px] object-cover ${
                      mirrorSelfView ? 'scale-x-[-1]' : ''
                    }`}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center gap-2">
                    <div className="w-16 h-16 rounded-2xl bg-[#0B5CFF] text-white flex items-center justify-center text-lg font-semibold">
                      {selfName.slice(0, 2).toUpperCase()}
                    </div>
                    <span className="text-xs text-slate-300">Camera Off</span>
                  </div>
                )}
                <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between">
                  <span className="px-2 py-1 text-xs font-medium bg-black/65 text-white rounded-md inline-flex items-center gap-1.5">
                    {audioMuted && <MicOff className="w-3 h-3 text-red-400" />}
                    <span>{selfName} (You)</span>
                  </span>
                  {handRaised && (
                    <span className="px-2 py-1 text-xs font-medium bg-amber-500 text-black rounded-md inline-flex items-center gap-1">
                      <Hand className="w-3 h-3" />
                      <span>Raised</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Remote / Room Tile */}
              <div className="relative bg-[#23272E] border border-white/10 rounded-xl overflow-hidden min-h-[220px] flex items-center justify-center">
                {remoteStream ? (
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    className="w-full h-full max-h-[380px] object-cover bg-black"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-center p-6 space-y-2.5">
                    <div className="w-16 h-16 rounded-2xl bg-[#313640] text-slate-200 flex items-center justify-center text-lg font-semibold">
                      {(isSoloRoom ? selfPeerId : callPeerName).slice(0, 2).toUpperCase()}
                    </div>
                    <p className="text-xs text-slate-300">
                      {isSoloRoom ? 'Invite a peer with your 4-digit code' : 'Waiting for video'}
                    </p>
                  </div>
                )}
                <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between">
                  <span className="px-2 py-1 text-xs font-medium bg-black/65 text-white rounded-md">
                    {isSoloRoom ? `Room ${selfPeerId}` : callPeerName}
                  </span>
                  {remoteHandRaised && (
                    <span className="px-2 py-1 text-xs font-medium bg-amber-500 text-black rounded-md inline-flex items-center gap-1">
                      <Hand className="w-3 h-3" />
                      <span>Raised</span>
                    </span>
                  )}
                </div>
              </div>
            </div>
          ) : remoteStream ? (
            <div className="relative w-full h-full flex items-center justify-center">
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="w-full h-full max-h-[430px] object-contain rounded-xl bg-black"
              />
              {(remoteHandRaised || remoteScreenSharing) && (
                <div className="absolute top-3 left-3 flex items-center gap-2">
                  {remoteScreenSharing && (
                    <span className="px-2.5 py-1 text-xs font-medium bg-[#0B5CFF] text-white rounded-md inline-flex items-center gap-1">
                      <MonitorUp className="w-3.5 h-3.5" />
                      <span>Sharing Screen</span>
                    </span>
                  )}
                  {remoteHandRaised && (
                    <span className="px-2.5 py-1 text-xs font-medium bg-amber-500 text-black rounded-md inline-flex items-center gap-1">
                      <Hand className="w-3.5 h-3.5" />
                      <span>Hand Raised</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center text-center p-8 space-y-3">
              {activeContact?.avatarUrl ? (
                <img
                  src={activeContact.avatarUrl}
                  alt={callPeerName}
                  referrerPolicy="no-referrer"
                  className="w-24 h-24 rounded-2xl object-cover border border-white/15"
                />
              ) : (
                <div className="w-24 h-24 rounded-2xl bg-[#262A30] text-slate-200 flex items-center justify-center text-2xl font-semibold border border-white/10">
                  {callPeerName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div>
                <p className="text-base font-semibold text-white">{callPeerName}</p>
                <p className="text-xs text-slate-400 mt-1">
                  {isSoloRoom
                    ? `Share code ${selfPeerId} or invite a peer to join`
                    : 'Waiting for peer video'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleCopyInvite()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#2A2F38] hover:bg-[#353C47] rounded-lg cursor-pointer"
                >
                  {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Link2 className="w-3.5 h-3.5" />}
                  <span>{copiedInvite ? 'Invite Copied' : 'Copy Invite Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSideTab('participants')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Invite Peer</span>
                </button>
              </div>
            </div>
          )}

          {/* Local Self-View PiP (Speaker / Screen Share mode) */}
          {(layoutMode === 'speaker' || screenSharing) && !hideSelfView && (
            <div className="absolute bottom-4 right-4 w-40 sm:w-44 aspect-video bg-[#23272E] border border-white/15 rounded-xl overflow-hidden shadow-lg">
              {localStream && !videoMuted ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className={`w-full h-full object-cover ${mirrorSelfView ? 'scale-x-[-1]' : ''}`}
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-xs text-slate-400 px-2 text-center">
                  <VideoOff className="w-4 h-4 text-slate-500" />
                  <span>Camera Off</span>
                </div>
              )}
              <div className="absolute bottom-1 left-1.5 right-1.5 flex items-center justify-between text-[11px] text-white">
                <span className="px-1.5 py-0.5 bg-black/60 rounded truncate">
                  {audioMuted ? 'Muted' : 'You'}
                </span>
                {handRaised && (
                  <span className="px-1.5 py-0.5 bg-amber-500 text-black rounded font-medium">
                    ✋
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Live Reactions Overlay */}
          {reactions.length > 0 && (
            <div className="absolute bottom-4 left-4 flex flex-col gap-1.5 pointer-events-none">
              {reactions.map((r) => (
                <div
                  key={r.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-black/70 text-white text-xs rounded-lg border border-white/10"
                >
                  <span className="text-base leading-none">{r.emoji}</span>
                  <span className="font-medium">{r.senderName}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Zoom-Style Bottom Control Bar */}
        <div className="px-3 sm:px-4 py-3 border-t border-white/10 bg-[#131619] flex flex-wrap items-center justify-between gap-2 relative">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Audio Mute + Mic Picker */}
            <div className="relative inline-flex items-center">
              <button
                type="button"
                onClick={onToggleAudio}
                aria-label={audioMuted ? 'Unmute microphone' : 'Mute microphone'}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-l-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  audioMuted
                    ? 'bg-red-600/20 text-red-300 border border-red-700/60'
                    : 'bg-[#23272E] hover:bg-[#2F343D] text-slate-100'
                }`}
              >
                {audioMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                <span>{audioMuted ? 'Unmute' : 'Mute'}</span>
              </button>
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'audio' ? null : 'audio'))}
                aria-label="Audio device settings"
                className="px-1.5 py-2 text-xs bg-[#1E2228] hover:bg-[#2F343D] text-slate-300 rounded-r-lg border-l border-white/10 cursor-pointer"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>

              {openMenu === 'audio' && (
                <div className="absolute bottom-full left-0 mb-2 w-64 bg-[#1C2026] border border-[#2F343D] rounded-xl p-2 shadow-xl z-30 space-y-1">
                  <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                    Select Microphone
                  </p>
                  {audioDevices.length === 0 ? (
                    <p className="px-2 py-1.5 text-xs text-slate-400">Default microphone active</p>
                  ) : (
                    audioDevices.map((dev, idx) => (
                      <button
                        key={dev.deviceId || idx}
                        type="button"
                        onClick={() => {
                          void onSwitchAudioDevice(dev.deviceId);
                          setOpenMenu(null);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 text-xs rounded-lg truncate cursor-pointer ${
                          selectedAudioDeviceId === dev.deviceId
                            ? 'bg-[#0B5CFF] text-white'
                            : 'text-slate-200 hover:bg-[#2A2F38]'
                        }`}
                      >
                        {dev.label || `Microphone ${idx + 1}`}
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Video Toggle + Camera Picker */}
            <div className="relative inline-flex items-center">
              <button
                type="button"
                onClick={onToggleVideo}
                aria-label={videoMuted ? 'Turn camera on' : 'Turn camera off'}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-l-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  videoMuted
                    ? 'bg-red-600/20 text-red-300 border border-red-700/60'
                    : 'bg-[#23272E] hover:bg-[#2F343D] text-slate-100'
                }`}
              >
                {videoMuted ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                <span>{videoMuted ? 'Start Video' : 'Stop Video'}</span>
              </button>
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'video' ? null : 'video'))}
                aria-label="Camera settings"
                className="px-1.5 py-2 text-xs bg-[#1E2228] hover:bg-[#2F343D] text-slate-300 rounded-r-lg border-l border-white/10 cursor-pointer"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>

              {openMenu === 'video' && (
                <div className="absolute bottom-full left-0 mb-2 w-64 bg-[#1C2026] border border-[#2F343D] rounded-xl p-2 shadow-xl z-30 space-y-1">
                  <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                    Select Camera
                  </p>
                  {videoDevices.length === 0 ? (
                    <p className="px-2 py-1.5 text-xs text-slate-400">Default camera active</p>
                  ) : (
                    videoDevices.map((dev, idx) => (
                      <button
                        key={dev.deviceId || idx}
                        type="button"
                        onClick={() => {
                          void onSwitchVideoDevice(dev.deviceId);
                          setOpenMenu(null);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 text-xs rounded-lg truncate cursor-pointer ${
                          selectedVideoDeviceId === dev.deviceId
                            ? 'bg-[#0B5CFF] text-white'
                            : 'text-slate-200 hover:bg-[#2A2F38]'
                        }`}
                      >
                        {dev.label || `Camera ${idx + 1}`}
                      </button>
                    ))
                  )}
                  <div className="border-t border-white/10 pt-1 mt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMirrorSelfView((v) => !v);
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-2.5 py-1.5 text-xs text-slate-200 hover:bg-[#2A2F38] rounded-lg cursor-pointer"
                    >
                      {mirrorSelfView ? '✓ Mirror My Video' : 'Mirror My Video'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Share Screen */}
            <button
              type="button"
              onClick={() => void onToggleScreenShare()}
              aria-label={screenSharing ? 'Stop sharing screen' : 'Share screen'}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                screenSharing
                  ? 'bg-[#0B5CFF] text-white'
                  : 'bg-[#16A34A] hover:bg-[#15803D] text-white'
              }`}
            >
              <MonitorUp className="w-4 h-4" />
              <span>{screenSharing ? 'Stop Share' : 'Share Screen'}</span>
            </button>

            {/* Participants */}
            <button
              type="button"
              onClick={() => setSideTab((t) => (t === 'participants' ? null : 'participants'))}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sideTab === 'participants'
                  ? 'bg-[#343A44] text-white'
                  : 'bg-[#23272E] hover:bg-[#2F343D] text-slate-200'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Participants</span>
            </button>

            {/* Chat */}
            <button
              type="button"
              onClick={() => setSideTab((t) => (t === 'chat' ? null : 'chat'))}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sideTab === 'chat'
                  ? 'bg-[#343A44] text-white'
                  : 'bg-[#23272E] hover:bg-[#2F343D] text-slate-200'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              <span>Chat</span>
            </button>

            {/* Raise Hand */}
            <button
              type="button"
              onClick={onToggleHandRaise}
              aria-label={handRaised ? 'Lower hand' : 'Raise hand'}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                handRaised
                  ? 'bg-amber-500 text-black'
                  : 'bg-[#23272E] hover:bg-[#2F343D] text-slate-200'
              }`}
            >
              <Hand className="w-4 h-4" />
              <span className="hidden sm:inline">{handRaised ? 'Lower Hand' : 'Raise Hand'}</span>
            </button>

            {/* Reactions */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'reactions' ? null : 'reactions'))}
                aria-label="Send reaction"
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  openMenu === 'reactions'
                    ? 'bg-[#343A44] text-white'
                    : 'bg-[#23272E] hover:bg-[#2F343D] text-slate-200'
                }`}
              >
                <SmilePlus className="w-4 h-4" />
                <span className="hidden md:inline">React</span>
              </button>
              {openMenu === 'reactions' && (
                <div className="absolute bottom-full left-0 mb-2 bg-[#1C2026] border border-[#2F343D] rounded-xl p-1.5 shadow-xl z-30 flex items-center gap-1">
                  {REACTION_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        onSendReaction(emoji);
                        setOpenMenu(null);
                      }}
                      className="w-9 h-9 flex items-center justify-center text-lg hover:bg-[#2A2F38] rounded-lg cursor-pointer"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Record */}
            <button
              type="button"
              onClick={onToggleRecording}
              aria-label={isRecording ? 'Stop recording' : 'Record meeting'}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isRecording
                  ? 'bg-red-600 text-white'
                  : 'bg-[#23272E] hover:bg-[#2F343D] text-slate-200'
              }`}
            >
              <Disc className="w-4 h-4" />
              <span className="hidden md:inline">{isRecording ? 'Stop Rec' : 'Record'}</span>
            </button>

            {/* Whiteboard */}
            {onOpenWhiteboard && (
              <button
                type="button"
                onClick={onOpenWhiteboard}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-[#23272E] hover:bg-[#2F343D] text-slate-200"
              >
                <PenTool className="w-4 h-4" />
                <span className="hidden xl:inline">Whiteboard</span>
              </button>
            )}

            {/* More Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'more' ? null : 'more'))}
                aria-label="More meeting controls"
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-[#23272E] hover:bg-[#2F343D] text-slate-200"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>
              {openMenu === 'more' && (
                <div className="absolute bottom-full right-0 mb-2 w-52 bg-[#1C2026] border border-[#2F343D] rounded-xl p-1.5 shadow-xl z-30 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setLayoutMode((l) => (l === 'speaker' ? 'gallery' : 'speaker'));
                      setOpenMenu(null);
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-[#2A2F38] rounded-lg cursor-pointer"
                  >
                    Switch to {layoutMode === 'speaker' ? 'Gallery' : 'Speaker'} View
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHideSelfView((v) => !v);
                      setOpenMenu(null);
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-[#2A2F38] rounded-lg cursor-pointer"
                  >
                    {hideSelfView ? 'Show Self-View' : 'Hide Self-View'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleFullscreen()}
                    className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-[#2A2F38] rounded-lg cursor-pointer"
                  >
                    {isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCopyInvite();
                      setOpenMenu(null);
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-[#2A2F38] rounded-lg cursor-pointer"
                  >
                    Copy Invite Link
                  </button>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onEndCall}
            aria-label="Leave meeting"
            className="px-4 py-2 text-xs font-semibold text-white bg-[#E02828] hover:bg-[#C81E1E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Leave
          </button>
        </div>
      </section>

      {/* Right Side Panel (Chat / Participants) */}
      {sideTab && (
        <aside className="lg:col-span-4 bg-white border border-[#E4E8F0] rounded-2xl flex flex-col min-h-[590px]">
          <div className="px-3 py-2.5 border-b border-[#E4E8F0] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#F3F5F8] rounded-lg">
              <button
                type="button"
                onClick={() => setSideTab('chat')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  sideTab === 'chat'
                    ? 'bg-white text-[#131619] shadow-xs'
                    : 'text-[#5B6472] hover:text-[#131619]'
                }`}
              >
                Chat ({sideMessages.length})
              </button>
              <button
                type="button"
                onClick={() => setSideTab('participants')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  sideTab === 'participants'
                    ? 'bg-white text-[#131619] shadow-xs'
                    : 'text-[#5B6472] hover:text-[#131619]'
                }`}
              >
                Participants ({remoteStream || !isSoloRoom ? 2 : 1})
              </button>
            </div>
            <button
              type="button"
              onClick={() => setSideTab(null)}
              aria-label="Close side panel"
              className="p-1.5 text-[#5B6472] hover:text-[#131619] hover:bg-[#F3F5F8] rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {sideTab === 'participants' ? (
            <div className="flex-1 p-4 space-y-5 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="p-3 bg-[#F6F8FB] border border-[#E4E8F0] rounded-xl flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#131619] truncate">
                      {selfName} (You)
                    </p>
                    <p className="text-xs font-mono text-[#5B6472] tabular-nums">{selfPeerId}</p>
                  </div>
                  <div className="flex items-center gap-2 text-[#5B6472] shrink-0">
                    {handRaised && <Hand className="w-4 h-4 text-amber-600" />}
                    {audioMuted ? (
                      <MicOff className="w-4 h-4 text-red-600" />
                    ) : (
                      <Mic className="w-4 h-4 text-emerald-600" />
                    )}
                    {videoMuted ? (
                      <VideoOff className="w-4 h-4 text-red-600" />
                    ) : (
                      <Video className="w-4 h-4 text-emerald-600" />
                    )}
                  </div>
                </div>

                {!isSoloRoom && (
                  <div className="p-3 bg-[#F6F8FB] border border-[#E4E8F0] rounded-xl flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#131619] truncate">{callPeerName}</p>
                      <p className="text-xs font-mono text-[#5B6472] tabular-nums">
                        {activeCallPeerId} · {remoteStream ? 'Connected' : 'Connecting'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {remoteHandRaised && <Hand className="w-4 h-4 text-amber-600" />}
                      {remoteScreenSharing && <MonitorUp className="w-4 h-4 text-[#0B5CFF]" />}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-[#EEF1F6] space-y-3">
                <form onSubmit={handleInvitePeerInCall} className="space-y-2">
                  <label
                    htmlFor="in-call-invite-code"
                    className="block text-xs font-medium text-[#131619]"
                  >
                    Dial / Invite 4-Digit Code
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="in-call-invite-code"
                      type="text"
                      inputMode="numeric"
                      value={invitePeerInput}
                      onChange={(e) => setInvitePeerInput(e.target.value)}
                      placeholder="4829"
                      className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono tabular-nums bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 text-xs font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg cursor-pointer shrink-0"
                    >
                      Call
                    </button>
                  </div>
                </form>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#131619] bg-[#F3F5F8] hover:bg-[#E7EBF2] rounded-lg cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyInvite()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0B5CFF] bg-[#EBF3FF] hover:bg-[#DCEAFE] rounded-lg cursor-pointer"
                  >
                    {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Link2 className="w-3.5 h-3.5" />}
                    <span>{copiedInvite ? 'Copied' : 'Invite Link'}</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[440px]">
                {sideMessages.length === 0 ? (
                  <p className="text-xs text-[#5B6472] text-center py-8">No messages yet.</p>
                ) : (
                  sideMessages.map((m) => (
                    <div key={m.id} className="text-xs space-y-1">
                      <div className="flex items-center justify-between text-[#5B6472]">
                        <span className="font-semibold text-[#131619]">{m.senderName}</span>
                        <span className="font-mono tabular-nums">
                          {new Date(m.timestampMs).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="p-2.5 bg-[#F6F8FB] border border-[#E4E8F0] rounded-lg text-[#131619] break-words space-y-1.5">
                        {m.kind === 'text' ? (
                          <p>{m.text}</p>
                        ) : (
                          <>
                            {m.previewUrl && (
                              <img
                                src={m.previewUrl}
                                alt={m.fileName}
                                className="max-h-36 rounded-md border border-[#E4E8F0] object-cover"
                              />
                            )}
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate">
                                {m.fileName} ({formatBytes(m.fileSize)})
                              </span>
                              {m.downloadUrl && (
                                <a
                                  href={m.downloadUrl}
                                  download={m.fileName}
                                  aria-label={`Download ${m.fileName}`}
                                  className="text-[#0B5CFF] hover:underline shrink-0 inline-flex items-center gap-1"
                                >
                                  <Download className="w-3 h-3" />
                                  <span>Save</span>
                                </a>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatDraft.trim()) return;
                  onSendText(activeCallPeerId, chatDraft);
                  setChatDraft('');
                }}
                className="p-3 border-t border-[#E4E8F0] flex items-center gap-2"
              >
                <input
                  ref={sideFileRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      void onSendFile(activeCallPeerId, file);
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => sideFileRef.current?.click()}
                  aria-label="Send file in call"
                  className="p-2 text-[#5B6472] hover:text-[#131619] hover:bg-[#F3F5F8] rounded-lg cursor-pointer"
                >
                  <Paperclip className="w-4 h-4" />
                </button>
                <input
                  type="text"
                  aria-label="In-call message"
                  value={chatDraft}
                  onChange={(e) => setChatDraft(e.target.value)}
                  placeholder="Type message..."
                  className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
                />
                <button
                  type="submit"
                  aria-label="Send in-call message"
                  className="p-2 text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </>
          )}
        </aside>
      )}
    </div>
  );
}
