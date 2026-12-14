import { useCallback, useEffect, useRef, useState } from 'react';
import Peer, { type DataConnection, type MediaConnection } from 'peerjs';
import type {
  ActivePeerConnection,
  ChatMessage,
  IncomingCallAlert,
  PeerContact,
  UserProfile,
} from '../types/workspace';
import { isImageMimeType, isPeerWirePacket, type PeerWirePacket } from '../utils/transfer';
import { sanitizePeerId } from '../utils/validation';

interface UsePeerEngineParams {
  profile: UserProfile | null;
  contacts: PeerContact[];
  initialConnections?: ActivePeerConnection[];
  initialMessages?: Record<string, ChatMessage[]>;
  onPersistMessageMetadata?: (msg: ChatMessage) => void;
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
  audioMuted: boolean;
  videoMuted: boolean;
  screenSharing: boolean;
  mediaNotice: string | null;
  connectToPeer: (peerId: string, meta?: { name?: string; role?: string }) => void;
  disconnectPeer: (peerId: string) => void;
  pingPeer: (peerId: string) => void;
  sendTextMessage: (peerId: string, text: string) => void;
  sendFileMessage: (peerId: string, file: File) => Promise<void>;
  startVideoCall: (peerId: string, options?: { video?: boolean; audio?: boolean }) => Promise<void>;
  answerIncomingCall: () => Promise<void>;
  declineIncomingCall: () => void;
  endCall: () => void;
  toggleAudio: () => void;
  toggleVideo: () => void;
  toggleScreenShare: () => Promise<void>;
}

const DEMO_PEER_IDS = new Set([
  'quorum-mentor-elena',
  'quorum-mentor-marcus',
  'quorum-peer-priya',
]);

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
  const stream = canvas.captureStream ? canvas.captureStream(5) : new MediaStream();
  return stream;
}

