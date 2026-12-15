import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type User } from 'firebase/auth';
import { BellRing, PhoneIncoming, PhoneOff, Video, WifiOff, X } from 'lucide-react';
import {
  ackClassReminder,
  addContactRecord,
  clearWhiteboardElements,
  createClassRecord,
  createWhiteboardRecord,
  deleteClassRecord,
  deleteContactRecord,
  deleteWhiteboardElement,
  deleteWhiteboardRecord,
  loadRecentMeetingNotes,
  loadRecentMessages,
  loadWhiteboardElements,
  lookupUserByEmail,
  recordChatMetadata,
  renameWhiteboardRecord,
  saveMeetingNoteRecord,
  saveWhiteboardElement,
  subscribeClasses,
  subscribeContacts,
  subscribeWhiteboards,
  updateClassDetails,
  updateClassStatus,
  updateContactFavorite,
  updateUserProfile,
} from '../services/firestoreService';
import type {
  ClassStatus,
  MeetingNote,
  PeerContact,
  ScheduledClass,
  UserProfile,
  Whiteboard,
  WhiteboardElement,
  WorkspaceView,
} from '../types/workspace';
import {
  loadLocalMeetingNotes,
  loadWorkspacePrefs,
  mergeMeetingNotes,
  saveLocalMeetingNote,
  saveWorkspacePrefs,
} from '../utils/persistence';
import { getDueReminders } from '../utils/scheduling';
import { extractJoinPeerIdFromUrl, type PeerWirePacket } from '../utils/transfer';
import { sanitizePeerId, sanitizePeerWhiteboardElement } from '../utils/validation';
import { usePeerEngine } from '../hooks/usePeerEngine';
import { TopNav } from './TopNav';
import { OverviewView } from './OverviewView';
import type { ToastTone } from './ToastBanner';

const ConnectionsDashboard = lazy(() =>
  import('./ConnectionsDashboard').then((m) => ({ default: m.ConnectionsDashboard }))
);
const ChatFileView = lazy(() =>
  import('./ChatFileView').then((m) => ({ default: m.ChatFileView }))
);
const ScheduleView = lazy(() =>
  import('./ScheduleView').then((m) => ({ default: m.ScheduleView }))
);
const VideoCallView = lazy(() =>
  import('./VideoCallView').then((m) => ({ default: m.VideoCallView }))
);
const WhiteboardView = lazy(() =>
  import('./WhiteboardView').then((m) => ({ default: m.WhiteboardView }))
);
const ProfileView = lazy(() =>
  import('./ProfileView').then((m) => ({ default: m.ProfileView }))
);

interface AuthenticatedWorkspaceProps {
  firebaseUser: User;
  profile: UserProfile;
  isOnline: boolean;
  onUpdateProfileState: (updater: (prev: UserProfile | null) => UserProfile | null) => void;
  onSignOut: () => Promise<void>;
  pushToast: (tone: ToastTone, message: string) => void;
  formatAppError: (err: unknown, fallback: string) => string;
}

function ViewFallback() {
  return (
    <div className="bg-white border border-[#E4E8F0] rounded-2xl p-12 flex items-center justify-center">
      <div className="w-5 h-5 rounded-full border-2 border-[#0B5CFF] border-t-transparent animate-spin" />
    </div>
  );
}

