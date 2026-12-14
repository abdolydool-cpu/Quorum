import { useCallback, useEffect, useRef, useState } from 'react';
import Peer, { type DataConnection, type MediaConnection } from 'peerjs';
import type {
  ActivePeerConnection,
  ChatMessage,
  IncomingCallAlert,
  PeerContact,
  UserProfile,
} from '../types/workspace';
import {
  generateFourDigitPeerId,
  isImageMimeType,
  isPeerWirePacket,
  type MeetingSignalKind,
  type PeerWirePacket,
} from '../utils/transfer';
import { sanitizePeerId } from '../utils/validation';

export interface MeetingReaction {
  id: string;
  senderName: string;
  emoji: string;
  createdAtMs: number;
}

interface UsePeerEngineParams {
  profile: UserProfile | null;
  contacts: PeerContact[];
  onPersistMessageMetadata?: (msg: ChatMessage) => void;
  onWhiteboardPacket?: (packet: PeerWirePacket, fromPeerId: string) => void;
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
  connectToPeer: (peerId: string, meta?: { name?: string; role?: string }) => void;
  disconnectPeer: (peerId: string) => void;
  pingPeer: (peerId: string) => void;
  sendTextMessage: (peerId: string, text: string) => void;
  sendFileMessage: (peerId: string, file: File) => Promise<void>;
  broadcastWhiteboardPacket: (
    payload: Omit<PeerWirePacket, 'id' | 'senderPeerId' | 'senderName' | 'sentAtMs'>,
    targetPeerId?: string
  ) => number;
  startInstantMeeting: (options?: { video?: boolean; audio?: boolean; shareScreen?: boolean }) => Promise<void>;
  startVideoCall: (peerId: string, options?: { video?: boolean; audio?: boolean }) => Promise<void>;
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
  onPersistMessageMetadata,
  onWhiteboardPacket,
}: UsePeerEngineParams): PeerEngineState {
  const [signalingState, setSignalingState] = useState<'idle' | 'connecting' | 'ready' | 'offline'>('idle');
  const [activePeerId, setActivePeerId] = useState<string>('');
  const [signalingError, setSignalingError] = useState<string | null>(null);
  const [connections, setConnections] = useState<ActivePeerConnection[]>([]);
  const [messagesByPeer, setMessagesByPeer] = useState<Record<string, ChatMessage[]>>({});
  const [incomingCall, setIncomingCall] = useState<IncomingCallAlert | null>(null);
  const [activeCallPeerId, setActiveCallPeerId] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [remoteScreenSharing, setRemoteScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [remoteHandRaised, setRemoteHandRaised] = useState(false);
  const [reactions, setReactions] = useState<MeetingReaction[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedAudioDeviceId, setSelectedAudioDeviceId] = useState('');
  const [selectedVideoDeviceId, setSelectedVideoDeviceId] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  const peerRef = useRef<Peer | null>(null);
  const dataConnsRef = useRef<Map<string, DataConnection>>(new Map());
  const mediaCallRef = useRef<MediaConnection | null>(null);
  const pendingIncomingCallRef = useRef<MediaConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenTrackRef = useRef<MediaStreamTrack | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const pingSentAtRef = useRef<Map<string, number>>(new Map());
  const contactsRef = useRef<PeerContact[]>(contacts);
  const profileRef = useRef<UserProfile | null>(profile);
  const persistCallbackRef = useRef(onPersistMessageMetadata);
  const whiteboardCallbackRef = useRef(onWhiteboardPacket);

  contactsRef.current = contacts;
  profileRef.current = profile;
  persistCallbackRef.current = onPersistMessageMetadata;
  whiteboardCallbackRef.current = onWhiteboardPacket;

  const pushReaction = useCallback((senderName: string, emoji: string) => {
    const id = `react_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const entry: MeetingReaction = { id, senderName, emoji, createdAtMs: Date.now() };
    setReactions((prev) => [...prev.slice(-8), entry]);
    window.setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== id));
    }, 3200);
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
          const hello: PeerWirePacket = {
            type: 'profile',
            id: `prof_${Date.now()}`,
            senderPeerId: me.peerId,
            senderName: me.displayName,
            role: me.role,
            sentAtMs: Date.now(),
          };
          conn.send(hello);
        }
        const pingSentAt = performance.now();
        pingSentAtRef.current.set(remotePeerId, pingSentAt);
        const pingPacket: PeerWirePacket = {
          type: 'ping',
          id: `ping_${Date.now()}`,
          senderPeerId: me?.peerId || remotePeerId,
          senderName: me?.displayName || 'Peer',
          sentAtMs: Date.now(),
        };
        conn.send(pingPacket);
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
          upsertConnection(remotePeerId, {
            name: raw.senderName || remotePeerId,
            role: raw.role || 'Connected Peer',
          });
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

        if (raw.type === 'meeting-signal' && raw.signal) {
          if (raw.signal === 'hand-raise') {
            setRemoteHandRaised(true);
          } else if (raw.signal === 'hand-lower') {
            setRemoteHandRaised(false);
          } else if (raw.signal === 'screen-start') {
            setRemoteScreenSharing(true);
            upsertConnection(remotePeerId, { screenSharing: true });
          } else if (raw.signal === 'screen-stop') {
            setRemoteScreenSharing(false);
            upsertConnection(remotePeerId, { screenSharing: false });
          } else if (raw.signal === 'reaction' && raw.reactionEmoji) {
            pushReaction(raw.senderName || remotePeerId, raw.reactionEmoji);
          }
          return;
        }

        if (raw.type === 'text' && typeof raw.text === 'string') {
          const msg: ChatMessage = {
            id: raw.id,
            ownerId: me?.uid || 'local',
            peerId: remotePeerId,
            sender: 'peer',
            senderName: raw.senderName || remotePeerId,
            kind: 'text',
            text: raw.text,
            fileName: '',
            fileSize: 0,
            mimeType: '',
            timestampMs: raw.sentAtMs || Date.now(),
          };
          appendMessage(remotePeerId, msg);
          persistCallbackRef.current?.(msg);
          setConnections((prev) =>
            prev.map((c) =>
              c.peerId === remotePeerId
                ? { ...c, bytesTransferred: c.bytesTransferred + raw.text!.length }
                : c
            )
          );
          return;
        }

        if (raw.type === 'file' && raw.fileName && raw.fileData) {
          const mimeType = raw.mimeType || 'application/octet-stream';
          const buffer =
            raw.fileData instanceof ArrayBuffer
              ? raw.fileData
              : new Uint8Array(raw.fileData).buffer;
          const blob = new Blob([buffer], { type: mimeType });
          const objectUrl = URL.createObjectURL(blob);
          const isImg = isImageMimeType(mimeType);
          const size = raw.fileSize || buffer.byteLength;

          const msg: ChatMessage = {
            id: raw.id,
            ownerId: me?.uid || 'local',
            peerId: remotePeerId,
            sender: 'peer',
            senderName: raw.senderName || remotePeerId,
            kind: isImg ? 'image' : 'file',
            text: isImg ? `Shared image ${raw.fileName}` : `Shared file ${raw.fileName}`,
            fileName: raw.fileName,
            fileSize: size,
            mimeType,
            previewUrl: isImg ? objectUrl : undefined,
            downloadUrl: objectUrl,
            timestampMs: raw.sentAtMs || Date.now(),
            transferProgress: 100,
          };
          appendMessage(remotePeerId, msg);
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
    [appendMessage, pushReaction, upsertConnection]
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

    peer.on('open', (id) => {
      setActivePeerId(id);
      setSignalingState('ready');
      setSignalingError(null);
    });

    peer.on('connection', (conn) => {
      wireDataConnection(conn);
    });

    peer.on('call', (call) => {
      pendingIncomingCallRef.current = call;
      const meta = resolvePeerMeta(call.peer);
      setIncomingCall({
        callerPeerId: call.peer,
        callerName: meta.name,
        hasVideo: true,
        receivedAtMs: Date.now(),
      });
    });

    peer.on('error', (err: { type?: string; message?: string }) => {
      if (err.type === 'unavailable-id') {
        const fallbackId = generateFourDigitPeerId();
        setSignalingError(`Peer code "${desiredId}" was active elsewhere; listening as "${fallbackId}".`);
        peer?.destroy();
        const retryPeer = new Peer(fallbackId, { debug: 0 });
        peerRef.current = retryPeer;
        retryPeer.on('open', (id) => {
          setActivePeerId(id);
          setSignalingState('ready');
        });
        retryPeer.on('connection', (conn) => wireDataConnection(conn));
        retryPeer.on('call', (call) => {
          pendingIncomingCallRef.current = call;
          const meta = resolvePeerMeta(call.peer);
          setIncomingCall({
            callerPeerId: call.peer,
            callerName: meta.name,
            hasVideo: true,
            receivedAtMs: Date.now(),
          });
        });
        retryPeer.on('error', () => {
          setSignalingState('offline');
        });
        return;
      }

      if (err.type === 'peer-unavailable') {
        setSignalingError(err.message || 'Remote peer is currently offline.');
        return;
      }

      if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
        setSignalingState('offline');
        setSignalingError('PeerJS signaling server unreachable. Check your network connection.');
      }
    });

    peer.on('disconnected', () => {
      setSignalingState('offline');
    });

    return () => {
      dataConnsRef.current.forEach((c) => c.close());
      dataConnsRef.current.clear();
      mediaCallRef.current?.close();
      peer?.destroy();
      peerRef.current = null;
    };
  }, [profile?.peerId, resolvePeerMeta, wireDataConnection]);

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
      const trimmed = text.trim();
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

  const sendFileMessage = useCallback(
    async (peerId: string, file: File) => {
      const me = profileRef.current;
      const buffer = await file.arrayBuffer();
      const mimeType = file.type || 'application/octet-stream';
      const isImg = isImageMimeType(mimeType);
      const blob = new Blob([buffer], { type: mimeType });
      const objectUrl = URL.createObjectURL(blob);
      const msgId = `file_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

      const msg: ChatMessage = {
        id: msgId,
        ownerId: me?.uid || 'local',
        peerId,
        sender: 'self',
        senderName: me?.displayName || 'You',
        kind: isImg ? 'image' : 'file',
        text: isImg ? `Shared image ${file.name}` : `Shared file ${file.name}`,
        fileName: file.name,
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
          fileName: file.name,
          fileSize: file.size,
          mimeType,
          fileData: buffer,
        } satisfies PeerWirePacket);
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
      const packet: PeerWirePacket = {
        type: 'meeting-signal',
        id: `sig_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderPeerId: activePeerId || me?.peerId || 'self',
        senderName: me?.displayName || 'Peer',
        sentAtMs: Date.now(),
        signal,
        reactionEmoji,
      };
      if (activeCallPeerId) {
        const target = dataConnsRef.current.get(activeCallPeerId);
        if (target && target.open) {
          target.send(packet);
          return;
        }
      }
      dataConnsRef.current.forEach((conn) => {
        if (conn.open) conn.send(packet);
      });
    },
    [activeCallPeerId, activePeerId]
  );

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

    const pc = (mediaCallRef.current as unknown as { peerConnection?: RTCPeerConnection })
      ?.peerConnection;
    const camTrack = localStreamRef.current?.getVideoTracks()[0] || null;
    if (pc && camTrack) {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video' || s.track === null);
      if (sender) {
        try {
          await sender.replaceTrack(camTrack);
        } catch {
          // Ignore replaceTrack failure if connection closed
        }
      }
    }

    if (activeCallPeerId) {
      upsertConnection(activeCallPeerId, { screenSharing: false });
      sendMeetingSignal('screen-stop');
    }
  }, [activeCallPeerId, sendMeetingSignal, upsertConnection]);

  const endCall = useCallback(() => {
    stopRecording();
    mediaCallRef.current?.close();
    mediaCallRef.current = null;
    screenTrackRef.current?.stop();
    screenTrackRef.current = null;
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setScreenStream(null);
    setScreenSharing(false);
    setRemoteScreenSharing(false);
    setHandRaised(false);
    setRemoteHandRaised(false);
    setAudioMuted(false);
    setVideoMuted(false);

    if (activeCallPeerId) {
      upsertConnection(activeCallPeerId, { mediaActive: false, screenSharing: false });
    }
    setActiveCallPeerId(null);
  }, [activeCallPeerId, stopRecording, upsertConnection]);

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

      if (activeCallPeerId) {
        upsertConnection(activeCallPeerId, { screenSharing: true });
        sendMeetingSignal('screen-start');
      }

      const pc = (mediaCallRef.current as unknown as { peerConnection?: RTCPeerConnection })
        ?.peerConnection;
      if (pc) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(screenTrack);
        }
      }

      screenTrack.onended = () => {
        void stopScreenShareInternal();
      };
    } catch {
      setMediaNotice('Screen sharing was cancelled or blocked.');
    }
  }, [activeCallPeerId, screenSharing, sendMeetingSignal, stopScreenShareInternal, upsertConnection]);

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
      setRemoteHandRaised(false);

      if (options?.shareScreen) {
        await toggleScreenShare();
      }
    },
    [acquireLocalMedia, activePeerId, toggleScreenShare]
  );

  const startVideoCall = useCallback(
    async (rawPeerId: string, options?: { video?: boolean; audio?: boolean }) => {
      const peerId = sanitizePeerId(rawPeerId);
      if (!peerId) return;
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
      setRemoteHandRaised(false);
      setRemoteScreenSharing(false);

      upsertConnection(peerId, {
        state: 'connecting',
        mediaActive: true,
      });

      const peer = peerRef.current;
      if (peer && !peer.destroyed) {
        try {
          if (!dataConnsRef.current.get(peerId)?.open) {
            const dataConn = peer.connect(peerId, { reliable: true });
            wireDataConnection(dataConn);
          }
          const call = peer.call(peerId, stream);
          mediaCallRef.current = call;
          call.on('stream', (remote) => {
            setRemoteStream(remote);
            upsertConnection(peerId, { state: 'connected', mediaActive: true });
          });
          call.on('close', () => {
            setRemoteStream(null);
            setRemoteScreenSharing(false);
          });
          call.on('error', () => {
            setMediaNotice('Peer media session ended or peer is unreachable.');
          });
        } catch {
          setMediaNotice('Unable to place WebRTC media call to remote peer.');
        }
      }
    },
    [acquireLocalMedia, upsertConnection, wireDataConnection]
  );

  const answerIncomingCall = useCallback(async () => {
    const call = pendingIncomingCallRef.current;
    if (!call) return;
    pendingIncomingCallRef.current = null;
    setIncomingCall(null);

    const stream = await acquireLocalMedia(true, true);
    localStreamRef.current = stream;
    setLocalStream(stream);
    setActiveCallPeerId(call.peer);
    mediaCallRef.current = call;

    upsertConnection(call.peer, {
      state: 'connected',
      mediaActive: true,
    });

    call.answer(stream);
    call.on('stream', (remote) => {
      setRemoteStream(remote);
    });
    call.on('close', () => {
      endCall();
    });
  }, [acquireLocalMedia, endCall, upsertConnection]);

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
  }, [audioMuted]);

  const toggleVideo = useCallback(() => {
    const stream = localStreamRef.current;
    const nextMuted = !videoMuted;
    if (stream) {
      stream.getVideoTracks().forEach((track) => {
        track.enabled = !nextMuted;
      });
    }
    setVideoMuted(nextMuted);
  }, [videoMuted]);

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
        const pc = (mediaCallRef.current as unknown as { peerConnection?: RTCPeerConnection })
          ?.peerConnection;
        if (pc) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'audio');
          if (sender) await sender.replaceTrack(newAudioTrack);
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
          const pc = (mediaCallRef.current as unknown as { peerConnection?: RTCPeerConnection })
            ?.peerConnection;
          if (pc) {
            const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
            if (sender) await sender.replaceTrack(newVideoTrack);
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

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording();
      return;
    }

    const sourceStream = screenStreamRef.current || remoteStream || localStreamRef.current;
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
  }, [activeCallPeerId, isRecording, remoteStream, stopRecording]);

  return {
    signalingState,
    activePeerId: activePeerId || profile?.peerId || '',
    signalingError,
    connections,
    messagesByPeer,
    incomingCall,
    activeCallPeerId,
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
    connectToPeer,
    disconnectPeer,
    pingPeer,
    sendTextMessage,
    sendFileMessage,
    broadcastWhiteboardPacket,
    startInstantMeeting,
    startVideoCall,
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
  };
}