export function usePeerEngine({
  profile,
  contacts,
  initialConnections = [],
  initialMessages = {},
  onPersistMessageMetadata,
}: UsePeerEngineParams): PeerEngineState {
  const [signalingState, setSignalingState] = useState<'idle' | 'connecting' | 'ready' | 'offline'>('idle');
  const [activePeerId, setActivePeerId] = useState<string>('');
  const [signalingError, setSignalingError] = useState<string | null>(null);
  const [connections, setConnections] = useState<ActivePeerConnection[]>(initialConnections);
  const [messagesByPeer, setMessagesByPeer] = useState<Record<string, ChatMessage[]>>(initialMessages);
  const [incomingCall, setIncomingCall] = useState<IncomingCallAlert | null>(null);
  const [activeCallPeerId, setActiveCallPeerId] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  const peerRef = useRef<Peer | null>(null);
  const dataConnsRef = useRef<Map<string, DataConnection>>(new Map());
  const mediaCallRef = useRef<MediaConnection | null>(null);
  const pendingIncomingCallRef = useRef<MediaConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenTrackRef = useRef<MediaStreamTrack | null>(null);
  const pingSentAtRef = useRef<Map<string, number>>(new Map());
  const contactsRef = useRef<PeerContact[]>(contacts);
  const profileRef = useRef<UserProfile | null>(profile);
  const persistCallbackRef = useRef(onPersistMessageMetadata);

  contactsRef.current = contacts;
  profileRef.current = profile;
  persistCallbackRef.current = onPersistMessageMetadata;

  useEffect(() => {
    if (initialConnections.length > 0 && connections.length === 0) {
      setConnections(initialConnections);
    }
  }, [initialConnections, connections.length]);

  useEffect(() => {
    if (Object.keys(initialMessages).length > 0 && Object.keys(messagesByPeer).length === 0) {
      setMessagesByPeer(initialMessages);
    }
  }, [initialMessages, messagesByPeer]);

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
              isLoopbackDemo: patch.isLoopbackDemo,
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
        isLoopbackDemo: false,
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
          senderPeerId: me?.peerId || activePeerId,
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
            senderPeerId: me?.peerId || activePeerId,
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
          upsertConnection(remotePeerId, {
            bytesTransferred:
              (connections.find((c) => c.peerId === remotePeerId)?.bytesTransferred || 0) +
              raw.text.length,
          });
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
    [activePeerId, appendMessage, connections, upsertConnection]
  );

  // Initialize PeerJS client when profile.peerId is available
  useEffect(() => {
    if (!profile?.peerId) {
      setSignalingState('idle');
      return;
    }

    const desiredId = sanitizePeerId(profile.peerId);
    if (!desiredId) return;

    setSignalingState('connecting');
    setSignalingError(null);

    let peer: Peer | null = null;
    try {
      peer = new Peer(desiredId, {
        debug: 0,
      });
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
        // Fallback to a unique suffix so local tabs don't collide
        const fallbackId = `${desiredId}-${Math.random().toString(36).slice(2, 5)}`;
        setSignalingError(`Peer ID "${desiredId}" was already active; listening as "${fallbackId}".`);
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
        setSignalingError('PeerJS signaling server unreachable; simulated demo peers remain active.');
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

      if (DEMO_PEER_IDS.has(peerId) || signalingState === 'offline') {
        upsertConnection(peerId, {
          name: meta?.name,
          role: meta?.role,
          state: 'connected',
          dataChannelOpen: true,
          latencyMs: 22 + Math.floor(Math.random() * 18),
          connectedAtMs: Date.now(),
          isLoopbackDemo: DEMO_PEER_IDS.has(peerId),
        });
        return;
      }

      const peer = peerRef.current;
      if (!peer || peer.destroyed) {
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
        return;
      }

      // Loopback demo ping update
      const target = connections.find((c) => c.peerId === peerId);
      if (target?.isLoopbackDemo && target.state === 'connected') {
        upsertConnection(peerId, {
          latencyMs: 18 + Math.floor(Math.random() * 20),
        });
      }
    },
    [activePeerId, connections, upsertConnection]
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

      // Gentle simulated reply only for built-in demo mentor contacts
      if (DEMO_PEER_IDS.has(peerId) && !conn?.open) {
        const meta = resolvePeerMeta(peerId);
        window.setTimeout(() => {
          const reply: ChatMessage = {
            id: `reply_${Date.now()}`,
            ownerId: me?.uid || 'local',
            peerId,
            sender: 'peer',
            senderName: meta.name,
            kind: 'text',
            text: `Received "${trimmed.slice(0, 48)}${trimmed.length > 48 ? '...' : ''}". Ready whenever you want to start the PeerJS call.`,
            fileName: '',
            fileSize: 0,
            mimeType: '',
            timestampMs: Date.now(),
          };
          appendMessage(peerId, reply);
        }, 650);
      }
    },
    [activePeerId, appendMessage, resolvePeerMeta]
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

  const acquireLocalMedia = useCallback(async (video: boolean, audio: boolean) => {
    setMediaNotice(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaNotice('Browser media capture is unavailable here; using fallback preview.');
      return createFallbackPreviewStream();
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video, audio });
      return stream;
    } catch {
      setMediaNotice('Camera or microphone permission unavailable; using fallback preview.');
      return createFallbackPreviewStream();
    }
  }, []);

  const endCall = useCallback(() => {
    mediaCallRef.current?.close();
    mediaCallRef.current = null;
    screenTrackRef.current?.stop();
    screenTrackRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    setLocalStream(null);
    setRemoteStream(null);
    setScreenSharing(false);
    setAudioMuted(false);
    setVideoMuted(false);

    if (activeCallPeerId) {
      upsertConnection(activeCallPeerId, { mediaActive: false, screenSharing: false });
    }
    setActiveCallPeerId(null);
  }, [activeCallPeerId, upsertConnection]);

  const startVideoCall = useCallback(
    async (peerId: string, options?: { video?: boolean; audio?: boolean }) => {
      const wantVideo = options?.video ?? true;
      const wantAudio = options?.audio ?? true;
      const stream = await acquireLocalMedia(wantVideo, wantAudio);

      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = stream;
      setLocalStream(stream);
      setActiveCallPeerId(peerId);
      setAudioMuted(!wantAudio);
      setVideoMuted(!wantVideo);

      upsertConnection(peerId, {
        state: 'connected',
        mediaActive: true,
        isLoopbackDemo: DEMO_PEER_IDS.has(peerId),
      });

      const peer = peerRef.current;
      if (peer && !peer.destroyed && !DEMO_PEER_IDS.has(peerId)) {
        try {
          const call = peer.call(peerId, stream);
          mediaCallRef.current = call;
          call.on('stream', (remote) => {
            setRemoteStream(remote);
          });
          call.on('close', () => {
            setRemoteStream(null);
          });
          call.on('error', () => {
            setMediaNotice('Peer media session ended or peer is unreachable.');
          });
        } catch {
          setMediaNotice('Unable to place WebRTC media call to remote peer.');
        }
      }
    },
    [acquireLocalMedia, upsertConnection]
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
      isLoopbackDemo: false,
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
    if (!stream) return;
    const nextMuted = !audioMuted;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setAudioMuted(nextMuted);
  }, [audioMuted]);

  const toggleVideo = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !videoMuted;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setVideoMuted(nextMuted);
  }, [videoMuted]);

  const toggleScreenShare = useCallback(async () => {
    if (screenSharing) {
      screenTrackRef.current?.stop();
      screenTrackRef.current = null;
      setScreenSharing(false);
      if (activeCallPeerId) {
        upsertConnection(activeCallPeerId, { screenSharing: false });
      }
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMediaNotice('Screen sharing is not supported in this browser context.');
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;

      screenTrackRef.current = screenTrack;
      setScreenSharing(true);
      if (activeCallPeerId) {
        upsertConnection(activeCallPeerId, { screenSharing: true });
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
        setScreenSharing(false);
        if (activeCallPeerId) {
          upsertConnection(activeCallPeerId, { screenSharing: false });
        }
      };
    } catch {
      setMediaNotice('Screen sharing was cancelled or blocked.');
    }
  }, [activeCallPeerId, screenSharing, upsertConnection]);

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
    audioMuted,
    videoMuted,
    screenSharing,
    mediaNotice,
    connectToPeer,
    disconnectPeer,
    pingPeer,
    sendTextMessage,
    sendFileMessage,
    startVideoCall,
    answerIncomingCall,
    declineIncomingCall,
    endCall,
    toggleAudio,
    toggleVideo,
    toggleScreenShare,
  };
}
