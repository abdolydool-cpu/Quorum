import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { BellRing, PhoneIncoming, PhoneOff, Video, X } from 'lucide-react';
import { auth, googleProvider } from './firebase';
import {
  ackClassReminder,
  addContactRecord,
  clearWhiteboardElements,
  createClassRecord,
  createUserProfile,
  createWhiteboardRecord,
  deleteClassRecord,
  deleteContactRecord,
  deleteWhiteboardElement,
  deleteWhiteboardRecord,
  fetchUserProfile,
  loadWhiteboardElements,
  lookupUserByEmail,
  recordChatMetadata,
  renameWhiteboardRecord,
  saveWhiteboardElement,
  subscribeClasses,
  subscribeContacts,
  subscribeWhiteboards,
  updateClassDetails,
  updateClassStatus,
  updateContactFavorite,
  updateUserProfile,
} from './services/firestoreService';
import type {
  ClassStatus,
  PeerContact,
  ScheduledClass,
  UserProfile,
  Whiteboard,
  WhiteboardElement,
  WorkspaceView,
} from './types/workspace';
import { getDueReminders } from './utils/scheduling';
import { extractJoinPeerIdFromUrl, type PeerWirePacket } from './utils/transfer';
import { usePeerEngine } from './hooks/usePeerEngine';
import { LoginScreen } from './components/LoginScreen';
import { OnboardingProfileScreen } from './components/OnboardingProfileScreen';
import { TopNav } from './components/TopNav';
import { OverviewView } from './components/OverviewView';
import { ConnectionsDashboard } from './components/ConnectionsDashboard';
import { ChatFileView } from './components/ChatFileView';
import { ScheduleView } from './components/ScheduleView';
import { VideoCallView } from './components/VideoCallView';
import { WhiteboardView } from './components/WhiteboardView';
import { ProfileView } from './components/ProfileView';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [contacts, setContacts] = useState<PeerContact[]>([]);
  const [classes, setClasses] = useState<ScheduledClass[]>([]);
  const [boards, setBoards] = useState<Whiteboard[]>([]);
  const [boardsLoaded, setBoardsLoaded] = useState(false);
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);
  const [boardElements, setBoardElements] = useState<WhiteboardElement[]>([]);
  const [loadingElements, setLoadingElements] = useState(false);
  const [syncPeerId, setSyncPeerId] = useState<string>('all');

  const [activeView, setActiveView] = useState<WorkspaceView>('overview');
  const [selectedChatPeerId, setSelectedChatPeerId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [testReminderBanner, setTestReminderBanner] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  const notifiedClassIdsRef = useRef<Set<string>>(new Set());
  const autoCreatedBoardRef = useRef(false);
  const pendingJoinRef = useRef<string | null>(
    typeof window !== 'undefined' ? extractJoinPeerIdFromUrl(window.location.search) : null
  );
  const activeBoardIdRef = useRef<string | null>(null);
  const boardElementsRef = useRef<WhiteboardElement[]>([]);
  const firebaseUserRef = useRef<User | null>(null);

  activeBoardIdRef.current = activeBoardId;
  boardElementsRef.current = boardElements;
  firebaseUserRef.current = firebaseUser;

  // Listen to Firebase Auth state (Google sign-in required)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setFirebaseUser(user);
        setProfileLoading(true);
        try {
          const loadedProfile = await fetchUserProfile(user.uid);
          setProfile(loadedProfile);
        } catch (err) {
          setAuthError(
            err instanceof Error ? err.message : 'Unable to load your user profile.'
          );
        } finally {
          setProfileLoading(false);
        }
      } else {
        setFirebaseUser(null);
        setProfile(null);
        setProfileLoading(false);
        setContacts([]);
        setClasses([]);
        setBoards([]);
        setBoardsLoaded(false);
        setActiveBoardId(null);
        setBoardElements([]);
        autoCreatedBoardRef.current = false;
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Firestore real-time subscriptions once authenticated & onboarded
  useEffect(() => {
    if (!authReady || !firebaseUser || !profile) return;
    const unsubContacts = subscribeContacts(firebaseUser.uid, setContacts);
    const unsubClasses = subscribeClasses(firebaseUser.uid, setClasses);
    const unsubBoards = subscribeWhiteboards(firebaseUser.uid, (list) => {
      setBoards(list);
      setBoardsLoaded(true);
    });
    return () => {
      unsubContacts();
      unsubClasses();
      unsubBoards();
    };
  }, [authReady, firebaseUser, profile]);

  // Select first whiteboard automatically when available
  useEffect(() => {
    if (boards.length > 0 && (!activeBoardId || !boards.some((b) => b.id === activeBoardId))) {
      setActiveBoardId(boards[0].id);
    } else if (boards.length === 0) {
      setActiveBoardId(null);
      setBoardElements([]);
    }
  }, [boards, activeBoardId]);

  // Auto-create an initial whiteboard once when opening Whiteboards with 0 boards
  useEffect(() => {
    if (
      activeView === 'whiteboard' &&
      firebaseUser &&
      boardsLoaded &&
      boards.length === 0 &&
      !autoCreatedBoardRef.current
    ) {
      autoCreatedBoardRef.current = true;
      void createWhiteboardRecord(firebaseUser.uid, 'Main Whiteboard').then((id) => {
        setActiveBoardId(id);
      });
    }
  }, [activeView, firebaseUser, boardsLoaded, boards.length]);

  // Load vector elements for the selected board (bounded query)
  useEffect(() => {
    if (!firebaseUser || !activeBoardId) {
      setBoardElements([]);
      return;
    }
    let cancelled = false;
    setLoadingElements(true);
    void loadWhiteboardElements(firebaseUser.uid, activeBoardId)
      .then((els) => {
        if (!cancelled) {
          setBoardElements(els);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingElements(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, activeBoardId]);

  // Live 1-second clock for class countdowns and reminder detection
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const dueReminders = useMemo(() => {
    if (!profile?.notificationsEnabled) return [];
    return getDueReminders(classes, nowMs);
  }, [classes, nowMs, profile?.notificationsEnabled]);

  useEffect(() => {
    if (notificationPermission !== 'granted') return;
    dueReminders.forEach((cls) => {
      if (notifiedClassIdsRef.current.has(cls.id)) return;
      notifiedClassIdsRef.current.add(cls.id);
      try {
        new Notification(`Upcoming Class: ${cls.subject}`, {
          body: `${cls.title} with ${cls.instructor} starts soon (Room: ${cls.peerRoomId}).`,
        });
      } catch {
        // Ignore notification errors
      }
    });
  }, [dueReminders, notificationPermission]);

  const handlePersistMessageMetadata = useCallback(
    (msg: Parameters<typeof recordChatMetadata>[1]) => {
      if (firebaseUserRef.current) {
        void recordChatMetadata(firebaseUserRef.current.uid, msg);
      }
    },
    []
  );

  const handleIncomingWhiteboardPacket = useCallback((packet: PeerWirePacket) => {
    const user = firebaseUserRef.current;
    const boardId = activeBoardIdRef.current;

    if (packet.type === 'wb-add' && packet.element) {
      const incomingEl: WhiteboardElement = {
        ...packet.element,
        ownerId: user?.uid || packet.element.ownerId,
        boardId: boardId || packet.element.boardId,
      };
      setBoardElements((prev) =>
        prev.some((item) => item.id === incomingEl.id) ? prev : [...prev, incomingEl]
      );
      if (user && boardId) {
        void saveWhiteboardElement(user.uid, boardId, incomingEl);
      }
      return;
    }

    if (packet.type === 'wb-remove' && packet.elementId) {
      const targetId = packet.elementId;
      setBoardElements((prev) => prev.filter((item) => item.id !== targetId));
      if (user && boardId) {
        void deleteWhiteboardElement(user.uid, boardId, targetId);
      }
      return;
    }

    if (packet.type === 'wb-clear') {
      const ids = boardElementsRef.current.map((e) => e.id);
      setBoardElements([]);
      if (user && boardId && ids.length > 0) {
        void clearWhiteboardElements(user.uid, boardId, ids);
      }
    }
  }, []);

  const peerEngine = usePeerEngine({
    profile,
    contacts,
    onPersistMessageMetadata: handlePersistMessageMetadata,
    onWhiteboardPacket: handleIncomingWhiteboardPacket,
  });

  // Handle ?join=<peerId> invite link once authenticated & PeerJS ready
  useEffect(() => {
    const targetPeerId = pendingJoinRef.current;
    if (!targetPeerId || !firebaseUser || !profile || peerEngine.signalingState !== 'ready') {
      return;
    }
    pendingJoinRef.current = null;
    if (targetPeerId !== peerEngine.activePeerId) {
      peerEngine.connectToPeer(targetPeerId);
      setActiveView('connections');
    }
    try {
      const cleanUrl = `${window.location.pathname}${window.location.hash}`;
      window.history.replaceState({}, '', cleanUrl);
    } catch {
      // Ignore history errors
    }
  }, [firebaseUser, profile, peerEngine]);

  const formatAuthError = (err: unknown, providerLabel: string): string => {
    const code = (err as { code?: string })?.code || '';
    const message = err instanceof Error ? err.message : '';
    if (code === 'auth/operation-not-allowed') {
      return `${providerLabel} sign-in is not enabled in Firebase Authentication yet. Enable it under Authentication → Sign-in method.`;
    }
    if (code === 'auth/account-exists-with-different-credential') {
      return 'An account with this email already exists using a different sign-in provider.';
    }
    if (code === 'auth/popup-closed-by-user' || message.includes('popup')) {
      return 'Sign-in popup was closed or blocked. Allow popups and try again.';
    }
    return message || `${providerLabel} sign-in could not be completed.`;
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      setProfileLoading(true);
      const loaded = await fetchUserProfile(result.user.uid);
      setProfile(loaded);
    } catch (err) {
      setAuthError(formatAuthError(err, 'Google'));
    } finally {
      setProfileLoading(false);
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setActiveView('overview');
  };

  const handleSaveProfile = async (
    patch: Pick<
      UserProfile,
      | 'displayName'
      | 'photoURL'
      | 'role'
      | 'department'
      | 'bio'
      | 'status'
      | 'peerId'
      | 'notificationsEnabled'
    >
  ) => {
    if (!profile || !firebaseUser) return;
    await updateUserProfile(firebaseUser.uid, patch, profile.email);
    setProfile((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const handleAddContact = async (input: {
    peerId: string;
    name: string;
    email: string;
    role: string;
    notes: string;
    avatarUrl?: string;
  }) => {
    if (!firebaseUser) return;
    await addContactRecord(firebaseUser.uid, {
      peerId: input.peerId,
      name: input.name,
      email: input.email,
      role: input.role,
      notes: input.notes,
      favorite: false,
    });
  };

  const handleToggleFavorite = async (contact: PeerContact) => {
    if (!firebaseUser) return;
    await updateContactFavorite(firebaseUser.uid, contact.id, !contact.favorite);
  };

  const handleDeleteContact = async (contactId: string) => {
    if (!firebaseUser) return;
    await deleteContactRecord(firebaseUser.uid, contactId);
  };

  const handleCreateClass = async (
    input: Omit<
      ScheduledClass,
      'id' | 'ownerId' | 'status' | 'reminderAcked' | 'createdAt' | 'updatedAt'
    >
  ) => {
    if (!firebaseUser) return;
    await createClassRecord(firebaseUser.uid, input);
  };

  const handleUpdateClass = async (
    classId: string,
    input: Omit<
      ScheduledClass,
      'id' | 'ownerId' | 'status' | 'reminderAcked' | 'createdAt' | 'updatedAt'
    >
  ) => {
    if (!firebaseUser) return;
    await updateClassDetails(firebaseUser.uid, classId, input);
  };

  const handleUpdateClassStatus = async (classId: string, status: ClassStatus) => {
    if (!firebaseUser) return;
    await updateClassStatus(firebaseUser.uid, classId, status);
  };

  const handleAckReminder = async (classId: string) => {
    if (!firebaseUser) return;
    await ackClassReminder(firebaseUser.uid, classId);
  };

  const handleDeleteClass = async (classId: string) => {
    if (!firebaseUser) return;
    await deleteClassRecord(firebaseUser.uid, classId);
  };

  const handleCreateBoard = async (title: string) => {
    if (!firebaseUser) return;
    const id = await createWhiteboardRecord(firebaseUser.uid, title);
    setActiveBoardId(id);
  };

  const handleRenameBoard = async (boardId: string, title: string) => {
    if (!firebaseUser) return;
    await renameWhiteboardRecord(firebaseUser.uid, boardId, title);
  };

  const handleDeleteBoard = async (boardId: string) => {
    if (!firebaseUser) return;
    await deleteWhiteboardRecord(firebaseUser.uid, boardId);
  };

  const handleAddWhiteboardElement = async (element: WhiteboardElement) => {
    if (!firebaseUser || !activeBoardId) return;
    setBoardElements((prev) => [...prev, element]);
    await saveWhiteboardElement(firebaseUser.uid, activeBoardId, element);
    peerEngine.broadcastWhiteboardPacket(
      {
        type: 'wb-add',
        boardId: activeBoardId,
        element,
      },
      syncPeerId === 'all' ? undefined : syncPeerId
    );
  };

  const handleDeleteWhiteboardElement = async (elementId: string) => {
    if (!firebaseUser || !activeBoardId) return;
    setBoardElements((prev) => prev.filter((e) => e.id !== elementId));
    await deleteWhiteboardElement(firebaseUser.uid, activeBoardId, elementId);
    peerEngine.broadcastWhiteboardPacket(
      {
        type: 'wb-remove',
        boardId: activeBoardId,
        elementId,
      },
      syncPeerId === 'all' ? undefined : syncPeerId
    );
  };

  const handleClearWhiteboard = async () => {
    if (!firebaseUser || !activeBoardId) return;
    const ids = boardElements.map((e) => e.id);
    if (ids.length === 0) return;
    setBoardElements([]);
    await clearWhiteboardElements(firebaseUser.uid, activeBoardId, ids);
    peerEngine.broadcastWhiteboardPacket(
      {
        type: 'wb-clear',
        boardId: activeBoardId,
      },
      syncPeerId === 'all' ? undefined : syncPeerId
    );
  };

  const handleRequestNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const res = await Notification.requestPermission();
      setNotificationPermission(res);
    } catch {
      // Ignore permission rejection
    }
  };

  const handleTriggerTestReminder = () => {
    const target = classes[0];
    setTestReminderBanner(
      target
        ? `Reminder: "${target.subject} — ${target.title}" starts soon (Room: ${target.peerRoomId}).`
        : 'Reminder: Your scheduled class session starts in 10 minutes.'
    );
  };

  const handleStartCallAndNavigate = (peerId: string, withVideo = true) => {
    void peerEngine.startVideoCall(peerId, { video: withVideo, audio: true });
    setActiveView('call');
  };

  const handleOpenChat = (peerId: string) => {
    setSelectedChatPeerId(peerId);
    setActiveView('chat');
  };

  if (!authReady || (firebaseUser && profileLoading)) {
    return (
      <div className="min-h-screen bg-[#F6F8FB] flex items-center justify-center p-6">
        <div className="w-6 h-6 rounded-full border-2 border-[#0B5CFF] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <LoginScreen
        isSigningIn={isSigningIn}
        authError={authError}
        onGoogleSignIn={handleGoogleSignIn}
        onDismissError={() => setAuthError(null)}
      />
    );
  }

  if (!profile) {
    return (
      <OnboardingProfileScreen
        user={firebaseUser}
        onComplete={async (input) => {
          const created = await createUserProfile(firebaseUser, input);
          setProfile(created);
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  const activeConnectionsCount = peerEngine.connections.filter(
    (c) => c.state === 'connected'
  ).length;

  return (
    <div className="min-h-screen bg-[#F6F8FB] text-[#131619] flex flex-col">
      <TopNav
        activeView={activeView}
        onSelectView={setActiveView}
        profile={profile}
        activeConnectionsCount={activeConnectionsCount}
        dueRemindersCount={dueReminders.length}
        inCall={Boolean(peerEngine.activeCallPeerId)}
        mobileOpen={mobileMenuOpen}
        onOpenMobile={() => setMobileMenuOpen(true)}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Incoming Video Call Banner */}
        {peerEngine.incomingCall && (
          <div
            role="alert"
            className="mx-auto max-w-6xl w-[calc(100%-2rem)] sm:w-[calc(100%-3rem)] mt-4 bg-[#131619] text-white border border-[#262A30] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3">
              <PhoneIncoming className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <p className="text-sm font-semibold">
                  Incoming Video Call from {peerEngine.incomingCall.callerName}
                </p>
                <p className="text-xs font-mono text-slate-300">
                  {peerEngine.incomingCall.callerPeerId}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={peerEngine.declineIncomingCall}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                <span>Decline</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void peerEngine.answerIncomingCall();
                  setActiveView('call');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
              >
                <Video className="w-3.5 h-3.5" />
                <span>Answer Call</span>
              </button>
            </div>
          </div>
        )}

        {/* Active Class Reminder Banner */}
        {(dueReminders.length > 0 || testReminderBanner) && (
          <div
            role="status"
            className="mx-auto max-w-6xl w-[calc(100%-2rem)] sm:w-[calc(100%-3rem)] mt-4 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 text-amber-900 min-w-0">
              <BellRing className="w-4 h-4 text-amber-700 shrink-0" />
              <p className="text-xs font-medium truncate">
                {testReminderBanner ||
                  `Class starting soon: ${dueReminders[0].subject} — ${dueReminders[0].title} (${dueReminders[0].instructor})`}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {(dueReminders[0] || classes[0]) &&
                peerEngine.activeCallPeerId !== (dueReminders[0] || classes[0]).peerRoomId && (
                  <button
                    type="button"
                    onClick={() =>
                      handleStartCallAndNavigate((dueReminders[0] || classes[0]).peerRoomId, true)
                    }
                    className="px-3 py-1.5 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Join Class Call
                  </button>
                )}
              <button
                type="button"
                onClick={() => {
                  if (testReminderBanner) {
                    setTestReminderBanner(null);
                  } else if (dueReminders[0]) {
                    void handleAckReminder(dueReminders[0].id);
                  }
                }}
                aria-label="Dismiss class reminder"
                className="p-1.5 text-amber-800 hover:bg-amber-100 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Main Workspace Content */}
        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          {activeView === 'overview' && (
            <OverviewView
              connections={peerEngine.connections}
              classes={classes}
              activePeerId={peerEngine.activePeerId || profile.peerId}
              nowMs={nowMs}
              onNavigate={setActiveView}
              onQuickConnect={(pid) => peerEngine.connectToPeer(pid)}
              onStartCall={(pid) => handleStartCallAndNavigate(pid, true)}
              onOpenChat={handleOpenChat}
            />
          )}

          {activeView === 'connections' && (
            <ConnectionsDashboard
              signalingState={peerEngine.signalingState}
              activePeerId={peerEngine.activePeerId}
              signalingError={peerEngine.signalingError}
              connections={peerEngine.connections}
              contacts={contacts}
              onConnectPeer={peerEngine.connectToPeer}
              onDisconnectPeer={peerEngine.disconnectPeer}
              onPingPeer={peerEngine.pingPeer}
              onLookupByEmail={lookupUserByEmail}
              onAddContact={handleAddContact}
              onToggleFavorite={handleToggleFavorite}
              onDeleteContact={handleDeleteContact}
              onOpenChat={handleOpenChat}
              onStartCall={(pid) => handleStartCallAndNavigate(pid, true)}
            />
          )}

          {activeView === 'chat' && (
            <ChatFileView
              contacts={contacts}
              connections={peerEngine.connections}
              selectedPeerId={selectedChatPeerId}
              onSelectPeer={setSelectedChatPeerId}
              messagesByPeer={peerEngine.messagesByPeer}
              onSendText={peerEngine.sendTextMessage}
              onSendFile={peerEngine.sendFileMessage}
              onConnectPeer={peerEngine.connectToPeer}
              onStartCall={(pid, withVideo) => handleStartCallAndNavigate(pid, withVideo)}
            />
          )}

          {activeView === 'schedule' && (
            <ScheduleView
              classes={classes}
              contacts={contacts}
              defaultPeerId={peerEngine.activePeerId || profile.peerId}
              defaultInstructor={profile.displayName}
              nowMs={nowMs}
              notificationPermission={notificationPermission}
              onRequestNotifications={handleRequestNotifications}
              onTriggerTestReminder={handleTriggerTestReminder}
              onCreateClass={handleCreateClass}
              onUpdateClass={handleUpdateClass}
              onUpdateStatus={handleUpdateClassStatus}
              onAckReminder={handleAckReminder}
              onDeleteClass={handleDeleteClass}
              onJoinClassCall={(roomId) => handleStartCallAndNavigate(roomId, true)}
            />
          )}

          {activeView === 'whiteboard' && (
            <WhiteboardView
              ownerId={firebaseUser.uid}
              boards={boards}
              activeBoardId={activeBoardId}
              elements={boardElements}
              loadingElements={loadingElements}
              connections={peerEngine.connections}
              syncPeerId={syncPeerId}
              onChangeSyncPeerId={setSyncPeerId}
              onSelectBoard={setActiveBoardId}
              onCreateBoard={handleCreateBoard}
              onRenameBoard={handleRenameBoard}
              onDeleteBoard={handleDeleteBoard}
              onAddElement={handleAddWhiteboardElement}
              onDeleteElement={handleDeleteWhiteboardElement}
              onClearBoard={handleClearWhiteboard}
            />
          )}

          {activeView === 'call' && (
            <VideoCallView
              selfPeerId={peerEngine.activePeerId || profile.peerId}
              selfName={profile.displayName}
              activeCallPeerId={peerEngine.activeCallPeerId}
              contacts={contacts}
              connections={peerEngine.connections}
              localStream={peerEngine.localStream}
              remoteStream={peerEngine.remoteStream}
              screenStream={peerEngine.screenStream}
              audioMuted={peerEngine.audioMuted}
              videoMuted={peerEngine.videoMuted}
              screenSharing={peerEngine.screenSharing}
              remoteScreenSharing={peerEngine.remoteScreenSharing}
              handRaised={peerEngine.handRaised}
              remoteHandRaised={peerEngine.remoteHandRaised}
              reactions={peerEngine.reactions}
              audioDevices={peerEngine.audioDevices}
              videoDevices={peerEngine.videoDevices}
              selectedAudioDeviceId={peerEngine.selectedAudioDeviceId}
              selectedVideoDeviceId={peerEngine.selectedVideoDeviceId}
              isRecording={peerEngine.isRecording}
              mediaNotice={peerEngine.mediaNotice}
              messagesByPeer={peerEngine.messagesByPeer}
              onStartInstantMeeting={peerEngine.startInstantMeeting}
              onStartCall={peerEngine.startVideoCall}
              onEndCall={peerEngine.endCall}
              onToggleAudio={peerEngine.toggleAudio}
              onToggleVideo={peerEngine.toggleVideo}
              onToggleScreenShare={peerEngine.toggleScreenShare}
              onSwitchAudioDevice={peerEngine.switchAudioDevice}
              onSwitchVideoDevice={peerEngine.switchVideoDevice}
              onToggleHandRaise={peerEngine.toggleHandRaise}
              onSendReaction={peerEngine.sendReaction}
              onToggleRecording={peerEngine.toggleRecording}
              onSendText={peerEngine.sendTextMessage}
              onSendFile={peerEngine.sendFileMessage}
              onOpenWhiteboard={() => setActiveView('whiteboard')}
            />
          )}

          {activeView === 'profile' && (
            <ProfileView
              profile={profile}
              googlePhotoUrl={firebaseUser.photoURL}
              onSaveProfile={handleSaveProfile}
              onSignOut={handleSignOut}
            />
          )}
        </main>
      </div>
    </div>
  );
}
