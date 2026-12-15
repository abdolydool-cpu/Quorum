import { useCallback, useEffect, useRef, useState } from 'react';
import Peer, { type DataConnection, type MediaConnection } from 'peerjs';
import type {
  ActivePeerConnection,
  CaptionSegment,
  ChatMessage,
  IncomingCallAlert,
  PeerContact,
  RemoteParticipant,
  UserProfile,
} from '../types/workspace';
import {
  formatBytes,
  generateFourDigitPeerId,
  isImageMimeType,
  isPeerWirePacket,
  MAX_PEER_FILE_BYTES,
  type MeetingSignalKind,
  type PeerWirePacket,
} from '../utils/transfer';
import { clampString, FIELD_LIMITS, sanitizeFileName, sanitizePeerId } from '../utils/validation';

export interface MeetingReaction {
  id: string;
  senderName: string;
  emoji: string;
  createdAtMs: number;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionInstanceLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

interface UsePeerEngineParams {
  profile: UserProfile | null;
  contacts: PeerContact[];
  initialCaptionsEnabled?: boolean;
  initialCaptionLanguage?: string;
  onPersistMessageMetadata?: (msg: ChatMessage) => void;
  onWhiteboardPacket?: (packet: PeerWirePacket, fromPeerId: string) => void;
  onNotify?: (tone: 'info' | 'success' | 'error', message: string) => void;
}

export interface PeerEngineState {
  signalingState: 'idle' | 'connecting' | 'ready' | 'offline';
  activePeerId: string;
  signalingError: string | null;
  connections: ActivePeerConnection[];
  messagesByPeer: Record<string, ChatMessage[]>;
  incomingCall: IncomingCallAlert | null;
  activeCallPeerId: string | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  remoteParticipants: RemoteParticipant[];
  screenStream: MediaStream | null;
  audioMuted: boolean;
  videoMuted: boolean;
  screenSharing: boolean;
  remoteScreenSharing: boolean;
  handRaised: boolean;
  remoteHandRaised: boolean;
  reactions: MeetingReaction[];
  captionsEnabled: boolean;
  captionsSupported: boolean;
  captionLanguage: string;
  captionsError: string | null;
  captions: CaptionSegment[];
  interimCaption: CaptionSegment | null;
  audioDevices: MediaDeviceInfo[];
  videoDevices: MediaDeviceInfo[];
  selectedAudioDeviceId: string;
  selectedVideoDeviceId: string;
  isRecording: boolean;
  mediaNotice: string | null;
  reconnectSignaling: () => void;
  hydrateMessages: (messages: ChatMessage[]) => void;
  connectToPeer: (peerId: string, meta?: { name?: string; role?: string }) => void;
  disconnectPeer: (peerId: string) => void;
  pingPeer: (peerId: string) => void;
  sendTextMessage: (peerId: string, text: string) => void;
  sendMeetingChatMessage: (roomId: string, text: string) => void;
  sendFileMessage: (peerId: string, file: File) => Promise<void>;
  sendMeetingFileMessage: (roomId: string, file: File) => Promise<void>;
  broadcastWhiteboardPacket: (
    payload: Omit<PeerWirePacket, 'id' | 'senderPeerId' | 'senderName' | 'sentAtMs'>,
    targetPeerId?: string
  ) => number;
  startInstantMeeting: (options?: { video?: boolean; audio?: boolean; shareScreen?: boolean }) => Promise<void>;
  startVideoCall: (peerId: string, options?: { video?: boolean; audio?: boolean }) => Promise<void>;
  invitePeerToActiveCall: (peerId: string) => Promise<void>;
  answerIncomingCall: () => Promise<void>;
  declineIncomingCall: () => void;
  endCall: () => void;
  toggleAudio: () => void;
  toggleVideo: () => void;
  toggleScreenShare: () => Promise<void>;
  switchAudioDevice: (deviceId: string) => Promise<void>;
  switchVideoDevice: (deviceId: string) => Promise<void>;
  toggleHandRaise: () => void;
  sendReaction: (emoji: string) => void;
  toggleRecording: () => void;
  toggleCaptions: () => void;
  setCaptionLanguage: (lang: string) => void;
  addManualNoteSegment: (text: string) => void;
  clearCaptions: () => void;
}

function createFallbackPreviewStream(): MediaStream {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(320, 155, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Camera Preview Unavailable', 320, 245);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px sans-serif';
    ctx.fillText('Audio & Screen Share remain active', 320, 272);
  }
  return canvas.captureStream ? canvas.captureStream(5) : new MediaStream();
}

export function usePeerEngine({
  profile,
  contacts,
  initialCaptionsEnabled = false,
  initialCaptionLanguage = 'en-US',
  onPersistMessageMetadata,
  onWhiteboardPacket,
  onNotify,
}: UsePeerEngineParams): PeerEngineState {
  const [signalingState, setSignalingState] = useState<'idle' | 'connecting' | 'ready' | 'offline'>('idle');
  const [activePeerId, setActivePeerId] = useState<string>('');
  const [signalingError, setSignalingError] = useState<string | null>(null);
  const [reconnectNonce, setReconnectNonce] = useState(0);
  const [connections, setConnections] = useState<ActivePeerConnection[]>([]);
  const [messagesByPeer, setMessagesByPeer] = useState<Record<string, ChatMessage[]>>({});
  const [incomingCall, setIncomingCall] = useState<IncomingCallAlert | null>(null);
  const [activeCallPeerId, setActiveCallPeerId] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteParticipants, setRemoteParticipants] = useState<RemoteParticipant[]>([]);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [reactions, setReactions] = useState<MeetingReaction[]>([]);
  const [captionsEnabled, setCaptionsEnabled] = useState(initialCaptionsEnabled);
  const [captionLanguage, setCaptionLanguage] = useState(initialCaptionLanguage);
  const [captionsError, setCaptionsError] = useState<string | null>(null);
  const [captions, setCaptions] = useState<CaptionSegment[]>([]);
  const [interimCaption, setInterimCaption] = useState<CaptionSegment | null>(null);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedAudioDeviceId, setSelectedAudioDeviceId] = useState('');
  const [selectedVideoDeviceId, setSelectedVideoDeviceId] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  const captionsSupported = Boolean(getSpeechRecognitionCtor());

  const peerRef = useRef<Peer | null>(null);
  const dataConnsRef = useRef<Map<string, DataConnection>>(new Map());
  const mediaCallsRef = useRef<Map<string, MediaConnection>>(new Map());
  const pendingIncomingCallRef = useRef<MediaConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenTrackRef = useRef<MediaStreamTrack | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const pingSentAtRef = useRef<Map<string, number>>(new Map());
  const blobUrlsRef = useRef<Set<string>>(new Set());
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const speechRecRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const lastInterimSentAtRef = useRef(0);

  const contactsRef = useRef<PeerContact[]>(contacts);
  const profileRef = useRef<UserProfile | null>(profile);
  const activeCallPeerIdRef = useRef<string | null>(activeCallPeerId);
  const remoteParticipantsRef = useRef<RemoteParticipant[]>(remoteParticipants);
  const audioMutedRef = useRef(audioMuted);
  const videoMutedRef = useRef(videoMuted);
  const screenSharingRef = useRef(screenSharing);
  const handRaisedRef = useRef(handRaised);
  const captionsEnabledRef = useRef(captionsEnabled);
  const persistCallbackRef = useRef(onPersistMessageMetadata);
  const whiteboardCallbackRef = useRef(onWhiteboardPacket);
  const notifyCallbackRef = useRef(onNotify);

  contactsRef.current = contacts;
  profileRef.current = profile;
  activeCallPeerIdRef.current = activeCallPeerId;
  remoteParticipantsRef.current = remoteParticipants;
  audioMutedRef.current = audioMuted;
  videoMutedRef.current = videoMuted;
  screenSharingRef.current = screenSharing;
  handRaisedRef.current = handRaised;
  captionsEnabledRef.current = captionsEnabled;
  persistCallbackRef.current = onPersistMessageMetadata;
  whiteboardCallbackRef.current = onWhiteboardPacket;
  notifyCallbackRef.current = onNotify;

  useEffect(() => {
    const urls = blobUrlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const pushReaction = useCallback((senderName: string, emoji: string) => {
    const id = `react_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const entry: MeetingReaction = { id, senderName, emoji, createdAtMs: Date.now() };
    setReactions((prev) => [...prev.slice(-8), entry]);
    window.setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== id));
    }, 3200);
  }, []);

  const pushFinalCaption = useCallback((seg: CaptionSegment) => {
    setCaptions((prev) => {
      if (prev.some((c) => c.id === seg.id)) return prev;
      return [...prev.slice(-299), seg];
    });
  }, []);

  const refreshMediaDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setAudioDevices(devices.filter((d) => d.kind === 'audioinput'));
      setVideoDevices(devices.filter((d) => d.kind === 'videoinput'));
    } catch {
      // Ignore enumerateDevices denial
    }
  }, []);

  const resolvePeerMeta = useCallback((peerId: string) => {
    const found = contactsRef.current.find((c) => c.peerId === peerId);
    return {
      name: found?.name || peerId,
      role: found?.role || 'Peer Connection',
    };
  }, []);

  const appendMessage = useCallback((peerId: string, msg: ChatMessage) => {
    setMessagesByPeer((prev) => {
      const existing = prev[peerId] || [];
      if (existing.some((m) => m.id === msg.id)) return prev;
      return {
        ...prev,
        [peerId]: [...existing, msg],
      };
    });
  }, []);

  const hydrateMessages = useCallback(
    (messages: ChatMessage[]) => {
      if (messages.length === 0) return;
      setMessagesByPeer((prev) => {
        const next: Record<string, ChatMessage[]> = { ...prev };
        for (const msg of messages) {
          if (!msg.peerId) continue;
          const meta = resolvePeerMeta(msg.peerId);
          const normalized: ChatMessage = {
            ...msg,
            senderName: msg.sender === 'self' ? 'You' : meta.name,
          };
          const thread = next[msg.peerId] ? [...next[msg.peerId]] : [];
          if (!thread.some((existing) => existing.id === normalized.id)) {
            thread.push(normalized);
            thread.sort((a, b) => a.timestampMs - b.timestampMs);
            next[msg.peerId] = thread;
          }
        }
        return next;
      });
    },
    [resolvePeerMeta]
  );

  const upsertConnection = useCallback(
    (peerId: string, patch: Partial<ActivePeerConnection>) => {
      const meta = resolvePeerMeta(peerId);
      setConnections((prev) => {
        const idx = prev.findIndex((c) => c.peerId === peerId);
        if (idx === -1) {
          return [
            {
              peerId,
              name: patch.name || meta.name,
              role: patch.role || meta.role,
              state: patch.state || 'connecting',
              dataChannelOpen: patch.dataChannelOpen ?? false,
              mediaActive: patch.mediaActive ?? false,
              screenSharing: patch.screenSharing ?? false,
              latencyMs: patch.latencyMs ?? null,
              bytesTransferred: patch.bytesTransferred ?? 0,
              connectedAtMs: patch.connectedAtMs ?? Date.now(),
            },
            ...prev,
          ];
        }
        const next = [...prev];
        next[idx] = { ...next[idx], ...patch };
        return next;
      });
    },
    [resolvePeerMeta]
  );

  const upsertRemoteParticipant = useCallback(
    (peerId: string, patch: Partial<RemoteParticipant>) => {
      const meta = resolvePeerMeta(peerId);
      setRemoteParticipants((prev) => {
        const idx = prev.findIndex((p) => p.peerId === peerId);
        if (idx === -1) {
          return [
            ...prev,
            {
              peerId,
              name: patch.name || meta.name,
              role: patch.role || meta.role,
              stream: patch.stream ?? null,
              audioMuted: patch.audioMuted ?? false,
              videoMuted: patch.videoMuted ?? false,
              screenSharing: patch.screenSharing ?? false,
              handRaised: patch.handRaised ?? false,
              joinedAtMs: patch.joinedAtMs ?? Date.now(),
            },
          ];
        }
        const next = [...prev];
        next[idx] = { ...next[idx], ...patch };
        return next;
      });
    },
    [resolvePeerMeta]
  );

  const removeRemoteParticipant = useCallback((peerId: string) => {
    mediaCallsRef.current.get(peerId)?.close();
    mediaCallsRef.current.delete(peerId);
    setRemoteParticipants((prev) => prev.filter((p) => p.peerId !== peerId));
  }, []);

  const broadcastToCallPeers = useCallback((packet: PeerWirePacket) => {
    const sentTargets = new Set<string>();
    remoteParticipantsRef.current.forEach((p) => {
      const conn = dataConnsRef.current.get(p.peerId);
      if (conn && conn.open) {
        conn.send(packet);
        sentTargets.add(p.peerId);
      }
    });
    if (activeCallPeerIdRef.current && !sentTargets.has(activeCallPeerIdRef.current)) {
      const conn = dataConnsRef.current.get(activeCallPeerIdRef.current);
      if (conn && conn.open) {
        conn.send(packet);
        sentTargets.add(activeCallPeerIdRef.current);
      }
    }
    if (sentTargets.size === 0) {
      dataConnsRef.current.forEach((conn) => {
        if (conn.open) conn.send(packet);
      });
    }
  }, []);

  const wireMediaCallEvents = useCallback(
    (call: MediaConnection) => {
      const remotePeerId = call.peer;
      mediaCallsRef.current.set(remotePeerId, call);
      upsertRemoteParticipant(remotePeerId, {});
      upsertConnection(remotePeerId, { state: 'connecting', mediaActive: true });

      call.on('stream', (remote) => {
        upsertRemoteParticipant(remotePeerId, { stream: remote });
        upsertConnection(remotePeerId, { state: 'connected', mediaActive: true });
      });

      call.on('close', () => {
        removeRemoteParticipant(remotePeerId);
        upsertConnection(remotePeerId, { mediaActive: false, screenSharing: false });
      });

      call.on('error', () => {
        setMediaNotice(`Media connection with ${remotePeerId} ended.`);
        removeRemoteParticipant(remotePeerId);
      });
    },
    [removeRemoteParticipant, upsertConnection, upsertRemoteParticipant]
  );

  const wireDataConnectionRef = useRef<
    (conn: DataConnection, meta?: { name?: string; role?: string }) => void
  >(() => {});

  const dialPeerForMesh = useCallback(
    (peerId: string, meta?: { name?: string; role?: string }) => {
      const selfId = activePeerId || profileRef.current?.peerId;
      if (!peerId || peerId === selfId) return;
      const peer = peerRef.current;
      if (!peer || peer.destroyed) return;

      if (!dataConnsRef.current.get(peerId)?.open) {
        const dc = peer.connect(peerId, { reliable: true });
        wireDataConnectionRef.current(dc, meta);
      }
      if (localStreamRef.current && !mediaCallsRef.current.has(peerId)) {
        try {
          const call = peer.call(peerId, localStreamRef.current);
          wireMediaCallEvents(call);
        } catch {
          // Ignore transient mesh dial errors
        }
      }
    },
    [activePeerId, wireMediaCallEvents]
  );

  const wireDataConnection = useCallback(
    (conn: DataConnection, meta?: { name?: string; role?: string }) => {
      const remotePeerId = conn.peer;
      dataConnsRef.current.set(remotePeerId, conn);
      upsertConnection(remotePeerId, {
        name: meta?.name,
        role: meta?.role,
        state: conn.open ? 'connected' : 'connecting',
        dataChannelOpen: conn.open,
      });

      const sendHandshakeAndPing = () => {
        const me = profileRef.current;
        if (me) {
          conn.send({
            type: 'profile',
            id: `prof_${Date.now()}`,
            senderPeerId: me.peerId,
            senderName: me.displayName,
            role: me.role,
            sentAtMs: Date.now(),
          } satisfies PeerWirePacket);
        }

        if (activeCallPeerIdRef.current && remoteParticipantsRef.current.length > 0) {
          conn.send({
            type: 'room-roster',
            id: `roster_${Date.now()}`,
            senderPeerId: me?.peerId || remotePeerId,
            senderName: me?.displayName || 'Host',
            sentAtMs: Date.now(),
            rosterPeers: remoteParticipantsRef.current
              .filter((p) => p.peerId !== remotePeerId)
              .map((p) => ({ peerId: p.peerId, name: p.name, role: p.role })),
          } satisfies PeerWirePacket);
        }

        const pingSentAt = performance.now();
        pingSentAtRef.current.set(remotePeerId, pingSentAt);
        conn.send({
          type: 'ping',
          id: `ping_${Date.now()}`,
          senderPeerId: me?.peerId || remotePeerId,
          senderName: me?.displayName || 'Peer',
          sentAtMs: Date.now(),
        } satisfies PeerWirePacket);
      };

      conn.on('open', () => {
        upsertConnection(remotePeerId, {
          state: 'connected',
          dataChannelOpen: true,
          connectedAtMs: Date.now(),
        });
        sendHandshakeAndPing();
      });

      if (conn.open) {
        sendHandshakeAndPing();
      }

      conn.on('data', (raw: unknown) => {
        if (!isPeerWirePacket(raw)) return;
        const me = profileRef.current;

        if (raw.type === 'profile') {
          const cleanName = raw.senderName || remotePeerId;
          const cleanRole = raw.role || 'Connected Peer';
          upsertConnection(remotePeerId, { name: cleanName, role: cleanRole });
          if (mediaCallsRef.current.has(remotePeerId) || remoteParticipantsRef.current.some((p) => p.peerId === remotePeerId)) {
            upsertRemoteParticipant(remotePeerId, { name: cleanName, role: cleanRole });
          }
          return;
        }

        if (raw.type === 'room-roster' && Array.isArray(raw.rosterPeers)) {
          if (activeCallPeerIdRef.current) {
            raw.rosterPeers.forEach((peerInfo) => {
              const cleaned = sanitizePeerId(peerInfo.peerId || '');
              if (cleaned) {
                dialPeerForMesh(cleaned, { name: peerInfo.name, role: peerInfo.role });
              }
            });
          }
          return;
        }

        if (raw.type === 'ping') {
          conn.send({
            type: 'pong',
            id: `pong_${Date.now()}`,
            senderPeerId: me?.peerId || remotePeerId,
            senderName: me?.displayName || 'Peer',
            sentAtMs: raw.sentAtMs,
          } satisfies PeerWirePacket);
          return;
        }

        if (raw.type === 'pong') {
          const startedAt = pingSentAtRef.current.get(remotePeerId);
          if (startedAt !== undefined) {
            const rtt = Math.max(1, Math.round(performance.now() - startedAt));
            upsertConnection(remotePeerId, { latencyMs: rtt });
          }
          return;
        }

        if (raw.type === 'wb-add' || raw.type === 'wb-remove' || raw.type === 'wb-clear') {
          whiteboardCallbackRef.current?.(raw, remotePeerId);
          return;
        }

        if (raw.type === 'caption' && typeof raw.text === 'string') {
          const safeText = clampString(raw.text, 500);
          if (!safeText) return;
          const segment: CaptionSegment = {
            id: raw.id,
            speakerPeerId: remotePeerId,
            speakerName: raw.senderName || resolvePeerMeta(remotePeerId).name,
            text: safeText,
            timestampMs: raw.sentAtMs || Date.now(),
            isFinal: raw.captionFinal !== false,
          };
          if (segment.isFinal) {
            setInterimCaption(null);
            pushFinalCaption(segment);
          } else {
            setInterimCaption(segment);
          }
          return;
        }

        if (raw.type === 'meeting-signal' && raw.signal) {
          if (raw.signal === 'hand-raise') {
            upsertRemoteParticipant(remotePeerId, { handRaised: true });
          } else if (raw.signal === 'hand-lower') {
            upsertRemoteParticipant(remotePeerId, { handRaised: false });
          } else if (raw.signal === 'screen-start') {
            upsertRemoteParticipant(remotePeerId, { screenSharing: true });
            upsertConnection(remotePeerId, { screenSharing: true });
          } else if (raw.signal === 'screen-stop') {
            upsertRemoteParticipant(remotePeerId, { screenSharing: false });
            upsertConnection(remotePeerId, { screenSharing: false });
          } else if (raw.signal === 'audio-mute') {
            upsertRemoteParticipant(remotePeerId, { audioMuted: true });
          } else if (raw.signal === 'audio-unmute') {
            upsertRemoteParticipant(remotePeerId, { audioMuted: false });
          } else if (raw.signal === 'video-off') {
            upsertRemoteParticipant(remotePeerId, { videoMuted: true });
          } else if (raw.signal === 'video-on') {
            upsertRemoteParticipant(remotePeerId, { videoMuted: false });
          } else if (raw.signal === 'reaction' && raw.reactionEmoji) {
            pushReaction(raw.senderName || remotePeerId, raw.reactionEmoji);
          }
          return;
        }

        if (raw.type === 'text' && typeof raw.text === 'string') {
          const safeText = clampString(raw.text, FIELD_LIMITS.messageTextMax);
          if (!safeText) return;
          const msg: ChatMessage = {
            id: raw.id,
            ownerId: me?.uid || 'local',
            peerId: remotePeerId,
            sender: 'peer',
            senderName: raw.senderName || remotePeerId,
            kind: 'text',
            text: safeText,
            fileName: '',
            fileSize: 0,
            mimeType: '',
            timestampMs: raw.sentAtMs || Date.now(),
          };
          appendMessage(remotePeerId, msg);
          if (activeCallPeerIdRef.current && activeCallPeerIdRef.current !== remotePeerId) {
            appendMessage(activeCallPeerIdRef.current, msg);
          }
          persistCallbackRef.current?.(msg);
          setConnections((prev) =>
            prev.map((c) =>
              c.peerId === remotePeerId
                ? { ...c, bytesTransferred: c.bytesTransferred + safeText.length }
                : c
            )
          );
          return;
        }

        if (raw.type === 'file' && raw.fileName && raw.fileData) {
          const buffer =
            raw.fileData instanceof ArrayBuffer
              ? raw.fileData
              : new Uint8Array(raw.fileData).buffer;
          const size = raw.fileSize || buffer.byteLength;
          if (size <= 0 || size > MAX_PEER_FILE_BYTES || buffer.byteLength > MAX_PEER_FILE_BYTES) {
            notifyCallbackRef.current?.(
              'error',
              `Rejected incoming file exceeding ${formatBytes(MAX_PEER_FILE_BYTES)} transfer cap.`
            );
            return;
          }
          const safeFileName = sanitizeFileName(raw.fileName);
          const mimeType =
            clampString(raw.mimeType || 'application/octet-stream', FIELD_LIMITS.mimeTypeMax) ||
            'application/octet-stream';
          const blob = new Blob([buffer], { type: mimeType });
          const objectUrl = URL.createObjectURL(blob);
          blobUrlsRef.current.add(objectUrl);
          const isImg = isImageMimeType(mimeType);

          const msg: ChatMessage = {
            id: raw.id,
            ownerId: me?.uid || 'local',
            peerId: remotePeerId,
            sender: 'peer',
            senderName: raw.senderName || remotePeerId,
            kind: isImg ? 'image' : 'file',
            text: isImg ? `Shared image ${safeFileName}` : `Shared file ${safeFileName}`,
            fileName: safeFileName,
            fileSize: size,
            mimeType,
            previewUrl: isImg ? objectUrl : undefined,
            downloadUrl: objectUrl,
            timestampMs: raw.sentAtMs || Date.now(),
            transferProgress: 100,
          };
          appendMessage(remotePeerId, msg);
          if (activeCallPeerIdRef.current && activeCallPeerIdRef.current !== remotePeerId) {
            appendMessage(activeCallPeerIdRef.current, msg);
          }
          persistCallbackRef.current?.(msg);
          setConnections((prev) =>
            prev.map((c) =>
              c.peerId === remotePeerId
                ? { ...c, bytesTransferred: c.bytesTransferred + size }
                : c
            )
          );
        }
      });

      conn.on('close', () => {
        dataConnsRef.current.delete(remotePeerId);
        upsertConnection(remotePeerId, {
          state: 'disconnected',
          dataChannelOpen: false,
        });
      });

      conn.on('error', () => {
        upsertConnection(remotePeerId, {
          state: 'error',
          dataChannelOpen: false,
        });
      });
    },
    [
      appendMessage,
      dialPeerForMesh,
      pushFinalCaption,
      pushReaction,
      resolvePeerMeta,
      upsertConnection,
      upsertRemoteParticipant,
    ]
  );

  wireDataConnectionRef.current = wireDataConnection;

  const acquireLocalMedia = useCallback(
    async (
      video: boolean,
      audio: boolean,
      deviceOverrides?: { audioDeviceId?: string; videoDeviceId?: string }
    ) => {
      setMediaNotice(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaNotice('Browser media capture is unavailable here; using fallback preview.');
        return createFallbackPreviewStream();
      }
      try {
        const videoConstraint: boolean | MediaTrackConstraints = video
          ? deviceOverrides?.videoDeviceId
            ? { deviceId: { exact: deviceOverrides.videoDeviceId } }
            : true
          : false;
        const audioConstraint: boolean | MediaTrackConstraints = audio
          ? deviceOverrides?.audioDeviceId
            ? { deviceId: { exact: deviceOverrides.audioDeviceId } }
            : true
          : false;

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraint,
          audio: audioConstraint,
        });
        const vTrack = stream.getVideoTracks()[0];
        const aTrack = stream.getAudioTracks()[0];
        if (vTrack?.getSettings().deviceId) {
          setSelectedVideoDeviceId(vTrack.getSettings().deviceId!);
        }
        if (aTrack?.getSettings().deviceId) {
          setSelectedAudioDeviceId(aTrack.getSettings().deviceId!);
        }
        void refreshMediaDevices();
        return stream;
      } catch {
        setMediaNotice('Camera or microphone permission unavailable; using fallback preview.');
        return createFallbackPreviewStream();
      }
    },
    [refreshMediaDevices]
  );

  // Initialize PeerJS client when profile.peerId is available
  useEffect(() => {
    if (!profile?.peerId) {
      setSignalingState('idle');
      setActivePeerId('');
      return;
    }

    const desiredId = sanitizePeerId(profile.peerId);
    if (!desiredId) return;

    let disposed = false;
    reconnectAttemptsRef.current = 0;
    setSignalingState('connecting');
    setSignalingError(null);

    let peer: Peer | null = null;
    try {
      peer = new Peer(desiredId, { debug: 0 });
    } catch (err) {
      setSignalingState('offline');
      setSignalingError(err instanceof Error ? err.message : 'Unable to start PeerJS client');
      return;
    }

    peerRef.current = peer;

    const handleIncomingMediaCall = async (call: MediaConnection) => {
      // If user is already inside an active meeting, admit unlimited additional peers automatically into the mesh
      if (activeCallPeerIdRef.current && localStreamRef.current) {
        const stream = localStreamRef.current;
        call.answer(stream);
        wireMediaCallEvents(call);
        if (!dataConnsRef.current.get(call.peer)?.open && peer && !peer.destroyed) {
          const dc = peer.connect(call.peer, { reliable: true });
          wireDataConnection(dc);
        }
        notifyCallbackRef.current?.('info', `${resolvePeerMeta(call.peer).name} joined the meeting.`);
        return;
      }

      pendingIncomingCallRef.current = call;
      const meta = resolvePeerMeta(call.peer);
      setIncomingCall({
        callerPeerId: call.peer,
        callerName: meta.name,
        hasVideo: true,
        receivedAtMs: Date.now(),
      });
    };

    peer.on('open', (id) => {
      reconnectAttemptsRef.current = 0;
      setActivePeerId(id);
      setSignalingState('ready');
      setSignalingError(null);
    });

    peer.on('connection', (conn) => {
      wireDataConnection(conn);
    });

    peer.on('call', (call) => {
      void handleIncomingMediaCall(call);
    });

    peer.on('error', (err: { type?: string; message?: string }) => {
      if (err.type === 'unavailable-id') {
        const fallbackId = generateFourDigitPeerId();
        setSignalingError(`Peer code "${desiredId}" was active elsewhere; listening as "${fallbackId}".`);
        peer?.destroy();
        const retryPeer = new Peer(fallbackId, { debug: 0 });
        peerRef.current = retryPeer;
        retryPeer.on('open', (id) => {
          reconnectAttemptsRef.current = 0;
          setActivePeerId(id);
          setSignalingState('ready');
        });
        retryPeer.on('connection', (conn) => wireDataConnection(conn));
        retryPeer.on('call', (call) => {
          void handleIncomingMediaCall(call);
        });
        retryPeer.on('error', () => {
          setSignalingState('offline');
        });
        return;
      }

      if (err.type === 'peer-unavailable') {
        const msg = err.message || 'Remote peer is currently offline.';
        setSignalingError(msg);
        notifyCallbackRef.current?.('error', msg);
        return;
      }

      if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
        setSignalingState('offline');
        setSignalingError('PeerJS signaling server unreachable. Check your network connection.');
      }
    });

    peer.on('disconnected', () => {
      if (disposed) return;
      setSignalingState('offline');
      if (reconnectAttemptsRef.current < 3 && peer && !peer.destroyed) {
        const attempt = reconnectAttemptsRef.current;
        reconnectAttemptsRef.current += 1;
        const delayMs = Math.min(8000, 1500 * 2 ** attempt);
        reconnectTimerRef.current = window.setTimeout(() => {
          if (!disposed && peer && !peer.destroyed && peer.disconnected) {
            try {
              setSignalingState('connecting');
              peer.reconnect();
            } catch {
              setSignalingState('offline');
            }
          }
        }, delayMs);
      }
    });

    const activeMediaCalls = mediaCallsRef.current;

    return () => {
      disposed = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      dataConnsRef.current.forEach((c) => c.close());
      dataConnsRef.current.clear();
      activeMediaCalls.forEach((c) => c.close());
      activeMediaCalls.clear();
      peer?.destroy();
      peerRef.current = null;
    };
  }, [profile?.peerId, reconnectNonce, resolvePeerMeta, wireDataConnection, wireMediaCallEvents]);

  // Live Captions via Web Speech API
  useEffect(() => {
    if (!captionsEnabled || !activeCallPeerId || audioMuted) {
      if (speechRecRef.current) {
        try {
          speechRecRef.current.onend = null;
          speechRecRef.current.stop();
        } catch {
          // Ignore stop error
        }
        speechRecRef.current = null;
      }
      setInterimCaption(null);
      return;
    }

    const Recognition = getSpeechRecognitionCtor();
    if (!Recognition) {
      setCaptionsError(
        'Speech recognition is unavailable in this browser. You can still see peer captions and add manual notes.'
      );
      return;
    }

    let cancelled = false;
    setCaptionsError(null);

    const startRecognition = () => {
      if (cancelled || !captionsEnabledRef.current || !activeCallPeerIdRef.current || audioMutedRef.current) {
        return;
      }
      try {
        const rec = new Recognition();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = captionLanguage || 'en-US';

        rec.onresult = (event) => {
          const me = profileRef.current;
          const selfId = activePeerId || me?.peerId || 'self';
          const selfDisplay = me?.displayName || 'You';
          let interimBuf = '';

          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            const result = event.results[i];
            const transcript = result[0]?.transcript?.trim() || '';
            if (!transcript) continue;

            if (result.isFinal) {
              const seg: CaptionSegment = {
                id: `cap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                speakerPeerId: selfId,
                speakerName: selfDisplay,
                text: clampString(transcript, 500),
                timestampMs: Date.now(),
                isFinal: true,
              };
              setInterimCaption(null);
              pushFinalCaption(seg);
              broadcastToCallPeers({
                type: 'caption',
                id: seg.id,
                senderPeerId: selfId,
                senderName: selfDisplay,
                sentAtMs: seg.timestampMs,
                text: seg.text,
                captionFinal: true,
              });
            } else {
              interimBuf = `${interimBuf} ${transcript}`.trim();
            }
          }

          if (interimBuf) {
            const now = Date.now();
            const seg: CaptionSegment = {
              id: `cap_interim_${selfId}`,
              speakerPeerId: selfId,
              speakerName: selfDisplay,
              text: clampString(interimBuf, 500),
              timestampMs: now,
              isFinal: false,
            };
            setInterimCaption(seg);
            if (now - lastInterimSentAtRef.current > 450) {
              lastInterimSentAtRef.current = now;
              broadcastToCallPeers({
                type: 'caption',
                id: seg.id,
                senderPeerId: selfId,
                senderName: selfDisplay,
                sentAtMs: now,
                text: seg.text,
                captionFinal: false,
              });
            }
          }
        };

        rec.onerror = (ev) => {
          if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
            setCaptionsError('Microphone access is needed for live speech captions.');
            setCaptionsEnabled(false);
          }
        };

        rec.onend = () => {
          if (!cancelled && captionsEnabledRef.current && activeCallPeerIdRef.current && !audioMutedRef.current) {
            window.setTimeout(startRecognition, 250);
          }
        };

        rec.start();
        speechRecRef.current = rec;
      } catch {
        setCaptionsError('Unable to start live speech recognition.');
      }
    };

    startRecognition();

    return () => {
      cancelled = true;
      if (speechRecRef.current) {
        try {
          speechRecRef.current.onend = null;
          speechRecRef.current.stop();
        } catch {
          // Ignore stop errors
        }
        speechRecRef.current = null;
      }
    };
  }, [activeCallPeerId, activePeerId, audioMuted, broadcastToCallPeers, captionLanguage, captionsEnabled, pushFinalCaption]);

  const reconnectSignaling = useCallback(() => {
    const peer = peerRef.current;
    reconnectAttemptsRef.current = 0;
    if (peer && !peer.destroyed && peer.disconnected) {
      setSignalingState('connecting');
      setSignalingError(null);
      try {
        peer.reconnect();
        return;
      } catch {
        // Fall through
      }
    }
    setReconnectNonce((n) => n + 1);
  }, []);

  const connectToPeer = useCallback(
    (rawPeerId: string, meta?: { name?: string; role?: string }) => {
      const peerId = sanitizePeerId(rawPeerId);
      if (!peerId) return;

      const peer = peerRef.current;
      if (!peer || peer.destroyed || signalingState === 'offline') {
        upsertConnection(peerId, {
          name: meta?.name,
          role: meta?.role,
          state: 'error',
          dataChannelOpen: false,
        });
        return;
      }

      const existing = dataConnsRef.current.get(peerId);
      if (existing && existing.open) {
        upsertConnection(peerId, { state: 'connected', dataChannelOpen: true });
        return;
      }

      const conn = peer.connect(peerId, { reliable: true });
      wireDataConnection(conn, meta);
    },
    [signalingState, upsertConnection, wireDataConnection]
  );

  const disconnectPeer = useCallback((peerId: string) => {
    const conn = dataConnsRef.current.get(peerId);
    if (conn) {
      conn.close();
      dataConnsRef.current.delete(peerId);
    }
    setConnections((prev) =>
      prev.map((c) =>
        c.peerId === peerId
          ? { ...c, state: 'disconnected', dataChannelOpen: false, mediaActive: false }
          : c
      )
    );
  }, []);

  const pingPeer = useCallback(
    (peerId: string) => {
      const conn = dataConnsRef.current.get(peerId);
      if (conn && conn.open) {
        pingSentAtRef.current.set(peerId, performance.now());
        conn.send({
          type: 'ping',
          id: `ping_${Date.now()}`,
          senderPeerId: activePeerId || profileRef.current?.peerId || 'self',
          senderName: profileRef.current?.displayName || 'Me',
          sentAtMs: Date.now(),
        } satisfies PeerWirePacket);
      }
    },
    [activePeerId]
  );

  const sendTextMessage = useCallback(
    (peerId: string, text: string) => {
      const trimmed = clampString(text, FIELD_LIMITS.messageTextMax);
      if (!trimmed) return;
      const me = profileRef.current;
      const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const msg: ChatMessage = {
        id: msgId,
        ownerId: me?.uid || 'local',
        peerId,
        sender: 'self',
        senderName: me?.displayName || 'You',
        kind: 'text',
        text: trimmed,
        fileName: '',
        fileSize: 0,
        mimeType: '',
        timestampMs: Date.now(),
      };

      appendMessage(peerId, msg);
      persistCallbackRef.current?.(msg);

      const conn = dataConnsRef.current.get(peerId);
      if (conn && conn.open) {
        conn.send({
          type: 'text',
          id: msgId,
          senderPeerId: activePeerId || me?.peerId || 'self',
          senderName: me?.displayName || 'Peer',
          sentAtMs: msg.timestampMs,
          text: trimmed,
        } satisfies PeerWirePacket);
      } else {
        notifyCallbackRef.current?.(
          'info',
          `Saved message locally. Connect to peer ${peerId} to deliver live.`
        );
      }

      setConnections((prev) =>
        prev.map((c) =>
          c.peerId === peerId
            ? { ...c, bytesTransferred: c.bytesTransferred + trimmed.length }
            : c
        )
      );
    },
    [activePeerId, appendMessage]
  );

  const sendMeetingChatMessage = useCallback(
    (roomId: string, text: string) => {
      const trimmed = clampString(text, FIELD_LIMITS.messageTextMax);
      if (!trimmed) return;
      const me = profileRef.current;
      const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const msg: ChatMessage = {
        id: msgId,
        ownerId: me?.uid || 'local',
        peerId: roomId,
        sender: 'self',
        senderName: me?.displayName || 'You',
        kind: 'text',
        text: trimmed,
        fileName: '',
        fileSize: 0,
        mimeType: '',
        timestampMs: Date.now(),
      };

      appendMessage(roomId, msg);
      persistCallbackRef.current?.(msg);
      broadcastToCallPeers({
        type: 'text',
        id: msgId,
        senderPeerId: activePeerId || me?.peerId || 'self',
        senderName: me?.displayName || 'Peer',
        sentAtMs: msg.timestampMs,
        text: trimmed,
      });
    },
    [activePeerId, appendMessage, broadcastToCallPeers]
  );

  const sendFileMessage = useCallback(
    async (peerId: string, file: File) => {
      if (file.size > MAX_PEER_FILE_BYTES) {
        notifyCallbackRef.current?.(
          'error',
          `"${file.name}" is too large (${formatBytes(file.size)}). Max peer transfer size is ${formatBytes(MAX_PEER_FILE_BYTES)}.`
        );
        return;
      }

      const me = profileRef.current;
      const buffer = await file.arrayBuffer();
      const safeFileName = sanitizeFileName(file.name);
      const mimeType =
        clampString(file.type || 'application/octet-stream', FIELD_LIMITS.mimeTypeMax) ||
        'application/octet-stream';
      const isImg = isImageMimeType(mimeType);
      const blob = new Blob([buffer], { type: mimeType });
      const objectUrl = URL.createObjectURL(blob);
      blobUrlsRef.current.add(objectUrl);
      const msgId = `file_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

      const msg: ChatMessage = {
        id: msgId,
        ownerId: me?.uid || 'local',
        peerId,
        sender: 'self',
        senderName: me?.displayName || 'You',
        kind: isImg ? 'image' : 'file',
        text: isImg ? `Shared image ${safeFileName}` : `Shared file ${safeFileName}`,
        fileName: safeFileName,
        fileSize: file.size,
        mimeType,
        previewUrl: isImg ? objectUrl : undefined,
        downloadUrl: objectUrl,
        timestampMs: Date.now(),
        transferProgress: 100,
      };

      appendMessage(peerId, msg);
      persistCallbackRef.current?.(msg);

      const conn = dataConnsRef.current.get(peerId);
      if (conn && conn.open) {
        conn.send({
          type: 'file',
          id: msgId,
          senderPeerId: activePeerId || me?.peerId || 'self',
          senderName: me?.displayName || 'Peer',
          sentAtMs: msg.timestampMs,
          fileName: safeFileName,
          fileSize: file.size,
          mimeType,
          fileData: buffer,
        } satisfies PeerWirePacket);
      } else {
        notifyCallbackRef.current?.(
          'info',
          `Added ${safeFileName} locally. Connect to peer ${peerId} to transfer.`
        );
      }

      setConnections((prev) =>
        prev.map((c) =>
          c.peerId === peerId
            ? { ...c, bytesTransferred: c.bytesTransferred + file.size }
            : c
        )
      );
    },
    [activePeerId, appendMessage]
  );

  const sendMeetingFileMessage = useCallback(
    async (roomId: string, file: File) => {
      if (file.size > MAX_PEER_FILE_BYTES) {
        notifyCallbackRef.current?.(
          'error',
          `"${file.name}" is too large (${formatBytes(file.size)}). Max peer transfer size is ${formatBytes(MAX_PEER_FILE_BYTES)}.`
        );
        return;
      }

      const me = profileRef.current;
      const buffer = await file.arrayBuffer();
      const safeFileName = sanitizeFileName(file.name);
      const mimeType =
        clampString(file.type || 'application/octet-stream', FIELD_LIMITS.mimeTypeMax) ||
        'application/octet-stream';
      const isImg = isImageMimeType(mimeType);
      const blob = new Blob([buffer], { type: mimeType });
      const objectUrl = URL.createObjectURL(blob);
      blobUrlsRef.current.add(objectUrl);
      const msgId = `file_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

      const msg: ChatMessage = {
        id: msgId,
        ownerId: me?.uid || 'local',
        peerId: roomId,
        sender: 'self',
        senderName: me?.displayName || 'You',
        kind: isImg ? 'image' : 'file',
        text: isImg ? `Shared image ${safeFileName}` : `Shared file ${safeFileName}`,
        fileName: safeFileName,
        fileSize: file.size,
        mimeType,
        previewUrl: isImg ? objectUrl : undefined,
        downloadUrl: objectUrl,
        timestampMs: Date.now(),
        transferProgress: 100,
      };

      appendMessage(roomId, msg);
      persistCallbackRef.current?.(msg);
      broadcastToCallPeers({
        type: 'file',
        id: msgId,
        senderPeerId: activePeerId || me?.peerId || 'self',
        senderName: me?.displayName || 'Peer',
        sentAtMs: msg.timestampMs,
        fileName: safeFileName,
        fileSize: file.size,
        mimeType,
        fileData: buffer,
      });
    },
    [activePeerId, appendMessage, broadcastToCallPeers]
  );

  const broadcastWhiteboardPacket = useCallback(
    (
      payload: Omit<PeerWirePacket, 'id' | 'senderPeerId' | 'senderName' | 'sentAtMs'>,
      targetPeerId?: string
    ): number => {
      const me = profileRef.current;
      const packet: PeerWirePacket = {
        ...payload,
        id: `wb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderPeerId: activePeerId || me?.peerId || 'self',
        senderName: me?.displayName || 'Peer',
        sentAtMs: Date.now(),
      };

      let sent = 0;
      if (targetPeerId) {
        const conn = dataConnsRef.current.get(targetPeerId);
        if (conn && conn.open) {
          conn.send(packet);
          sent = 1;
        }
        return sent;
      }

      dataConnsRef.current.forEach((conn) => {
        if (conn.open) {
          conn.send(packet);
          sent += 1;
        }
      });
      return sent;
    },
    [activePeerId]
  );

  const sendMeetingSignal = useCallback(
    (signal: MeetingSignalKind, reactionEmoji?: string) => {
      const me = profileRef.current;
      broadcastToCallPeers({
        type: 'meeting-signal',
        id: `sig_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderPeerId: activePeerId || me?.peerId || 'self',
        senderName: me?.displayName || 'Peer',
        sentAtMs: Date.now(),
        signal,
        reactionEmoji,
      });
    },
    [activePeerId, broadcastToCallPeers]
  );

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
  }, []);

  const stopScreenShareInternal = useCallback(async () => {
    screenTrackRef.current?.stop();
    screenTrackRef.current = null;
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setScreenStream(null);
    setScreenSharing(false);

    const camTrack = localStreamRef.current?.getVideoTracks()[0] || null;
    if (camTrack) {
      for (const call of mediaCallsRef.current.values()) {
        const pc = (call as unknown as { peerConnection?: RTCPeerConnection })?.peerConnection;
        if (pc) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video' || s.track === null);
          if (sender) {
            try {
              await sender.replaceTrack(camTrack);
            } catch {
              // Ignore closed pc
            }
          }
        }
      }
    }

    if (activeCallPeerIdRef.current) {
      sendMeetingSignal('screen-stop');
    }
  }, [sendMeetingSignal]);

  const endCall = useCallback(() => {
    stopRecording();
    mediaCallsRef.current.forEach((call) => call.close());
    mediaCallsRef.current.clear();
    screenTrackRef.current?.stop();
    screenTrackRef.current = null;
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    setLocalStream(null);
    setRemoteParticipants([]);
    setScreenStream(null);
    setScreenSharing(false);
    setHandRaised(false);
    setAudioMuted(false);
    setVideoMuted(false);
    setInterimCaption(null);
    setActiveCallPeerId(null);

    setConnections((prev) =>
      prev.map((c) => ({ ...c, mediaActive: false, screenSharing: false }))
    );
  }, [stopRecording]);

  const toggleScreenShare = useCallback(async () => {
    if (screenSharing) {
      await stopScreenShareInternal();
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMediaNotice('Screen sharing is not supported in this browser context.');
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;

      screenStreamRef.current = displayStream;
      screenTrackRef.current = screenTrack;
      setScreenStream(displayStream);
      setScreenSharing(true);
      setMediaNotice(null);

      if (activeCallPeerIdRef.current) {
        sendMeetingSignal('screen-start');
      }

      for (const call of mediaCallsRef.current.values()) {
        const pc = (call as unknown as { peerConnection?: RTCPeerConnection })?.peerConnection;
        if (pc) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
          if (sender) {
            try {
              await sender.replaceTrack(screenTrack);
            } catch {
              // Ignore closed pc
            }
          }
        }
      }

      screenTrack.onended = () => {
        void stopScreenShareInternal();
      };
    } catch {
      setMediaNotice('Screen sharing was cancelled or blocked.');
    }
  }, [screenSharing, sendMeetingSignal, stopScreenShareInternal]);

  const startInstantMeeting = useCallback(
    async (options?: { video?: boolean; audio?: boolean; shareScreen?: boolean }) => {
      const roomCode = activePeerId || profileRef.current?.peerId || generateFourDigitPeerId();
      const wantVideo = options?.video ?? true;
      const wantAudio = options?.audio ?? true;
      const stream = await acquireLocalMedia(wantVideo, wantAudio);

      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = stream;
      setLocalStream(stream);
      setActiveCallPeerId(roomCode);
      setAudioMuted(!wantAudio);
      setVideoMuted(!wantVideo);
      setHandRaised(false);

      if (options?.shareScreen) {
        await toggleScreenShare();
      }
    },
    [acquireLocalMedia, activePeerId, toggleScreenShare]
  );

  const invitePeerToActiveCall = useCallback(
    async (rawPeerId: string) => {
      const peerId = sanitizePeerId(rawPeerId);
      const selfId = activePeerId || profileRef.current?.peerId;
      if (!peerId || peerId === selfId) return;

      const peer = peerRef.current;
      const stream = localStreamRef.current;
      if (!peer || peer.destroyed || !stream) return;

      upsertConnection(peerId, { state: 'connecting', mediaActive: true });
      upsertRemoteParticipant(peerId, {});

      if (!dataConnsRef.current.get(peerId)?.open) {
        const dc = peer.connect(peerId, { reliable: true });
        wireDataConnection(dc);
      }
      if (!mediaCallsRef.current.has(peerId)) {
        try {
          const call = peer.call(peerId, stream);
          wireMediaCallEvents(call);
        } catch {
          setMediaNotice(`Unable to place WebRTC media call to ${peerId}.`);
        }
      }
    },
    [activePeerId, upsertConnection, upsertRemoteParticipant, wireDataConnection, wireMediaCallEvents]
  );

  const startVideoCall = useCallback(
    async (rawPeerId: string, options?: { video?: boolean; audio?: boolean }) => {
      const peerId = sanitizePeerId(rawPeerId);
      if (!peerId) return;

      if (activeCallPeerIdRef.current && localStreamRef.current) {
        await invitePeerToActiveCall(peerId);
        return;
      }

      const wantVideo = options?.video ?? true;
      const wantAudio = options?.audio ?? true;
      const stream = await acquireLocalMedia(wantVideo, wantAudio);

      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = stream;
      setLocalStream(stream);
      setActiveCallPeerId(peerId);
      setAudioMuted(!wantAudio);
      setVideoMuted(!wantVideo);
      setHandRaised(false);

      await invitePeerToActiveCall(peerId);
    },
    [acquireLocalMedia, invitePeerToActiveCall]
  );

  const answerIncomingCall = useCallback(async () => {
    const call = pendingIncomingCallRef.current;
    if (!call) return;
    pendingIncomingCallRef.current = null;
    setIncomingCall(null);

    const stream = localStreamRef.current || (await acquireLocalMedia(true, true));
    localStreamRef.current = stream;
    setLocalStream(stream);
    if (!activeCallPeerIdRef.current) {
      setActiveCallPeerId(call.peer);
    }

    call.answer(stream);
    wireMediaCallEvents(call);
    if (!dataConnsRef.current.get(call.peer)?.open && peerRef.current && !peerRef.current.destroyed) {
      const dc = peerRef.current.connect(call.peer, { reliable: true });
      wireDataConnection(dc);
    }
  }, [acquireLocalMedia, wireDataConnection, wireMediaCallEvents]);

  const declineIncomingCall = useCallback(() => {
    pendingIncomingCallRef.current?.close();
    pendingIncomingCallRef.current = null;
    setIncomingCall(null);
  }, []);

  const toggleAudio = useCallback(() => {
    const stream = localStreamRef.current;
    const nextMuted = !audioMuted;
    if (stream) {
      stream.getAudioTracks().forEach((track) => {
        track.enabled = !nextMuted;
      });
    }
    setAudioMuted(nextMuted);
    if (activeCallPeerIdRef.current) {
      sendMeetingSignal(nextMuted ? 'audio-mute' : 'audio-unmute');
    }
  }, [audioMuted, sendMeetingSignal]);

  const toggleVideo = useCallback(() => {
    const stream = localStreamRef.current;
    const nextMuted = !videoMuted;
    if (stream) {
      stream.getVideoTracks().forEach((track) => {
        track.enabled = !nextMuted;
      });
    }
    setVideoMuted(nextMuted);
    if (activeCallPeerIdRef.current) {
      sendMeetingSignal(nextMuted ? 'video-off' : 'video-on');
    }
  }, [sendMeetingSignal, videoMuted]);

  const switchAudioDevice = useCallback(
    async (deviceId: string) => {
      if (!navigator.mediaDevices?.getUserMedia) return;
      try {
        const nextStream = await navigator.mediaDevices.getUserMedia({
          audio: { deviceId: { exact: deviceId } },
        });
        const newAudioTrack = nextStream.getAudioTracks()[0];
        if (!newAudioTrack) return;
        newAudioTrack.enabled = !audioMuted;

        const current = localStreamRef.current;
        if (current) {
          current.getAudioTracks().forEach((t) => {
            t.stop();
            current.removeTrack(t);
          });
          current.addTrack(newAudioTrack);
        }
        for (const call of mediaCallsRef.current.values()) {
          const pc = (call as unknown as { peerConnection?: RTCPeerConnection })?.peerConnection;
          if (pc) {
            const sender = pc.getSenders().find((s) => s.track?.kind === 'audio');
            if (sender) await sender.replaceTrack(newAudioTrack);
          }
        }
        setSelectedAudioDeviceId(deviceId);
      } catch {
        setMediaNotice('Unable to switch microphone.');
      }
    },
    [audioMuted]
  );

  const switchVideoDevice = useCallback(
    async (deviceId: string) => {
      if (!navigator.mediaDevices?.getUserMedia) return;
      try {
        const nextStream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: deviceId } },
        });
        const newVideoTrack = nextStream.getVideoTracks()[0];
        if (!newVideoTrack) return;
        newVideoTrack.enabled = !videoMuted;

        const current = localStreamRef.current;
        if (current) {
          current.getVideoTracks().forEach((t) => {
            t.stop();
            current.removeTrack(t);
          });
          current.addTrack(newVideoTrack);
          setLocalStream(new MediaStream(current.getTracks()));
        }
        if (!screenSharing) {
          for (const call of mediaCallsRef.current.values()) {
            const pc = (call as unknown as { peerConnection?: RTCPeerConnection })?.peerConnection;
            if (pc) {
              const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
              if (sender) await sender.replaceTrack(newVideoTrack);
            }
          }
        }
        setSelectedVideoDeviceId(deviceId);
      } catch {
        setMediaNotice('Unable to switch camera.');
      }
    },
    [screenSharing, videoMuted]
  );

  const toggleHandRaise = useCallback(() => {
    const next = !handRaised;
    setHandRaised(next);
    sendMeetingSignal(next ? 'hand-raise' : 'hand-lower');
  }, [handRaised, sendMeetingSignal]);

  const sendReaction = useCallback(
    (emoji: string) => {
      const me = profileRef.current;
      pushReaction(me?.displayName || 'You', emoji);
      sendMeetingSignal('reaction', emoji);
    },
    [pushReaction, sendMeetingSignal]
  );

  const toggleCaptions = useCallback(() => {
    setCaptionsEnabled((prev) => !prev);
  }, []);

  const addManualNoteSegment = useCallback(
    (rawText: string) => {
      const text = clampString(rawText, 500);
      if (!text) return;
      const me = profileRef.current;
      const selfId = activePeerId || me?.peerId || 'self';
      const selfDisplay = me?.displayName || 'You';
      const seg: CaptionSegment = {
        id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        speakerPeerId: selfId,
        speakerName: selfDisplay,
        text,
        timestampMs: Date.now(),
        isFinal: true,
      };
      pushFinalCaption(seg);
      if (activeCallPeerIdRef.current) {
        broadcastToCallPeers({
          type: 'caption',
          id: seg.id,
          senderPeerId: selfId,
          senderName: selfDisplay,
          sentAtMs: seg.timestampMs,
          text: seg.text,
          captionFinal: true,
        });
      }
    },
    [activePeerId, broadcastToCallPeers, pushFinalCaption]
  );

  const clearCaptions = useCallback(() => {
    setCaptions([]);
    setInterimCaption(null);
  }, []);

  const firstRemoteStream = remoteParticipants.find((p) => p.stream)?.stream || null;
  const anyRemoteScreenSharing = remoteParticipants.some((p) => p.screenSharing);
  const anyRemoteHandRaised = remoteParticipants.some((p) => p.handRaised);

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording();
      return;
    }

    const sourceStream = screenStreamRef.current || firstRemoteStream || localStreamRef.current;
    if (!sourceStream || typeof MediaRecorder === 'undefined') {
      setMediaNotice('Meeting recording is unavailable in this browser.');
      return;
    }

    try {
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(sourceStream, { mimeType });
      recordingChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordingChunksRef.current.push(ev.data);
        }
      };
      recorder.onstop = () => {
        if (recordingChunksRef.current.length === 0) return;
        const blob = new Blob(recordingChunksRef.current, { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `quorum-meeting-${activeCallPeerId || 'session'}-${Date.now()}.webm`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        recordingChunksRef.current = [];
      };
      recorder.start(1000);
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      setMediaNotice(null);
    } catch {
      setMediaNotice('Unable to start meeting recording for this stream.');
    }
  }, [activeCallPeerId, firstRemoteStream, isRecording, stopRecording]);

  return {
    signalingState,
    activePeerId: activePeerId || profile?.peerId || '',
    signalingError,
    connections,
    messagesByPeer,
    incomingCall,
    activeCallPeerId,
    localStream,
    remoteStream: firstRemoteStream,
    remoteParticipants,
    screenStream,
    audioMuted,
    videoMuted,
    screenSharing,
    remoteScreenSharing: anyRemoteScreenSharing,
    handRaised,
    remoteHandRaised: anyRemoteHandRaised,
    reactions,
    captionsEnabled,
    captionsSupported,
    captionLanguage,
    captionsError,
    captions,
    interimCaption,
    audioDevices,
    videoDevices,
    selectedAudioDeviceId,
    selectedVideoDeviceId,
    isRecording,
    mediaNotice,
    reconnectSignaling,
    hydrateMessages,
    connectToPeer,
    disconnectPeer,
    pingPeer,
    sendTextMessage,
    sendMeetingChatMessage,
    sendFileMessage,
    sendMeetingFileMessage,
    broadcastWhiteboardPacket,
    startInstantMeeting,
    startVideoCall,
    invitePeerToActiveCall,
    answerIncomingCall,
    declineIncomingCall,
    endCall,
    toggleAudio,
    toggleVideo,
    toggleScreenShare,
    switchAudioDevice,
    switchVideoDevice,
    toggleHandRaise,
    sendReaction,
    toggleRecording,
    toggleCaptions,
    setCaptionLanguage,
    addManualNoteSegment,
    clearCaptions,
  };
}
