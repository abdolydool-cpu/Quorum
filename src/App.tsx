import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { BellRing, Menu, PhoneIncoming, PhoneOff, Video, X } from 'lucide-react';
import { auth, googleProvider } from './firebase';
import {
  ackClassReminder,
  addContactRecord,
  createClassRecord,
  deleteClassRecord,
  deleteContactRecord,
  ensureUserProfile,
  recordChatMetadata,
  seedSampleWorkspaceForUser,
  subscribeClasses,
  subscribeContacts,
  updateClassDetails,
  updateClassStatus,
  updateContactFavorite,
  updateUserProfile,
} from './services/firestoreService';
import {
  createSeedClasses,
  createSeedConnections,
  createSeedContacts,
  createSeedMessages,
  DEMO_PROFILE,
} from './data/seedData';
import type {
  ClassStatus,
  PeerContact,
  ScheduledClass,
  UserProfile,
  WorkspaceView,
} from './types/workspace';
import { getDueReminders } from './utils/scheduling';
import { usePeerEngine } from './hooks/usePeerEngine';
import { AuthGate } from './components/AuthGate';
import { SidebarNav } from './components/SidebarNav';
import { OverviewView } from './components/OverviewView';
import { ConnectionsDashboard } from './components/ConnectionsDashboard';
import { ChatFileView } from './components/ChatFileView';
import { ScheduleView } from './components/ScheduleView';
import { VideoCallView } from './components/VideoCallView';
import { ProfileView } from './components/ProfileView';

const DEMO_STORAGE_KEY = 'quorum_demo_workspace_v1';

interface DemoPersistedState {
  profile: UserProfile;
  contacts: PeerContact[];
  classes: ScheduledClass[];
}

function loadDemoState(): DemoPersistedState {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DemoPersistedState>;
      if (parsed.profile && Array.isArray(parsed.contacts) && Array.isArray(parsed.classes)) {
        return {
          profile: parsed.profile,
          contacts: parsed.contacts,
          classes: parsed.classes,
        };
      }
    }
  } catch {
    // Ignore invalid storage
  }
  return {
    profile: DEMO_PROFILE,
    contacts: createSeedContacts(DEMO_PROFILE.uid),
    classes: createSeedClasses(DEMO_PROFILE.uid),
  };
}

