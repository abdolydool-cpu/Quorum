import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Captions,
  Check,
  ChevronUp,
  Copy,
  Disc,
  Download,
  FileText,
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
  Pin,
  Send,
  SmilePlus,
  UserPlus,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type {
  ActivePeerConnection,
  CaptionSegment,
  ChatMessage,
  MeetingNote,
  PeerContact,
  RemoteParticipant,
} from '../types/workspace';
import type { MeetingReaction } from '../hooks/usePeerEngine';
import { buildMeetingNoteRecord, formatMeetingNotesMarkdown } from '../utils/meetingNotes';
import { buildInviteLink, formatBytes } from '../utils/transfer';
import { sanitizePeerId } from '../utils/validation';
import { AutoNotesPanel } from './AutoNotesPanel';

const REACTION_EMOJIS = ['👍', '👏', '❤️', '😂', '🎉'] as const;

const CAPTION_LANGUAGES = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'es-ES', label: 'Spanish' },
  { code: 'fr-FR', label: 'French' },
  { code: 'de-DE', label: 'German' },
  { code: 'ja-JP', label: 'Japanese' },
] as const;

interface ParticipantVideoTileProps {
  label: string;
  sublabel?: string;
  stream: MediaStream | null;
  mutedAudioStream?: boolean;
  audioMuted?: boolean;
  videoMuted?: boolean;
  handRaised?: boolean;
  screenSharing?: boolean;
  mirror?: boolean;
  pinned?: boolean;
  compact?: boolean;
  onPin?: () => void;
}

function ParticipantVideoTile({
  label,
  sublabel,
  stream,
  mutedAudioStream = false,
  audioMuted = false,
  videoMuted = false,
  handRaised = false,
  screenSharing = false,
  mirror = false,
  pinned = false,
  compact = false,
  onPin,
}: ParticipantVideoTileProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream, videoMuted]);

  const initials = label.slice(0, 2).toUpperCase();

  return (
    <div
      className={`relative bg-[#23272E] border rounded-xl overflow-hidden flex items-center justify-center group ${
        pinned ? 'border-[#0B5CFF]' : 'border-white/10'
      } ${compact ? 'w-40 shrink-0 aspect-video' : 'min-h-[180px] aspect-video w-full'}`}
    >
      {stream && !videoMuted ? (
        <video
          ref={videoRef}
          autoPlay
          muted={mutedAudioStream}
          playsInline
          className={`w-full h-full object-cover bg-black ${mirror ? 'scale-x-[-1]' : ''}`}
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-1.5 p-3 text-center">
          <div
            className={`${
              compact ? 'w-9 h-9 text-xs rounded-xl' : 'w-14 h-14 text-base rounded-2xl'
            } bg-[#313640] text-slate-100 flex items-center justify-center font-semibold`}
          >
            {initials}
          </div>
          {!compact && sublabel && (
            <p className="text-[11px] text-slate-400 truncate max-w-[160px]">{sublabel}</p>
          )}
        </div>
      )}

      {onPin && (
        <button
          type="button"
          onClick={onPin}
          aria-label={pinned ? `Unpin ${label}` : `Pin ${label}`}
          className={`absolute top-2 right-2 p-1.5 rounded-md text-xs transition-opacity cursor-pointer ${
            pinned
              ? 'bg-[#0B5CFF] text-white opacity-100'
              : 'bg-black/60 text-white opacity-0 group-hover:opacity-100 focus:opacity-100'
          }`}
        >
          <Pin className="w-3 h-3" />
        </button>
      )}

      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-1.5 pointer-events-none">
        <span className="px-2 py-0.5 text-[11px] font-medium bg-black/70 text-white rounded-md inline-flex items-center gap-1.5 max-w-full truncate">
          {audioMuted && <MicOff className="w-3 h-3 text-red-400 shrink-0" />}
          {screenSharing && <MonitorUp className="w-3 h-3 text-[#8BB4FF] shrink-0" />}
          <span className="truncate">{label}</span>
        </span>
        {handRaised && (
          <span className="px-1.5 py-0.5 text-[11px] font-medium bg-amber-500 text-black rounded-md inline-flex items-center gap-0.5 shrink-0">
            <Hand className="w-3 h-3" />
          </span>
        )}
      </div>
    </div>
  );
}

