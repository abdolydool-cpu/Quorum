export type UserStatus = 'available' | 'in-class' | 'busy' | 'away';

export type WorkspaceView =
  | 'overview'
  | 'connections'
  | 'chat'
  | 'schedule'
  | 'call'
  | 'whiteboard'
  | 'profile';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: string;
  department: string;
  bio: string;
  status: UserStatus;
  peerId: string;
  notificationsEnabled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DirectoryEntry {
  ownerId: string;
  emailHash: string;
  peerId: string;
  displayName: string;
  role: string;
  photoURL: string;
  updatedAt?: unknown;
}

export interface PeerContact {
  id: string;
  ownerId: string;
  peerId: string;
  name: string;
  email?: string;
  role: string;
  notes: string;
  favorite: boolean;
  avatarUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ClassStatus = 'scheduled' | 'live' | 'completed' | 'cancelled';

export interface ScheduledClass {
  id: string;
  ownerId: string;
  title: string;
  subject: string;
  instructor: string;
  startTimeIso: string;
  durationMinutes: number;
  reminderMinutes: number;
  peerRoomId: string;
  description: string;
  status: ClassStatus;
  reminderAcked: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ChatKind = 'text' | 'image' | 'file' | 'system';

export interface ChatMessage {
  id: string;
  ownerId: string;
  peerId: string;
  sender: 'self' | 'peer';
  senderName: string;
  kind: ChatKind;
  text: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  previewUrl?: string;
  downloadUrl?: string;
  timestampMs: number;
  transferProgress?: number;
}

export type PeerConnectionState = 'connecting' | 'connected' | 'disconnected' | 'error';

export interface ActivePeerConnection {
  peerId: string;
  name: string;
  role: string;
  state: PeerConnectionState;
  dataChannelOpen: boolean;
  mediaActive: boolean;
  screenSharing: boolean;
  latencyMs: number | null;
  bytesTransferred: number;
  connectedAtMs: number;
}

export interface IncomingCallAlert {
  callerPeerId: string;
  callerName: string;
  hasVideo: boolean;
  receivedAtMs: number;
}

export type WhiteboardElementKind =
  | 'pen'
  | 'highlighter'
  | 'line'
  | 'rect'
  | 'circle'
  | 'text';

export type WhiteboardTool = WhiteboardElementKind | 'eraser';

export interface WhiteboardPoint {
  x: number;
  y: number;
}

export interface Whiteboard {
  id: string;
  ownerId: string;
  title: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WhiteboardElement {
  id: string;
  ownerId: string;
  boardId: string;
  kind: WhiteboardElementKind;
  color: string;
  strokeWidth: number;
  points: WhiteboardPoint[];
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  text: string;
  createdAtMs: number;
}

export interface RemoteParticipant {
  peerId: string;
  name: string;
  role: string;
  stream: MediaStream | null;
  audioMuted: boolean;
  videoMuted: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  joinedAtMs: number;
}

export interface CaptionSegment {
  id: string;
  speakerPeerId: string;
  speakerName: string;
  text: string;
  timestampMs: number;
  isFinal: boolean;
}

export interface ActionItemEntry {
  id: string;
  text: string;
  assignee: string;
  done: boolean;
}

export interface MeetingNote {
  id: string;
  ownerId: string;
  roomCode: string;
  title: string;
  summary: string;
  keyPoints: string[];
  actionItems: ActionItemEntry[];
  decisions: string[];
  questions: string[];
  transcript: string;
  participantNames: string[];
  participantCount: number;
  durationSeconds: number;
  createdAtMs: number;
  updatedAtMs: number;
}