export default function App() {
  const autostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1';

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(autostart);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const initialDemo = useMemo(() => loadDemoState(), []);
  const initialDemoConnections = useMemo(() => createSeedConnections(), []);
  const initialDemoMessages = useMemo(() => createSeedMessages(DEMO_PROFILE.uid), []);

  const [profile, setProfile] = useState<UserProfile | null>(
    autostart ? initialDemo.profile : null
  );
  const [contacts, setContacts] = useState<PeerContact[]>(
    autostart ? initialDemo.contacts : []
  );
  const [classes, setClasses] = useState<ScheduledClass[]>(
    autostart ? initialDemo.classes : []
  );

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

  // Persist demo changes to localStorage
  useEffect(() => {
    if (!isDemoMode || !profile) return;
    try {
      const payload: DemoPersistedState = { profile, contacts, classes };
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [isDemoMode, profile, contacts, classes]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setFirebaseUser(user);
        setIsDemoMode(false);
        try {
          const loadedProfile = await ensureUserProfile(user);
          setProfile(loadedProfile);
        } catch (err) {
          setAuthError(
            err instanceof Error ? err.message : 'Unable to load your user profile.'
          );
        }
      } else {
        setFirebaseUser(null);
        if (!isDemoMode) {
          setProfile(null);
          setContacts([]);
          setClasses([]);
        }
      }
      setAuthReady(true);
    });
    return unsub;
  }, [isDemoMode]);

  // Firestore real-time subscriptions when authenticated with Google
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const unsubContacts = subscribeContacts(firebaseUser.uid, setContacts);
    const unsubClasses = subscribeClasses(firebaseUser.uid, setClasses);
    return () => {
      unsubContacts();
      unsubClasses();
    };
  }, [authReady, firebaseUser]);

  // Live 1-second clock for class countdowns and reminder detection
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const dueReminders = useMemo(() => {
    if (!profile?.notificationsEnabled) return [];
    return getDueReminders(classes, nowMs);
  }, [classes, nowMs, profile?.notificationsEnabled]);

  // Fire browser desktop notification once per due class when permitted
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
      if (firebaseUser) {
        void recordChatMetadata(firebaseUser.uid, msg);
      }
    },
    [firebaseUser]
  );

  const peerEngine = usePeerEngine({
    profile,
    contacts,
    initialConnections: isDemoMode ? initialDemoConnections : [],
    initialMessages: isDemoMode ? initialDemoMessages : {},
    onPersistMessageMetadata: handlePersistMessageMetadata,
  });

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      setIsDemoMode(false);
      const loaded = await ensureUserProfile(result.user);
      setProfile(loaded);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Google sign-in could not be completed.';
      setAuthError(
        message.includes('popup')
          ? 'Sign-in popup was closed or blocked. You can retry or explore in Workspace Demo mode.'
          : message
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleEnterDemo = () => {
    const demo = loadDemoState();
    setIsDemoMode(true);
    setProfile(demo.profile);
    setContacts(demo.contacts);
    setClasses(demo.classes);
    setAuthError(null);
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setIsDemoMode(false);
    setProfile(null);
    setContacts([]);
    setClasses([]);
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
    if (!profile) return;
    if (firebaseUser) {
      await updateUserProfile(firebaseUser.uid, patch);
    }
    setProfile((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const handleAddContact = async (input: {
    peerId: string;
    name: string;
    role: string;
    notes: string;
  }) => {
    if (firebaseUser) {
      await addContactRecord(firebaseUser.uid, { ...input, favorite: false });
      return;
    }
    const newContact: PeerContact = {
      id: `c_${Date.now()}`,
      ownerId: DEMO_PROFILE.uid,
      ...input,
      favorite: false,
    };
    setContacts((prev) => [newContact, ...prev]);
  };

  const handleToggleFavorite = async (contact: PeerContact) => {
    if (firebaseUser) {
      await updateContactFavorite(firebaseUser.uid, contact.id, !contact.favorite);
      return;
    }
    setContacts((prev) =>
      prev.map((c) => (c.id === contact.id ? { ...c, favorite: !c.favorite } : c))
    );
  };

  const handleDeleteContact = async (contactId: string) => {
    if (firebaseUser) {
      await deleteContactRecord(firebaseUser.uid, contactId);
      return;
    }
    setContacts((prev) => prev.filter((c) => c.id !== contactId));
  };

  const handleCreateClass = async (
    input: Omit<
      ScheduledClass,
      'id' | 'ownerId' | 'status' | 'reminderAcked' | 'createdAt' | 'updatedAt'
    >
  ) => {
    if (firebaseUser) {
      await createClassRecord(firebaseUser.uid, input);
      return;
    }
    const newCls: ScheduledClass = {
      id: `cls_${Date.now()}`,
      ownerId: DEMO_PROFILE.uid,
      ...input,
      status: 'scheduled',
      reminderAcked: false,
    };
    setClasses((prev) => [...prev, newCls]);
  };

  const handleUpdateClass = async (
    classId: string,
    input: Omit<
      ScheduledClass,
      'id' | 'ownerId' | 'status' | 'reminderAcked' | 'createdAt' | 'updatedAt'
    >
  ) => {
    if (firebaseUser) {
      await updateClassDetails(firebaseUser.uid, classId, input);
      return;
    }
    setClasses((prev) => prev.map((c) => (c.id === classId ? { ...c, ...input } : c)));
  };

  const handleUpdateClassStatus = async (classId: string, status: ClassStatus) => {
    if (firebaseUser) {
      await updateClassStatus(firebaseUser.uid, classId, status);
      return;
    }
    setClasses((prev) => prev.map((c) => (c.id === classId ? { ...c, status } : c)));
  };

  const handleAckReminder = async (classId: string) => {
    if (firebaseUser) {
      await ackClassReminder(firebaseUser.uid, classId);
      return;
    }
    setClasses((prev) =>
      prev.map((c) => (c.id === classId ? { ...c, reminderAcked: true } : c))
    );
  };

  const handleDeleteClass = async (classId: string) => {
    if (firebaseUser) {
      await deleteClassRecord(firebaseUser.uid, classId);
      return;
    }
    setClasses((prev) => prev.filter((c) => c.id !== classId));
  };

  const handleLoadSampleData = async () => {
    if (!firebaseUser || !profile) return;
    await seedSampleWorkspaceForUser(
      firebaseUser.uid,
      profile.peerId,
      createSeedContacts(firebaseUser.uid),
      createSeedClasses(firebaseUser.uid)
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

  if (!authReady && !isDemoMode) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">Loading Quorum workspace...</div>
      </div>
    );
  }

  if (!profile) {
    return (
      <AuthGate
        onGoogleSignIn={handleGoogleSignIn}
        onEnterDemo={handleEnterDemo}
        authError={authError}
        isSigningIn={isSigningIn}
      />
    );
  }

  const viewTitles: Record<WorkspaceView, string> = {
    overview: 'Workspace Overview',
    connections: 'PeerJS Connections',
    chat: 'Chat & File Transfer',
    schedule: 'Class Schedule & Reminders',
    call: 'Video Studio',
    profile: 'Profile & Settings',
  };

  const activeConnectionsCount = peerEngine.connections.filter(
    (c) => c.state === 'connected'
  ).length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      <SidebarNav
        activeView={activeView}
        onSelectView={setActiveView}
        profile={profile}
        activePeerId={peerEngine.activePeerId}
        activeConnectionsCount={activeConnectionsCount}
        dueRemindersCount={dueReminders.length}
        inCall={Boolean(peerEngine.activeCallPeerId)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Top Header Bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-medium text-slate-500 hidden sm:inline">Quorum</span>
              <span className="text-xs text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-display text-base font-semibold text-slate-900 truncate">
                {viewTitles[activeView]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeView === 'call' ? (
              <button
                type="button"
                onClick={() => setActiveView('schedule')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Class Schedule</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveView('call')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Video className="w-3.5 h-3.5" />
                <span>{peerEngine.activeCallPeerId ? 'Return to Call' : 'Start Call'}</span>
              </button>
            )}
          </div>
        </header>

        {/* Incoming Video Call Banner */}
        {peerEngine.incomingCall && (
          <div
            role="alert"
            className="mx-4 sm:mx-6 mt-4 bg-slate-900 text-white border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3">
              <PhoneIncoming className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <p className="text-sm font-semibold">
                  Incoming PeerJS Video Call from {peerEngine.incomingCall.callerName}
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
            className="mx-4 sm:mx-6 mt-4 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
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
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {activeView === 'overview' && (
            <OverviewView
              connections={peerEngine.connections}
              classes={classes}
              contacts={contacts}
              nowMs={nowMs}
              isDemoMode={isDemoMode}
              onNavigate={setActiveView}
              onQuickConnect={(pid) => peerEngine.connectToPeer(pid)}
              onStartCall={(pid) => handleStartCallAndNavigate(pid, true)}
              onOpenChat={handleOpenChat}
              onLoadSampleData={handleLoadSampleData}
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

          {activeView === 'call' && (
            <VideoCallView
              activeCallPeerId={peerEngine.activeCallPeerId}
              contacts={contacts}
              localStream={peerEngine.localStream}
              remoteStream={peerEngine.remoteStream}
              audioMuted={peerEngine.audioMuted}
              videoMuted={peerEngine.videoMuted}
              screenSharing={peerEngine.screenSharing}
              mediaNotice={peerEngine.mediaNotice}
              messagesByPeer={peerEngine.messagesByPeer}
              onStartCall={peerEngine.startVideoCall}
              onEndCall={peerEngine.endCall}
              onToggleAudio={peerEngine.toggleAudio}
              onToggleVideo={peerEngine.toggleVideo}
              onToggleScreenShare={peerEngine.toggleScreenShare}
              onSendText={peerEngine.sendTextMessage}
              onSendFile={peerEngine.sendFileMessage}
            />
          )}

          {activeView === 'profile' && (
            <ProfileView
              profile={profile}
              isDemoMode={isDemoMode}
              onSaveProfile={handleSaveProfile}
              onGoogleSignIn={handleGoogleSignIn}
              onSignOut={handleSignOut}
            />
          )}
        </main>
      </div>
    </div>
  );
}