export function AuthenticatedWorkspace({
  firebaseUser,
  profile,
  isOnline,
  onUpdateProfileState,
  onSignOut,
  pushToast,
  formatAppError,
}: AuthenticatedWorkspaceProps) {
  const initialPrefs = useMemo(() => loadWorkspacePrefs(firebaseUser.uid), [firebaseUser.uid]);
  const [contacts, setContacts] = useState<PeerContact[]>([]);
  const [classes, setClasses] = useState<ScheduledClass[]>([]);
  const [boards, setBoards] = useState<Whiteboard[]>([]);
  const [boardsLoaded, setBoardsLoaded] = useState(false);
  const [activeBoardId, setActiveBoardId] = useState<string | null>(initialPrefs.activeBoardId);
  const [boardElements, setBoardElements] = useState<WhiteboardElement[]>([]);
  const [loadingElements, setLoadingElements] = useState(false);
  const [syncPeerId, setSyncPeerId] = useState<string>('all');
  const [savedNotes, setSavedNotes] = useState<MeetingNote[]>(() =>
    loadLocalMeetingNotes(firebaseUser.uid)
  );
  const [autoNotesEnabled, setAutoNotesEnabled] = useState<boolean>(
    initialPrefs.autoNotesEnabled
  );

  const [activeView, setActiveView] = useState<WorkspaceView>(initialPrefs.activeView);
  const [selectedChatPeerId, setSelectedChatPeerId] = useState<string | null>(
    initialPrefs.selectedChatPeerId
  );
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
  const hydratedMessagesUidRef = useRef<string | null>(null);
  const pendingJoinRef = useRef<string | null>(
    typeof window !== 'undefined' ? extractJoinPeerIdFromUrl(window.location.search) : null
  );
  const activeBoardIdRef = useRef<string | null>(null);
  const boardElementsRef = useRef<WhiteboardElement[]>([]);
  const firebaseUserRef = useRef<User>(firebaseUser);

  activeBoardIdRef.current = activeBoardId;
  boardElementsRef.current = boardElements;
  firebaseUserRef.current = firebaseUser;

  useEffect(() => {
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
  }, [firebaseUser.uid]);

  useEffect(() => {
    if (boards.length > 0 && (!activeBoardId || !boards.some((b) => b.id === activeBoardId))) {
      setActiveBoardId(boards[0].id);
    } else if (boards.length === 0) {
      setActiveBoardId(null);
      setBoardElements([]);
    }
  }, [boards, activeBoardId]);

  useEffect(() => {
    if (
      activeView === 'whiteboard' &&
      boardsLoaded &&
      boards.length === 0 &&
      !autoCreatedBoardRef.current
    ) {
      autoCreatedBoardRef.current = true;
      void createWhiteboardRecord(firebaseUser.uid, 'Main Whiteboard')
        .then((id) => {
          setActiveBoardId(id);
        })
        .catch((err) => {
          autoCreatedBoardRef.current = false;
          pushToast('error', formatAppError(err, 'Unable to initialize whiteboard.'));
        });
    }
  }, [activeView, firebaseUser.uid, boardsLoaded, boards.length, formatAppError, pushToast]);

  useEffect(() => {
    if (!activeBoardId) {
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
      .catch((err) => {
        if (!cancelled) {
          pushToast('error', formatAppError(err, 'Unable to load whiteboard elements.'));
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
  }, [firebaseUser.uid, activeBoardId, formatAppError, pushToast]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const dueReminders = useMemo(() => {
    if (!profile.notificationsEnabled) return [];
    return getDueReminders(classes, nowMs);
  }, [classes, nowMs, profile.notificationsEnabled]);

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
      void recordChatMetadata(firebaseUserRef.current.uid, msg).catch((err) => {
        pushToast('error', formatAppError(err, 'Unable to save message history.'));
      });
    },
    [formatAppError, pushToast]
  );

  const handleIncomingWhiteboardPacket = useCallback(
    (packet: PeerWirePacket) => {
      const user = firebaseUserRef.current;
      const boardId = activeBoardIdRef.current;

      if (packet.type === 'wb-add' && packet.element) {
        const sanitized = sanitizePeerWhiteboardElement(
          packet.element,
          user.uid,
          boardId || 'local'
        );
        if (!sanitized) return;
        setBoardElements((prev) =>
          prev.some((item) => item.id === sanitized.id) ? prev : [...prev, sanitized]
        );
        if (boardId) {
          void saveWhiteboardElement(user.uid, boardId, sanitized).catch((err) => {
            pushToast('error', formatAppError(err, 'Unable to sync whiteboard element.'));
          });
        }
        return;
      }

      if (packet.type === 'wb-remove' && packet.elementId) {
        const targetId = sanitizePeerId(packet.elementId);
        if (!targetId) return;
        setBoardElements((prev) => prev.filter((item) => item.id !== targetId));
        if (boardId) {
          void deleteWhiteboardElement(user.uid, boardId, targetId).catch((err) => {
            pushToast('error', formatAppError(err, 'Unable to remove whiteboard element.'));
          });
        }
        return;
      }

      if (packet.type === 'wb-clear') {
        const ids = boardElementsRef.current.map((e) => e.id);
        setBoardElements([]);
        if (boardId && ids.length > 0) {
          void clearWhiteboardElements(user.uid, boardId, ids).catch((err) => {
            pushToast('error', formatAppError(err, 'Unable to clear whiteboard.'));
          });
        }
      }
    },
    [formatAppError, pushToast]
  );

  const peerEngine = usePeerEngine({
    profile,
    contacts,
    initialCaptionsEnabled: initialPrefs.captionsEnabled,
    initialCaptionLanguage: initialPrefs.captionLanguage,
    onPersistMessageMetadata: handlePersistMessageMetadata,
    onWhiteboardPacket: handleIncomingWhiteboardPacket,
    onNotify: pushToast,
  });

  useEffect(() => {
    saveWorkspacePrefs(firebaseUser.uid, {
      activeView,
      selectedChatPeerId,
      activeBoardId,
      captionsEnabled: peerEngine.captionsEnabled,
      captionLanguage: peerEngine.captionLanguage,
      autoNotesEnabled,
    });
  }, [
    activeBoardId,
    activeView,
    autoNotesEnabled,
    firebaseUser.uid,
    peerEngine.captionLanguage,
    peerEngine.captionsEnabled,
    selectedChatPeerId,
  ]);

  useEffect(() => {
    const localNotes = loadLocalMeetingNotes(firebaseUser.uid);
    setSavedNotes(localNotes);
    let cancelled = false;
    void loadRecentMeetingNotes(firebaseUser.uid)
      .then((remoteNotes) => {
        if (cancelled) return;
        const merged = mergeMeetingNotes(localNotes, remoteNotes);
        setSavedNotes(merged);
        merged.forEach((n) => saveLocalMeetingNote(firebaseUser.uid, n));
      })
      .catch(() => {
        // Offline or cache-only fallback keeps localStorage notes intact
      });
    return () => {
      cancelled = true;
    };
  }, [firebaseUser.uid]);

  useEffect(() => {
    if (hydratedMessagesUidRef.current === firebaseUser.uid) return;
    hydratedMessagesUidRef.current = firebaseUser.uid;
    void loadRecentMessages(firebaseUser.uid)
      .then((msgs) => {
        peerEngine.hydrateMessages(msgs);
      })
      .catch((err) => {
        pushToast('error', formatAppError(err, 'Unable to restore previous chat messages.'));
      });
  }, [firebaseUser.uid, peerEngine, formatAppError, pushToast]);

  useEffect(() => {
    const targetPeerId = pendingJoinRef.current;
    if (!targetPeerId || peerEngine.signalingState !== 'ready') {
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
  }, [peerEngine]);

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
    try {
      await updateUserProfile(firebaseUser.uid, patch, profile.email);
      onUpdateProfileState((prev) => (prev ? { ...prev, ...patch } : prev));
      pushToast('success', 'Workspace profile saved.');
    } catch (err) {
      pushToast('error', formatAppError(err, 'Could not save profile changes.'));
      throw err;
    }
  };

  const handleAddContact = async (input: {
    peerId: string;
    name: string;
    email: string;
    role: string;
    notes: string;
    avatarUrl?: string;
  }) => {
    try {
      await addContactRecord(firebaseUser.uid, {
        peerId: input.peerId,
        name: input.name,
        email: input.email,
        role: input.role,
        notes: input.notes,
        favorite: false,
      });
      pushToast('success', `Saved ${input.name} (${input.peerId}).`);
    } catch (err) {
      pushToast('error', formatAppError(err, 'Could not save contact.'));
      throw err;
    }
  };

  const handleToggleFavorite = async (contact: PeerContact) => {
    try {
      await updateContactFavorite(firebaseUser.uid, contact.id, !contact.favorite);
    } catch (err) {
      pushToast('error', formatAppError(err, 'Could not update favorite status.'));
    }
  };

  const handleDeleteContact = async (contactId: string) => {
    try {
      await deleteContactRecord(firebaseUser.uid, contactId);
      pushToast('info', 'Contact removed.');
    } catch (err) {
      pushToast('error', formatAppError(err, 'Could not delete contact.'));
    }
  };

  const handleCreateClass = async (
    input: Omit<
      ScheduledClass,
      'id' | 'ownerId' | 'status' | 'reminderAcked' | 'createdAt' | 'updatedAt'
    >
  ) => {
    try {
      await createClassRecord(firebaseUser.uid, input);
      pushToast('success', `Scheduled "${input.title}".`);
    } catch (err) {
      pushToast('error', formatAppError(err, 'Could not schedule meeting.'));
      throw err;
    }
  };

  const handleUpdateClass = async (
    classId: string,
    input: Omit<
      ScheduledClass,
      'id' | 'ownerId' | 'status' | 'reminderAcked' | 'createdAt' | 'updatedAt'
    >
  ) => {
    try {
      await updateClassDetails(firebaseUser.uid, classId, input);
      pushToast('success', `Updated "${input.title}".`);
    } catch (err) {
      pushToast('error', formatAppError(err, 'Could not update meeting details.'));
      throw err;
    }
  };

  const handleUpdateClassStatus = async (classId: string, status: ClassStatus) => {
    try {
      await updateClassStatus(firebaseUser.uid, classId, status);
    } catch (err) {
      pushToast('error', formatAppError(err, 'Could not update meeting status.'));
    }
  };

  const handleAckReminder = async (classId: string) => {
    try {
      await ackClassReminder(firebaseUser.uid, classId);
    } catch (err) {
      pushToast('error', formatAppError(err, 'Could not dismiss reminder.'));
    }
  };

  const handleDeleteClass = async (classId: string) => {
    try {
      await deleteClassRecord(firebaseUser.uid, classId);
      pushToast('info', 'Scheduled session deleted.');
    } catch (err) {
      pushToast('error', formatAppError(err, 'Could not delete scheduled session.'));
    }
  };

  const handleCreateBoard = async (title: string) => {
    try {
      const id = await createWhiteboardRecord(firebaseUser.uid, title);
      setActiveBoardId(id);
      pushToast('success', `Created whiteboard "${title}".`);
    } catch (err) {
      pushToast('error', formatAppError(err, 'Could not create whiteboard.'));
      throw err;
    }
  };

  const handleRenameBoard = async (boardId: string, title: string) => {
    try {
      await renameWhiteboardRecord(firebaseUser.uid, boardId, title);
      pushToast('success', 'Whiteboard renamed.');
    } catch (err) {
      pushToast('error', formatAppError(err, 'Could not rename whiteboard.'));
      throw err;
    }
  };

  const handleDeleteBoard = async (boardId: string) => {
    try {
      await deleteWhiteboardRecord(firebaseUser.uid, boardId);
      pushToast('info', 'Whiteboard deleted.');
    } catch (err) {
      pushToast('error', formatAppError(err, 'Could not delete whiteboard.'));
    }
  };

  const handleAddWhiteboardElement = async (element: WhiteboardElement) => {
    if (!activeBoardId) return;
    setBoardElements((prev) => [...prev, element]);
    try {
      await saveWhiteboardElement(firebaseUser.uid, activeBoardId, element);
      peerEngine.broadcastWhiteboardPacket(
        {
          type: 'wb-add',
          boardId: activeBoardId,
          element,
        },
        syncPeerId === 'all' ? undefined : syncPeerId
      );
    } catch (err) {
      pushToast('error', formatAppError(err, 'Could not save whiteboard stroke.'));
    }
  };

  const handleDeleteWhiteboardElement = async (elementId: string) => {
    if (!activeBoardId) return;
    setBoardElements((prev) => prev.filter((e) => e.id !== elementId));
    try {
      await deleteWhiteboardElement(firebaseUser.uid, activeBoardId, elementId);
      peerEngine.broadcastWhiteboardPacket(
        {
          type: 'wb-remove',
          boardId: activeBoardId,
          elementId,
        },
        syncPeerId === 'all' ? undefined : syncPeerId
      );
    } catch (err) {
      pushToast('error', formatAppError(err, 'Could not remove whiteboard element.'));
    }
  };

  const handleClearWhiteboard = async () => {
    if (!activeBoardId) return;
    const ids = boardElements.map((e) => e.id);
    if (ids.length === 0) return;
    setBoardElements([]);
    try {
      await clearWhiteboardElements(firebaseUser.uid, activeBoardId, ids);
      peerEngine.broadcastWhiteboardPacket(
        {
          type: 'wb-clear',
          boardId: activeBoardId,
        },
        syncPeerId === 'all' ? undefined : syncPeerId
      );
    } catch (err) {
      pushToast('error', formatAppError(err, 'Could not clear whiteboard.'));
    }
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

  const handleSaveMeetingNote = useCallback(
    async (note: MeetingNote) => {
      const updated = saveLocalMeetingNote(firebaseUser.uid, note);
      setSavedNotes(updated);
      try {
        await saveMeetingNoteRecord(firebaseUser.uid, note);
        pushToast('success', `Saved meeting notes "${note.title}".`);
      } catch (err) {
        pushToast(
          'error',
          formatAppError(err, 'Saved locally; cloud note sync will retry when online.')
        );
      }
    },
    [firebaseUser.uid, formatAppError, pushToast]
  );

  const handleOpenChat = (peerId: string) => {
    setSelectedChatPeerId(peerId);
    setActiveView('chat');
  };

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

        {!isOnline && (
          <div
            role="alert"
            className="mx-auto max-w-6xl w-[calc(100%-2rem)] sm:w-[calc(100%-3rem)] mt-4 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5 flex items-center gap-2.5 text-xs font-medium text-red-800"
          >
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>You are offline. Peer connections and cloud sync will resume when reconnected.</span>
          </div>
        )}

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

          <Suspense fallback={<ViewFallback />}>
            {activeView === 'connections' && (
              <ConnectionsDashboard
                signalingState={peerEngine.signalingState}
                activePeerId={peerEngine.activePeerId}
                signalingError={peerEngine.signalingError}
                connections={peerEngine.connections}
                contacts={contacts}
                onReconnectSignaling={peerEngine.reconnectSignaling}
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
                ownerId={firebaseUser.uid}
                selfPeerId={peerEngine.activePeerId || profile.peerId}
                selfName={profile.displayName}
                activeCallPeerId={peerEngine.activeCallPeerId}
                contacts={contacts}
                connections={peerEngine.connections}
                localStream={peerEngine.localStream}
                remoteParticipants={peerEngine.remoteParticipants}
                screenStream={peerEngine.screenStream}
                audioMuted={peerEngine.audioMuted}
                videoMuted={peerEngine.videoMuted}
                screenSharing={peerEngine.screenSharing}
                handRaised={peerEngine.handRaised}
                reactions={peerEngine.reactions}
                captionsEnabled={peerEngine.captionsEnabled}
                captionsSupported={peerEngine.captionsSupported}
                captionLanguage={peerEngine.captionLanguage}
                captionsError={peerEngine.captionsError}
                captions={peerEngine.captions}
                interimCaption={peerEngine.interimCaption}
                autoNotesEnabled={autoNotesEnabled}
                savedNotes={savedNotes}
                audioDevices={peerEngine.audioDevices}
                videoDevices={peerEngine.videoDevices}
                selectedAudioDeviceId={peerEngine.selectedAudioDeviceId}
                selectedVideoDeviceId={peerEngine.selectedVideoDeviceId}
                isRecording={peerEngine.isRecording}
                mediaNotice={peerEngine.mediaNotice}
                messagesByPeer={peerEngine.messagesByPeer}
                onStartInstantMeeting={peerEngine.startInstantMeeting}
                onStartCall={peerEngine.startVideoCall}
                onEndCall={(latestNote) => {
                  if (latestNote) {
                    void handleSaveMeetingNote(latestNote);
                  }
                  peerEngine.endCall();
                }}
                onToggleAudio={peerEngine.toggleAudio}
                onToggleVideo={peerEngine.toggleVideo}
                onToggleScreenShare={peerEngine.toggleScreenShare}
                onSwitchAudioDevice={peerEngine.switchAudioDevice}
                onSwitchVideoDevice={peerEngine.switchVideoDevice}
                onToggleHandRaise={peerEngine.toggleHandRaise}
                onSendReaction={peerEngine.sendReaction}
                onToggleRecording={peerEngine.toggleRecording}
                onToggleCaptions={peerEngine.toggleCaptions}
                onChangeCaptionLanguage={peerEngine.setCaptionLanguage}
                onToggleAutoNotes={() => setAutoNotesEnabled((prev) => !prev)}
                onAddManualNote={peerEngine.addManualNoteSegment}
                onSaveMeetingNote={handleSaveMeetingNote}
                onSendText={peerEngine.sendMeetingChatMessage}
                onSendFile={peerEngine.sendMeetingFileMessage}
                onOpenWhiteboard={() => setActiveView('whiteboard')}
              />
            )}

            {activeView === 'profile' && (
              <ProfileView
                profile={profile}
                googlePhotoUrl={firebaseUser.photoURL}
                onSaveProfile={handleSaveProfile}
                onSignOut={onSignOut}
              />
            )}
          </Suspense>
        </main>
      </div>
    </div>
  );
}