interface VideoCallViewProps {
  ownerId: string;
  selfPeerId: string;
  selfName: string;
  activeCallPeerId: string | null;
  contacts: PeerContact[];
  connections: ActivePeerConnection[];
  localStream: MediaStream | null;
  remoteParticipants: RemoteParticipant[];
  screenStream: MediaStream | null;
  audioMuted: boolean;
  videoMuted: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  reactions: MeetingReaction[];
  captionsEnabled: boolean;
  captionsSupported: boolean;
  captionLanguage: string;
  captionsError: string | null;
  captions: CaptionSegment[];
  interimCaption: CaptionSegment | null;
  autoNotesEnabled: boolean;
  savedNotes: MeetingNote[];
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
  onEndCall: (latestNote?: MeetingNote) => void;
  onToggleAudio: () => void;
  onToggleVideo: () => void;
  onToggleScreenShare: () => Promise<void>;
  onSwitchAudioDevice: (deviceId: string) => Promise<void>;
  onSwitchVideoDevice: (deviceId: string) => Promise<void>;
  onToggleHandRaise: () => void;
  onSendReaction: (emoji: string) => void;
  onToggleRecording: () => void;
  onToggleCaptions: () => void;
  onChangeCaptionLanguage: (lang: string) => void;
  onToggleAutoNotes: () => void;
  onAddManualNote: (text: string) => void;
  onSaveMeetingNote: (note: MeetingNote) => Promise<void>;
  onSendText: (peerId: string, text: string) => void;
  onSendFile: (peerId: string, file: File) => Promise<void>;
  onOpenWhiteboard?: () => void;
}

