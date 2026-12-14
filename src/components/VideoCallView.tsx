import { useEffect, useRef, useState } from 'react';
import {
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  Paperclip,
  PhoneCall,
  PhoneOff,
  Send,
  Video,
  VideoOff,
} from 'lucide-react';
import type { ChatMessage, PeerContact } from '../types/workspace';
import { formatBytes } from '../utils/transfer';
import { sanitizePeerId } from '../utils/validation';

interface VideoCallViewProps {
  activeCallPeerId: string | null;
  contacts: PeerContact[];
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  audioMuted: boolean;
  videoMuted: boolean;
  screenSharing: boolean;
  mediaNotice: string | null;
  messagesByPeer: Record<string, ChatMessage[]>;
  onStartCall: (peerId: string, options?: { video?: boolean; audio?: boolean }) => Promise<void>;
  onEndCall: () => void;
  onToggleAudio: () => void;
  onToggleVideo: () => void;
  onToggleScreenShare: () => Promise<void>;
  onSendText: (peerId: string, text: string) => void;
  onSendFile: (peerId: string, file: File) => Promise<void>;
}

export function VideoCallView({
  activeCallPeerId,
  contacts,
  localStream,
  remoteStream,
  audioMuted,
  videoMuted,
  screenSharing,
  mediaNotice,
  messagesByPeer,
  onStartCall,
  onEndCall,
  onToggleAudio,
  onToggleVideo,
  onToggleScreenShare,
  onSendText,
  onSendFile,
}: VideoCallViewProps) {
  const [targetPeerInput, setTargetPeerInput] = useState(contacts[0]?.peerId || '');
  const [showSidePanel, setShowSidePanel] = useState(true);
  const [chatDraft, setChatDraft] = useState('');
  const [callSeconds, setCallSeconds] = useState(0);
  const [callError, setCallError] = useState<string | null>(null);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const sideFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  useEffect(() => {
    if (!activeCallPeerId) {
      setCallSeconds(0);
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

  const activeContact = contacts.find((c) => c.peerId === activeCallPeerId);
  const callPeerName = activeContact?.name || activeCallPeerId || 'Remote Peer';
  const sideMessages = activeCallPeerId ? messagesByPeer[activeCallPeerId] || [] : [];

  const handleLaunchCall = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizePeerId(targetPeerInput);
    if (cleaned.length < 3) {
      setCallError('Enter a valid PeerJS ID (at least 3 characters).');
      return;
    }
    setCallError(null);
    void onStartCall(cleaned, { video: true, audio: true });
  };

  if (!activeCallPeerId) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-3xl mx-auto space-y-6">
        <div className="space-y-1.5">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            PeerJS Video Studio
          </h2>
          <p className="text-sm text-slate-600">
            Start a direct WebRTC video call with screen sharing and live side chat by entering a PeerJS ID or selecting a contact.
          </p>
        </div>

        <form onSubmit={handleLaunchCall} className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <label htmlFor="call-peer-id" className="sr-only">
              Target PeerJS ID
            </label>
            <input
              id="call-peer-id"
              type="text"
              value={targetPeerInput}
              onChange={(e) => setTargetPeerInput(e.target.value)}
              placeholder="Enter PeerJS ID (e.g. quorum-mentor-elena)"
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Video className="w-4 h-4" />
            <span>Start Video Call</span>
          </button>
        </form>

        {callError && <p className="text-xs text-red-700">{callError}</p>}

        {contacts.length > 0 && (
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <h3 className="text-xs font-medium text-slate-500">Quick Dial Saved Contacts</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {contacts.map((contact) => (
                <div
                  key={contact.id}
                  className="p-3.5 border border-slate-200 rounded-lg flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{contact.name}</p>
                    <p className="text-xs font-mono text-slate-500 truncate">{contact.peerId}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onStartCall(contact.peerId, { video: true, audio: true })}
                    aria-label={`Call ${contact.name}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors shrink-0 cursor-pointer"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>Call</span>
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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Main Dark Video Stage */}
      <section
        className={`${
          showSidePanel ? 'lg:col-span-8' : 'lg:col-span-12'
        } bg-slate-950 text-slate-100 rounded-xl overflow-hidden border border-slate-800 flex flex-col min-h-[560px]`}
      >
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-white truncate">
              {callPeerName}
            </h2>
            <p className="text-xs font-mono text-slate-400 truncate tabular-nums">
              {activeCallPeerId} · {formatDuration(callSeconds)}
              {screenSharing ? ' · Sharing Screen' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowSidePanel((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{showSidePanel ? 'Hide Chat' : 'Show Chat'}</span>
          </button>
        </div>

        {mediaNotice && (
          <div className="px-5 py-2 bg-amber-950/60 border-b border-amber-800/50 text-xs text-amber-200">
            {mediaNotice}
          </div>
        )}

        <div className="relative flex-1 bg-slate-900 flex items-center justify-center p-4">
          {remoteStream ? (
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full max-h-[420px] object-contain rounded-lg bg-black"
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-center p-8 space-y-3">
              {activeContact?.avatarUrl ? (
                <img
                  src={activeContact.avatarUrl}
                  alt={callPeerName}
                  referrerPolicy="no-referrer"
                  className="w-24 h-24 rounded-full object-cover border-2 border-slate-700"
                />
              ) : (
                <div className="w-24 h-24 rounded-full bg-slate-800 text-slate-200 flex items-center justify-center text-2xl font-semibold border border-slate-700">
                  {callPeerName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div>
                <p className="text-base font-semibold text-white">{callPeerName}</p>
                <p className="text-xs text-slate-400 mt-1">
                  {activeContact?.isDemo
                    ? 'Connected to simulated class peer · Local video & chat active'
                    : 'Waiting for remote video stream...'}
                </p>
              </div>
            </div>
          )}

          {/* Local Picture-in-Picture Preview */}
          <div className="absolute bottom-4 right-4 w-44 aspect-video bg-slate-950 border border-slate-700 rounded-lg overflow-hidden shadow-lg">
            {localStream && !videoMuted && !mediaNotice ? (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-xs text-slate-400 px-2 text-center">
                <VideoOff className="w-4 h-4 text-slate-500" />
                <span>{videoMuted ? 'Camera Off' : 'Fallback Preview'}</span>
              </div>
            )}
          </div>
        </div>

        {/* Call Controls */}
        <div className="px-5 py-4 border-t border-slate-800 bg-slate-950 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onToggleAudio}
            aria-label={audioMuted ? 'Unmute microphone' : 'Mute microphone'}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              audioMuted
                ? 'bg-red-600/20 text-red-300 border border-red-700/60'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
            }`}
          >
            {audioMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>{audioMuted ? 'Unmute' : 'Mute'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleVideo}
            aria-label={videoMuted ? 'Turn camera on' : 'Turn camera off'}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              videoMuted
                ? 'bg-red-600/20 text-red-300 border border-red-700/60'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
            }`}
          >
            {videoMuted ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
            <span>{videoMuted ? 'Start Video' : 'Stop Video'}</span>
          </button>

          <button
            type="button"
            onClick={() => void onToggleScreenShare()}
            aria-label={screenSharing ? 'Stop sharing screen' : 'Share screen'}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              screenSharing
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
            }`}
          >
            <MonitorUp className="w-4 h-4" />
            <span>{screenSharing ? 'Sharing Screen' : 'Share Screen'}</span>
          </button>

          <button
            type="button"
            onClick={onEndCall}
            aria-label="End call"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PhoneOff className="w-4 h-4" />
            <span>Leave Call</span>
          </button>
        </div>
      </section>

      {/* Side In-Call Chat & File Transfer */}
      {showSidePanel && (
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[560px]">
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              In-Call Chat &amp; Files
            </h3>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {sideMessages.length}
            </span>
          </div>

          <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[420px]">
            {sideMessages.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">
                Send links, notes, or files during your call.
              </p>
            ) : (
              sideMessages.map((m) => (
                <div key={m.id} className="text-xs space-y-1">
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="font-semibold text-slate-800">{m.senderName}</span>
                    <span className="font-mono tabular-nums">
                      {new Date(m.timestampMs).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 break-words">
                    {m.kind === 'text' ? (
                      m.text
                    ) : (
                      <span>
                        {m.fileName} ({formatBytes(m.fileSize)})
                      </span>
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
            className="p-3 border-t border-slate-200 flex items-center gap-2"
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
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Paperclip className="w-4 h-4" />
            </button>
            <input
              type="text"
              aria-label="In-call message"
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              placeholder="Send a note..."
              className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              aria-label="Send in-call message"
              className="p-2 text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </aside>
      )}
    </div>
  );
}
