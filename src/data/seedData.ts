import type {
  ActivePeerConnection,
  ChatMessage,
  PeerContact,
  ScheduledClass,
  UserProfile,
} from '../types/workspace';
import { WORKSPACE_ASSETS } from '../utils/assets';

export const DEMO_PROFILE: UserProfile = {
  uid: 'demo-local-user',
  email: 'alex.rivera@quorum.edu',
  displayName: 'Alex Rivera',
  photoURL: WORKSPACE_ASSETS.avatarMarcus,
  role: 'Course Coordinator',
  department: 'Computer Science',
  bio: 'Coordinating distributed systems labs, peer study sessions, and live architecture reviews.',
  status: 'available',
  peerId: 'quorum-alex-rivera',
  notificationsEnabled: true,
};

export function createSeedContacts(ownerId: string): PeerContact[] {
  return [
    {
      id: 'contact-elena',
      ownerId,
      peerId: 'quorum-mentor-elena',
      name: 'Dr. Elena Chen',
      role: 'Lead Instructor · Distributed Systems',
      notes: 'Office hours Tue/Thu · Peer room host for CS 402.',
      favorite: true,
      avatarUrl: WORKSPACE_ASSETS.avatarElena,
      isDemo: true,
    },
    {
      id: 'contact-marcus',
      ownerId,
      peerId: 'quorum-mentor-marcus',
      name: 'Marcus Vance',
      role: 'Teaching Fellow · WebRTC & Networking',
      notes: 'Available for lab troubleshooting and code walkthroughs.',
      favorite: true,
      avatarUrl: WORKSPACE_ASSETS.avatarMarcus,
      isDemo: true,
    },
    {
      id: 'contact-priya',
      ownerId,
      peerId: 'quorum-peer-priya',
      name: 'Priya Nair',
      role: 'Design Researcher · HCI Studio',
      notes: 'Collaborating on Thursday seminar deck and prototypes.',
      favorite: false,
      avatarUrl: WORKSPACE_ASSETS.avatarPriya,
      isDemo: true,
    },
  ];
}

export function createSeedClasses(ownerId: string, nowMs = Date.now()): ScheduledClass[] {
  return [
    {
      id: 'class-webrtc-lab',
      ownerId,
      title: 'Peer-to-Peer Media & Data Channels Lab',
      subject: 'CS 402',
      instructor: 'Dr. Elena Chen',
      startTimeIso: new Date(nowMs + 8 * 60_000).toISOString(),
      durationMinutes: 50,
      reminderMinutes: 15,
      peerRoomId: 'quorum-mentor-elena',
      description: 'Live walkthrough of PeerJS ICE negotiation, binary file chunking, and track replacement.',
      status: 'scheduled',
      reminderAcked: false,
    },
    {
      id: 'class-hci-critique',
      ownerId,
      title: 'Design Critique: Low-Latency Collaboration UI',
      subject: 'DES 301',
      instructor: 'Priya Nair',
      startTimeIso: new Date(nowMs + 3 * 3600_000).toISOString(),
      durationMinutes: 60,
      reminderMinutes: 15,
      peerRoomId: 'quorum-peer-priya',
      description: 'Reviewing screen-share layouts, accessibility focus states, and schedule reminders.',
      status: 'scheduled',
      reminderAcked: false,
    },
    {
      id: 'class-systems-office-hours',
      ownerId,
      title: 'Weekly Systems Architecture Office Hours',
      subject: 'ENG 210',
      instructor: 'Marcus Vance',
      startTimeIso: new Date(nowMs + 26 * 3600_000).toISOString(),
      durationMinutes: 45,
      reminderMinutes: 10,
      peerRoomId: 'quorum-mentor-marcus',
      description: 'Open Q&A for project milestones and repository deployment checks.',
      status: 'scheduled',
      reminderAcked: false,
    },
  ];
}

export function createSeedConnections(nowMs = Date.now()): ActivePeerConnection[] {
  return [
    {
      peerId: 'quorum-mentor-elena',
      name: 'Dr. Elena Chen',
      role: 'Lead Instructor · Distributed Systems',
      state: 'connected',
      dataChannelOpen: true,
      mediaActive: false,
      screenSharing: false,
      latencyMs: 24,
      bytesTransferred: 184320,
      connectedAtMs: nowMs - 14 * 60_000,
      isLoopbackDemo: true,
    },
    {
      peerId: 'quorum-peer-priya',
      name: 'Priya Nair',
      role: 'Design Researcher · HCI Studio',
      state: 'connected',
      dataChannelOpen: true,
      mediaActive: false,
      screenSharing: false,
      latencyMs: 31,
      bytesTransferred: 42100,
      connectedAtMs: nowMs - 6 * 60_000,
      isLoopbackDemo: true,
    },
  ];
}

export function createSeedMessages(ownerId: string, nowMs = Date.now()): Record<string, ChatMessage[]> {
  return {
    'quorum-mentor-elena': [
      {
        id: 'seed-msg-1',
        ownerId,
        peerId: 'quorum-mentor-elena',
        sender: 'peer',
        senderName: 'Dr. Elena Chen',
        kind: 'text',
        text: 'Welcome to CS 402! Drop your architecture diagrams or lab files here before we start the call.',
        fileName: '',
        fileSize: 0,
        mimeType: '',
        timestampMs: nowMs - 12 * 60_000,
      },
      {
        id: 'seed-msg-2',
        ownerId,
        peerId: 'quorum-mentor-elena',
        sender: 'peer',
        senderName: 'Dr. Elena Chen',
        kind: 'file',
        text: 'Shared lab handout: PeerJS_DataChannel_Checklist.md',
        fileName: 'PeerJS_DataChannel_Checklist.md',
        fileSize: 184320,
        mimeType: 'text/markdown',
        downloadUrl: URL.createObjectURL(
          new Blob(
            [
              '# PeerJS DataChannel Lab Checklist\n\n1. Verify ICE connection state.\n2. Test binary ArrayBuffer file transfer.\n3. Confirm track replacement for screen share.\n',
            ],
            { type: 'text/markdown' }
          )
        ),
        timestampMs: nowMs - 9 * 60_000,
      },
    ],
    'quorum-peer-priya': [
      {
        id: 'seed-msg-3',
        ownerId,
        peerId: 'quorum-peer-priya',
        sender: 'peer',
        senderName: 'Priya Nair',
        kind: 'text',
        text: 'Ready for the HCI critique whenever you are. Feel free to paste screenshots directly in chat!',
        fileName: '',
        fileSize: 0,
        mimeType: '',
        timestampMs: nowMs - 4 * 60_000,
      },
    ],
  };
}