export function VideoCallView({
  ownerId,
  selfPeerId,
  selfName,
  activeCallPeerId,
  contacts,
  connections,
  localStream,
  remoteParticipants,
  screenStream,
  audioMuted,
  videoMuted,
  screenSharing,
  handRaised,
  reactions,
  captionsEnabled,
  captionsSupported,
  captionLanguage,
  captionsError,
  captions,
  interimCaption,
  autoNotesEnabled,
  savedNotes,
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
  onToggleCaptions,
  onChangeCaptionLanguage,
  onToggleAutoNotes,
  onAddManualNote,
  onSaveMeetingNote,
  onSendText,
  onSendFile,
  onOpenWhiteboard,
}: VideoCallViewProps) {
  const [targetPeerInput, setTargetPeerInput] = useState(contacts[0]?.peerId || '');
  const [invitePeerInput, setInvitePeerInput] = useState('');
  const [sideTab, setSideTab] = useState<'chat' | 'participants' | 'notes' | null>('chat');
  const [layoutMode, setLayoutMode] = useState<'speaker' | 'gallery'>('speaker');
  const [pinnedPeerId, setPinnedPeerId] = useState<string | null>(null);
  const [mirrorSelfView, setMirrorSelfView] = useState(true);
  const [hideSelfView, setHideSelfView] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [openMenu, setOpenMenu] = useState<'audio' | 'video' | 'captions' | 'reactions' | 'more' | null>(null);
  const [chatDraft, setChatDraft] = useState('');
  const [callSeconds, setCallSeconds] = useState(0);
  const [callError, setCallError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [sessionNoteId, setSessionNoteId] = useState(() => `note_${Date.now()}`);
  const [sessionCreatedAtMs, setSessionCreatedAtMs] = useState(() => Date.now());
  const [noteTitle, setNoteTitle] = useState('');
  const [toggledActionMap, setToggledActionMap] = useState<Record<string, boolean>>({});
  const [savingNote, setSavingNote] = useState(false);

  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const primaryRemoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const sideFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (activeCallPeerId) {
      setSessionNoteId(`note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      setSessionCreatedAtMs(Date.now());
      setNoteTitle(
        activeCallPeerId === selfPeerId
          ? `${selfName}'s Meeting`
          : `Room ${activeCallPeerId} Notes`
      );
      setToggledActionMap({});
    }
  }, [activeCallPeerId, selfName, selfPeerId]);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, layoutMode, hideSelfView, activeCallPeerId, pinnedPeerId]);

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
      setPinnedPeerId(null);
      return;
    }
    const timer = window.setInterval(() => {
      setCallSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeCallPeerId]);

  useEffect(() => {
    if (!openMenu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openMenu]);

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

  const isSoloRoom = activeCallPeerId === selfPeerId && remoteParticipants.length === 0;
  const activeContact = contacts.find((c) => c.peerId === activeCallPeerId);
  const activeConn = connections.find((c) => c.peerId === activeCallPeerId);
  const callPeerName =
    remoteParticipants.length > 1
      ? `${selfName}'s Room (${remoteParticipants.length + 1})`
      : isSoloRoom
      ? `${selfName}'s Meeting`
      : remoteParticipants[0]?.name || activeContact?.name || activeConn?.name || activeCallPeerId || 'Meeting Peer';

  const sideMessages = activeCallPeerId ? messagesByPeer[activeCallPeerId] || [] : [];
  const totalParticipantsCount = 1 + remoteParticipants.length;

  // Combine finalized speech captions + room chat messages as source segments for Auto-Notes
  const autoNoteSourceSegments = useMemo(() => {
    const chatSegments: CaptionSegment[] = sideMessages
      .filter((m) => m.kind === 'text' && m.text.trim().length > 0)
      .map((m) => ({
        id: `chat_${m.id}`,
        speakerPeerId: m.sender === 'self' ? selfPeerId : m.peerId,
        speakerName: m.sender === 'self' ? selfName : m.senderName,
        text: m.text,
        timestampMs: m.timestampMs,
        isFinal: true,
      }));
    return [...captions, ...chatSegments].sort((a, b) => a.timestampMs - b.timestampMs);
  }, [captions, selfName, selfPeerId, sideMessages]);

  const currentAutoNote = useMemo(() => {
    const participants = [selfName, ...remoteParticipants.map((p) => p.name)];
    const built = buildMeetingNoteRecord(
      autoNoteSourceSegments,
      {
        noteId: sessionNoteId,
        ownerId,
        roomCode: activeCallPeerId || selfPeerId,
        title: noteTitle || `Room ${activeCallPeerId || selfPeerId} Notes`,
        participantNames: participants,
        durationSeconds: callSeconds,
      },
      sessionCreatedAtMs
    );
    return {
      ...built,
      actionItems: built.actionItems.map((item) => ({
        ...item,
        done: toggledActionMap[item.id] ?? item.done,
      })),
    };
  }, [
    activeCallPeerId,
    autoNoteSourceSegments,
    callSeconds,
    noteTitle,
    ownerId,
    remoteParticipants,
    selfName,
    selfPeerId,
    sessionCreatedAtMs,
    sessionNoteId,
    toggledActionMap,
  ]);

  const primaryRemoteParticipant = useMemo(() => {
    if (pinnedPeerId) {
      const match = remoteParticipants.find((p) => p.peerId === pinnedPeerId);
      if (match) return match;
    }
    return (
      remoteParticipants.find((p) => p.screenSharing) ||
      remoteParticipants.find((p) => p.stream) ||
      remoteParticipants[0] ||
      null
    );
  }, [pinnedPeerId, remoteParticipants]);

  useEffect(() => {
    if (primaryRemoteVideoRef.current) {
      primaryRemoteVideoRef.current.srcObject = primaryRemoteParticipant?.stream || null;
    }
  }, [primaryRemoteParticipant, layoutMode, activeCallPeerId]);

  const handleSaveCurrentNote = async () => {
    setSavingNote(true);
    try {
      await onSaveMeetingNote(currentAutoNote);
    } finally {
      setSavingNote(false);
    }
  };

  const handleLeaveCall = () => {
    const shouldSave =
      autoNotesEnabled &&
      (autoNoteSourceSegments.length > 0 || currentAutoNote.actionItems.length > 0);
    onEndCall(shouldSave ? currentAutoNote : undefined);
  };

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

  const handleDownloadSavedNote = (note: MeetingNote) => {
    const md = formatMeetingNotesMarkdown(note);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quorum-notes-${note.roomCode || 'session'}.md`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const visibleCaptions = useMemo(() => {
    const recent = captions.slice(-2);
    return interimCaption ? [...recent.slice(-1), interimCaption] : recent;
  }, [captions, interimCaption]);

  if (!activeCallPeerId) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="bg-white border border-[#E4E8F0] rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-lg font-semibold text-[#131619]">Meetings</h1>
              <p className="text-xs text-[#5B6472] mt-0.5">
                Personal Code: <span className="font-mono text-[#131619] tabular-nums">{selfPeerId}</span> · Unlimited Participants · Live Captions &amp; Auto-Notes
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

        {/* Recent Saved Auto-Notes */}
        {savedNotes.length > 0 && (
          <div className="bg-white border border-[#E4E8F0] rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#131619] inline-flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#0B5CFF]" />
                <span>Saved Auto-Notes ({savedNotes.length})</span>
              </h2>
            </div>
            <div className="space-y-2.5">
              {savedNotes.slice(0, 5).map((note) => (
                <div
                  key={note.id}
                  className="p-3.5 border border-[#E4E8F0] rounded-xl flex items-start justify-between gap-3 bg-[#F9FBFE]"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-medium text-[#131619] truncate">{note.title}</p>
                    <p className="text-xs text-[#5B6472] line-clamp-2">{note.summary}</p>
                    <p className="text-[11px] font-mono text-[#64748B] tabular-nums">
                      Room {note.roomCode} · {note.participantCount} participant
                      {note.participantCount === 1 ? '' : 's'} · {note.actionItems.length} action item
                      {note.actionItems.length === 1 ? '' : 's'} ·{' '}
                      {new Date(note.updatedAtMs).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadSavedNote(note)}
                    aria-label={`Download ${note.title}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0B5CFF] bg-[#EBF3FF] hover:bg-[#DCEAFE] rounded-lg shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.md</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  const galleryGridCols =
    totalParticipantsCount <= 1
      ? 'grid-cols-1'
      : totalParticipantsCount <= 4
      ? 'grid-cols-1 sm:grid-cols-2'
      : totalParticipantsCount <= 9
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
      : 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4';

  return (
    <div ref={stageContainerRef} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Main Dark Zoom Stage */}
      <section
        className={`${
          sideTab ? 'lg:col-span-8' : 'lg:col-span-12'
        } bg-[#131619] text-slate-100 rounded-2xl overflow-hidden border border-[#262A30] flex flex-col min-h-[600px] relative`}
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
            <span className="text-xs text-slate-500">·</span>
            <span className="text-xs text-slate-300 tabular-nums">
              {totalParticipantsCount} in room
            </span>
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
                <span>Gallery ({totalParticipantsCount})</span>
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

        {(mediaNotice || captionsError) && (
          <div className="px-4 py-2 bg-amber-950/60 border-b border-amber-800/50 text-xs text-amber-200 flex flex-wrap gap-3">
            {mediaNotice && <span>{mediaNotice}</span>}
            {captionsError && <span>{captionsError}</span>}
          </div>
        )}

        {/* Active Video Stage */}
        <div className="relative flex-1 bg-[#1A1D21] flex flex-col justify-center p-4 min-h-[430px]">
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
                className="w-full flex-1 max-h-[370px] object-contain rounded-xl bg-black border border-white/10"
              />
            </div>
          ) : layoutMode === 'gallery' ? (
            <div className={`w-full grid ${galleryGridCols} gap-3 max-h-[450px] overflow-y-auto pr-1`}>
              {!hideSelfView && (
                <ParticipantVideoTile
                  label={`${selfName} (You)`}
                  sublabel={videoMuted ? 'Camera Off' : undefined}
                  stream={localStream}
                  mutedAudioStream
                  audioMuted={audioMuted}
                  videoMuted={videoMuted}
                  handRaised={handRaised}
                  screenSharing={screenSharing}
                  mirror={mirrorSelfView}
                />
              )}

              {remoteParticipants.map((participant) => (
                <ParticipantVideoTile
                  key={participant.peerId}
                  label={participant.name}
                  sublabel={participant.stream ? undefined : `Peer ${participant.peerId}`}
                  stream={participant.stream}
                  audioMuted={participant.audioMuted}
                  videoMuted={participant.videoMuted}
                  handRaised={participant.handRaised}
                  screenSharing={participant.screenSharing}
                  pinned={pinnedPeerId === participant.peerId}
                  onPin={() => {
                    setPinnedPeerId((curr) =>
                      curr === participant.peerId ? null : participant.peerId
                    );
                    setLayoutMode('speaker');
                  }}
                />
              ))}

              {remoteParticipants.length === 0 && (
                <div className="bg-[#23272E] border border-dashed border-white/15 rounded-xl min-h-[180px] aspect-video flex flex-col items-center justify-center p-4 text-center space-y-2">
                  <p className="text-xs font-medium text-slate-200">
                    Share code <span className="font-mono">{selfPeerId}</span> to add participants
                  </p>
                  <button
                    type="button"
                    onClick={() => setSideTab('participants')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Invite Peers</span>
                  </button>
                </div>
              )}
            </div>
          ) : primaryRemoteParticipant ? (
            <div className="w-full flex flex-col gap-3 flex-1 justify-center">
              <div className="relative w-full flex-1 flex items-center justify-center min-h-[290px]">
                {primaryRemoteParticipant.stream && !primaryRemoteParticipant.videoMuted ? (
                  <video
                    ref={primaryRemoteVideoRef}
                    autoPlay
                    playsInline
                    className="w-full h-full max-h-[370px] object-contain rounded-xl bg-black"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center gap-2 p-8">
                    <div className="w-20 h-20 rounded-2xl bg-[#262A30] text-slate-200 flex items-center justify-center text-xl font-semibold border border-white/10">
                      {primaryRemoteParticipant.name.slice(0, 2).toUpperCase()}
                    </div>
                    <p className="text-sm font-medium text-white">
                      {primaryRemoteParticipant.name}
                    </p>
                    <p className="text-xs text-slate-400">
                      {primaryRemoteParticipant.videoMuted ? 'Camera Off' : 'Connecting video...'}
                    </p>
                  </div>
                )}

                <div className="absolute top-3 left-3 flex items-center gap-2">
                  <span className="px-2.5 py-1 text-xs font-medium bg-black/65 text-white rounded-md inline-flex items-center gap-1.5">
                    {primaryRemoteParticipant.audioMuted && (
                      <MicOff className="w-3.5 h-3.5 text-red-400" />
                    )}
                    <span>{primaryRemoteParticipant.name}</span>
                  </span>
                  {primaryRemoteParticipant.screenSharing && (
                    <span className="px-2.5 py-1 text-xs font-medium bg-[#0B5CFF] text-white rounded-md inline-flex items-center gap-1">
                      <MonitorUp className="w-3.5 h-3.5" />
                      <span>Sharing Screen</span>
                    </span>
                  )}
                  {primaryRemoteParticipant.handRaised && (
                    <span className="px-2.5 py-1 text-xs font-medium bg-amber-500 text-black rounded-md inline-flex items-center gap-1">
                      <Hand className="w-3.5 h-3.5" />
                      <span>Hand Raised</span>
                    </span>
                  )}
                </div>
              </div>

              {remoteParticipants.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {remoteParticipants
                    .filter((p) => p.peerId !== primaryRemoteParticipant.peerId)
                    .map((participant) => (
                      <ParticipantVideoTile
                        key={participant.peerId}
                        compact
                        label={participant.name}
                        stream={participant.stream}
                        audioMuted={participant.audioMuted}
                        videoMuted={participant.videoMuted}
                        handRaised={participant.handRaised}
                        screenSharing={participant.screenSharing}
                        pinned={pinnedPeerId === participant.peerId}
                        onPin={() => setPinnedPeerId(participant.peerId)}
                      />
                    ))}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center text-center p-8 space-y-3">
              <div className="w-24 h-24 rounded-2xl bg-[#262A30] text-slate-200 flex items-center justify-center text-2xl font-semibold border border-white/10">
                {callPeerName.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <p className="text-base font-semibold text-white">{callPeerName}</p>
                <p className="text-xs text-slate-400 mt-1">
                  Share code {selfPeerId} or invite unlimited participants to join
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
            <div className="absolute bottom-4 right-4 w-36 sm:w-44 aspect-video bg-[#23272E] border border-white/15 rounded-xl overflow-hidden shadow-lg">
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

          {/* Live Captions Overlay */}
          {(captionsEnabled || visibleCaptions.length > 0) && (
            <div
              aria-live="polite"
              className="mt-3 mx-auto w-full max-w-2xl bg-black/80 backdrop-blur-sm border border-white/15 rounded-xl px-4 py-2.5 text-xs space-y-1 shadow-lg"
            >
              {visibleCaptions.length === 0 ? (
                <p className="text-slate-300 text-center">
                  {captionsSupported
                    ? `Listening for speech (${captionLanguage})...`
                    : 'Live captions ready — type quick notes in Notes or listen to peer captions.'}
                </p>
              ) : (
                visibleCaptions.map((cap) => (
                  <p key={cap.id} className={cap.isFinal ? 'text-white' : 'text-slate-300 italic'}>
                    <span className="font-semibold text-[#8BB4FF]">{cap.speakerName}: </span>
                    <span>{cap.text}</span>
                  </p>
                ))
              )}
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

            {/* Captions (CC) + Language Picker */}
            <div className="relative inline-flex items-center">
              <button
                type="button"
                onClick={onToggleCaptions}
                aria-label={captionsEnabled ? 'Turn off captions' : 'Turn on live captions'}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-l-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  captionsEnabled
                    ? 'bg-[#0B5CFF] text-white'
                    : 'bg-[#23272E] hover:bg-[#2F343D] text-slate-200'
                }`}
              >
                <Captions className="w-4 h-4" />
                <span>Captions</span>
              </button>
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'captions' ? null : 'captions'))}
                aria-label="Caption language settings"
                className="px-1.5 py-2 text-xs bg-[#1E2228] hover:bg-[#2F343D] text-slate-300 rounded-r-lg border-l border-white/10 cursor-pointer"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>

              {openMenu === 'captions' && (
                <div className="absolute bottom-full left-0 mb-2 w-48 bg-[#1C2026] border border-[#2F343D] rounded-xl p-2 shadow-xl z-30 space-y-1">
                  <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                    Caption Language
                  </p>
                  {CAPTION_LANGUAGES.map((lang) => (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => {
                        onChangeCaptionLanguage(lang.code);
                        setOpenMenu(null);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 text-xs rounded-lg cursor-pointer ${
                        captionLanguage === lang.code
                          ? 'bg-[#0B5CFF] text-white'
                          : 'text-slate-200 hover:bg-[#2A2F38]'
                      }`}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Auto-Notes */}
            <button
              type="button"
              onClick={() => setSideTab((t) => (t === 'notes' ? null : 'notes'))}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sideTab === 'notes'
                  ? 'bg-[#343A44] text-white'
                  : 'bg-[#23272E] hover:bg-[#2F343D] text-slate-200'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>Notes</span>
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
              <span className="tabular-nums">({totalParticipantsCount})</span>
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
              <span className="hidden xl:inline">Chat</span>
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
            </button>

            {/* Reactions */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((m) => (m === 'reactions' ? null : 'reactions'))}
                aria-label="Send reaction"
                className={`inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  openMenu === 'reactions'
                    ? 'bg-[#343A44] text-white'
                    : 'bg-[#23272E] hover:bg-[#2F343D] text-slate-200'
                }`}
              >
                <SmilePlus className="w-4 h-4" />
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

            {/* More Menu (Record, Whiteboard, View, Fullscreen) */}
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
                <div className="absolute bottom-full right-0 mb-2 w-56 bg-[#1C2026] border border-[#2F343D] rounded-xl p-1.5 shadow-xl z-30 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      onToggleRecording();
                      setOpenMenu(null);
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-[#2A2F38] rounded-lg cursor-pointer flex items-center gap-2"
                  >
                    <Disc className={`w-3.5 h-3.5 ${isRecording ? 'text-red-400' : ''}`} />
                    <span>{isRecording ? 'Stop Recording' : 'Record Meeting'}</span>
                  </button>
                  {onOpenWhiteboard && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenWhiteboard();
                      }}
                      className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-[#2A2F38] rounded-lg cursor-pointer flex items-center gap-2"
                    >
                      <PenTool className="w-3.5 h-3.5" />
                      <span>Open Whiteboards</span>
                    </button>
                  )}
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
            onClick={handleLeaveCall}
            aria-label="Leave meeting"
            className="px-4 py-2 text-xs font-semibold text-white bg-[#E02828] hover:bg-[#C81E1E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Leave
          </button>
        </div>
      </section>

      {/* Right Side Panel (Chat / Participants / Auto-Notes) */}
      {sideTab && (
        <aside className="lg:col-span-4 bg-white border border-[#E4E8F0] rounded-2xl flex flex-col min-h-[600px] overflow-hidden">
          <div className="px-3 py-2.5 border-b border-[#E4E8F0] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#F3F5F8] rounded-lg overflow-x-auto">
              <button
                type="button"
                onClick={() => setSideTab('chat')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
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
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  sideTab === 'participants'
                    ? 'bg-white text-[#131619] shadow-xs'
                    : 'text-[#5B6472] hover:text-[#131619]'
                }`}
              >
                People ({totalParticipantsCount})
              </button>
              <button
                type="button"
                onClick={() => setSideTab('notes')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  sideTab === 'notes'
                    ? 'bg-white text-[#131619] shadow-xs'
                    : 'text-[#5B6472] hover:text-[#131619]'
                }`}
              >
                Notes
              </button>
            </div>
            <button
              type="button"
              onClick={() => setSideTab(null)}
              aria-label="Close side panel"
              className="p-1.5 text-[#5B6472] hover:text-[#131619] hover:bg-[#F3F5F8] rounded-lg cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {sideTab === 'notes' ? (
            <AutoNotesPanel
              currentNote={currentAutoNote}
              autoNotesEnabled={autoNotesEnabled}
              captionsEnabled={captionsEnabled}
              savedNotes={savedNotes}
              savingNote={savingNote}
              onToggleAutoNotes={onToggleAutoNotes}
              onToggleCaptions={onToggleCaptions}
              onChangeTitle={setNoteTitle}
              onAddNoteLine={onAddManualNote}
              onToggleActionItem={(actionId) =>
                setToggledActionMap((prev) => {
                  const found = currentAutoNote.actionItems.find((a) => a.id === actionId);
                  return {
                    ...prev,
                    [actionId]: !(prev[actionId] ?? found?.done ?? false),
                  };
                })
              }
              onSaveCurrentNote={handleSaveCurrentNote}
            />
          ) : sideTab === 'participants' ? (
            <div className="flex-1 p-4 space-y-5 flex flex-col justify-between overflow-y-auto max-h-[540px]">
              <div className="space-y-2.5">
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

                {remoteParticipants.map((participant) => (
                  <div
                    key={participant.peerId}
                    className="p-3 bg-[#F6F8FB] border border-[#E4E8F0] rounded-xl flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#131619] truncate">
                        {participant.name}
                      </p>
                      <p className="text-xs font-mono text-[#5B6472] tabular-nums">
                        {participant.peerId} · {participant.stream ? 'Connected' : 'Connecting'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {participant.handRaised && <Hand className="w-4 h-4 text-amber-600" />}
                      {participant.screenSharing && (
                        <MonitorUp className="w-4 h-4 text-[#0B5CFF]" />
                      )}
                      {participant.audioMuted && <MicOff className="w-4 h-4 text-red-600" />}
                      <button
                        type="button"
                        onClick={() => {
                          setPinnedPeerId((curr) =>
                            curr === participant.peerId ? null : participant.peerId
                          );
                          setLayoutMode('speaker');
                        }}
                        aria-label={`Pin ${participant.name}`}
                        className={`p-1.5 rounded-lg cursor-pointer ${
                          pinnedPeerId === participant.peerId
                            ? 'bg-[#0B5CFF] text-white'
                            : 'text-[#5B6472] hover:bg-[#E7EBF2]'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-4 border-t border-[#EEF1F6] space-y-3">
                <form onSubmit={handleInvitePeerInCall} className="space-y-2">
                  <label
                    htmlFor="in-call-invite-code"
                    className="block text-xs font-medium text-[#131619]"
                  >
                    Add Unlimited Peers (4-Digit Code)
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
                      Add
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
              <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[465px]">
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
                  placeholder="Type message to room..."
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
