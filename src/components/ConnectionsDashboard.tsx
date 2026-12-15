import { useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Mail,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Unplug,
  UserPlus,
} from 'lucide-react';
import type { ActivePeerConnection, DirectoryEntry, PeerContact } from '../types/workspace';
import { computeLatencyLabel, formatBytes } from '../utils/transfer';
import { isValidEmailFormat, normalizeEmail, validateContactForm } from '../utils/validation';

interface ConnectionsDashboardProps {
  signalingState: 'idle' | 'connecting' | 'ready' | 'offline';
  activePeerId: string;
  signalingError: string | null;
  connections: ActivePeerConnection[];
  contacts: PeerContact[];
  onReconnectSignaling: () => void;
  onConnectPeer: (peerId: string, meta?: { name?: string; role?: string }) => void;
  onDisconnectPeer: (peerId: string) => void;
  onPingPeer: (peerId: string) => void;
  onLookupByEmail: (email: string) => Promise<DirectoryEntry | null>;
  onAddContact: (input: {
    peerId: string;
    name: string;
    email: string;
    role: string;
    notes: string;
    avatarUrl?: string;
  }) => Promise<void>;
  onToggleFavorite: (contact: PeerContact) => Promise<void>;
  onDeleteContact: (contactId: string) => Promise<void>;
  onOpenChat: (peerId: string) => void;
  onStartCall: (peerId: string) => void;
}

export function ConnectionsDashboard({
  signalingState,
  activePeerId,
  signalingError,
  connections,
  contacts,
  onReconnectSignaling,
  onConnectPeer,
  onDisconnectPeer,
  onPingPeer,
  onLookupByEmail,
  onAddContact,
  onToggleFavorite,
  onDeleteContact,
  onOpenChat,
  onStartCall,
}: ConnectionsDashboardProps) {
  const [addMode, setAddMode] = useState<'email' | 'peerId'>('email');
  const [emailInput, setEmailInput] = useState('');
  const [emailNotesInput, setEmailNotesInput] = useState('');
  const [peerIdInput, setPeerIdInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [roleInput, setRoleInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'connected' | 'disconnected'>('all');

  const handleCopyMyId = async () => {
    try {
      await navigator.clipboard.writeText(activePeerId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleAddByEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = normalizeEmail(emailInput);
    if (!isValidEmailFormat(email)) {
      setFormError('Enter a valid email address.');
      return;
    }

    setFormError(null);
    setFormNotice(null);
    setSubmitting(true);
    try {
      const entry = await onLookupByEmail(email);
      if (!entry) {
        setFormError('No user found with that email yet. Ask them to sign in once, or add by Peer ID.');
        return;
      }

      if (contacts.some((c) => c.peerId === entry.peerId)) {
        onConnectPeer(entry.peerId, { name: entry.displayName, role: entry.role });
        setFormNotice(`Connected to ${entry.displayName} (${entry.peerId}).`);
        setEmailInput('');
        setEmailNotesInput('');
        return;
      }

      await onAddContact({
        peerId: entry.peerId,
        name: entry.displayName,
        email,
        role: entry.role || 'Member',
        notes: emailNotesInput.trim(),
        avatarUrl: entry.photoURL || undefined,
      });
      onConnectPeer(entry.peerId, { name: entry.displayName, role: entry.role });
      setFormNotice(`Added ${entry.displayName} (${entry.peerId}).`);
      setEmailInput('');
      setEmailNotesInput('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to find or add user right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddByPeerId = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateContactForm({
      peerId: peerIdInput,
      name: nameInput,
      email: '',
      role: roleInput,
      notes: notesInput,
    });

    if (!validation.ok || !validation.sanitized) {
      setFormError(validation.error || 'Please check the peer details.');
      return;
    }

    setFormError(null);
    setFormNotice(null);
    setSubmitting(true);
    try {
      await onAddContact(validation.sanitized);
      onConnectPeer(validation.sanitized.peerId, {
        name: validation.sanitized.name,
        role: validation.sanitized.role,
      });
      setFormNotice(`Added ${validation.sanitized.name} (${validation.sanitized.peerId}).`);
      setPeerIdInput('');
      setNameInput('');
      setRoleInput('');
      setNotesInput('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to add contact right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredConnections = connections.filter((conn) => {
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'connected' && conn.state === 'connected') ||
      (statusFilter === 'disconnected' && conn.state !== 'connected');
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      conn.name.toLowerCase().includes(q) ||
      conn.peerId.toLowerCase().includes(q) ||
      conn.role.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const filteredContacts = contacts.filter((c) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.peerId.toLowerCase().includes(q) ||
      (c.email || '').toLowerCase().includes(q) ||
      c.role.toLowerCase().includes(q)
    );
  });

  const signalingLabels: Record<typeof signalingState, string> = {
    idle: 'Initializing',
    connecting: 'Connecting',
    ready: 'Ready',
    offline: 'Offline',
  };

  return (
    <div className="space-y-5">
      {/* Add Contact via Email or Peer ID */}
      <section className="bg-white border border-[#E4E8F0] rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EEF1F6] pb-3.5">
          <div className="flex items-center gap-3">
            <h1 className="font-display text-base font-semibold text-[#131619]">Add Contact</h1>
            <div className="flex items-center gap-1 p-1 bg-[#F3F5F8] rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setAddMode('email');
                  setFormError(null);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  addMode === 'email'
                    ? 'bg-white text-[#131619] shadow-xs'
                    : 'text-[#5B6472] hover:text-[#131619]'
                }`}
              >
                By Email
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddMode('peerId');
                  setFormError(null);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  addMode === 'peerId'
                    ? 'bg-white text-[#131619] shadow-xs'
                    : 'text-[#5B6472] hover:text-[#131619]'
                }`}
              >
                By 4-Digit Code
              </button>
            </div>
          </div>

          <div className="text-xs text-[#5B6472] flex items-center gap-2 shrink-0">
            <Activity
              className={`w-3.5 h-3.5 ${
                signalingState === 'ready' ? 'text-emerald-600' : 'text-amber-600'
              }`}
            />
            <span>{signalingLabels[signalingState]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[#131619]">{activePeerId}</span>
            <button
              type="button"
              onClick={() => void handleCopyMyId()}
              aria-label="Copy my Peer ID"
              className="p-1 text-[#0B5CFF] hover:bg-[#EBF3FF] rounded cursor-pointer"
            >
              {copiedId ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
            {signalingState === 'offline' && (
              <button
                type="button"
                onClick={onReconnectSignaling}
                className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium text-[#0B5CFF] bg-[#EBF3FF] hover:bg-[#DCEAFE] rounded cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Reconnect</span>
              </button>
            )}
          </div>
        </div>

        {signalingError && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            {signalingError}
          </p>
        )}

        {addMode === 'email' ? (
          <form onSubmit={(e) => void handleAddByEmail(e)} className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            <div className="md:col-span-6">
              <label htmlFor="add-email" className="block text-xs font-medium text-[#131619] mb-1">
                User Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#7A8494] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="add-email"
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="colleague@company.com"
                  className="w-full pl-9 pr-3 py-2 text-sm bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
                />
              </div>
            </div>

            <div className="md:col-span-4">
              <label htmlFor="add-email-notes" className="block text-xs font-medium text-[#131619] mb-1">
                Notes (optional)
              </label>
              <input
                id="add-email-notes"
                type="text"
                value={emailNotesInput}
                onChange={(e) => setEmailNotesInput(e.target.value)}
                placeholder="CS 402 / Team"
                className="w-full px-3 py-2 text-sm bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
              />
            </div>

            <div className="md:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <UserPlus className="w-4 h-4" />
                <span>{submitting ? 'Finding...' : 'Add User'}</span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={(e) => void handleAddByPeerId(e)} className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            <div className="md:col-span-3">
              <label htmlFor="add-peer-id" className="block text-xs font-medium text-[#131619] mb-1">
                4-Digit Code
              </label>
              <input
                id="add-peer-id"
                type="text"
                inputMode="numeric"
                value={peerIdInput}
                onChange={(e) => setPeerIdInput(e.target.value)}
                placeholder="4829"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="add-peer-name" className="block text-xs font-medium text-[#131619] mb-1">
                Display Name
              </label>
              <input
                id="add-peer-name"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Alex Rivera"
                className="w-full px-3 py-2 text-sm bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="add-peer-role" className="block text-xs font-medium text-[#131619] mb-1">
                Role
              </label>
              <input
                id="add-peer-role"
                type="text"
                value={roleInput}
                onChange={(e) => setRoleInput(e.target.value)}
                placeholder="Member"
                className="w-full px-3 py-2 text-sm bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="add-peer-notes" className="block text-xs font-medium text-[#131619] mb-1">
                Notes
              </label>
              <input
                id="add-peer-notes"
                type="text"
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder="CS 402"
                className="w-full px-3 py-2 text-sm bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
              />
            </div>

            <div className="md:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <UserPlus className="w-4 h-4" />
                <span>{submitting ? 'Adding...' : 'Add & Connect'}</span>
              </button>
            </div>
          </form>
        )}

        {formError && (
          <p role="alert" className="text-xs text-red-700">
            {formError}
          </p>
        )}
        {formNotice && (
          <p role="status" className="text-xs text-emerald-700">
            {formNotice}
          </p>
        )}
      </section>

      {/* Active Connections Table */}
      <section className="bg-white border border-[#E4E8F0] rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-[#E4E8F0] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h2 className="font-display text-base font-semibold text-[#131619]">
            Active Connections
          </h2>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#7A8494] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Filter peers"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search peers..."
                className="pl-8 pr-3 py-1.5 text-xs bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#F3F5F8] rounded-lg">
              {(['all', 'connected', 'disconnected'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === tab
                      ? 'bg-white text-[#131619] shadow-xs'
                      : 'text-[#5B6472] hover:text-[#131619]'
                  }`}
                >
                  {tab === 'all' ? 'All' : tab === 'connected' ? 'Connected' : 'Disconnected'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredConnections.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#5B6472]">
            No active connections yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4E8F0] bg-[#FAFBFD] text-xs font-medium text-[#5B6472]">
                  <th className="py-3 px-4">Peer</th>
                  <th className="py-3 px-4">Peer ID</th>
                  <th className="py-3 px-4">State</th>
                  <th className="py-3 px-4 text-right">RTT</th>
                  <th className="py-3 px-4 text-right">Volume</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1F6] text-sm">
                {filteredConnections.map((conn) => (
                  <tr key={conn.peerId} className="hover:bg-[#F9FBFD] transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#131619]">{conn.name}</p>
                      <p className="text-xs text-[#5B6472]">{conn.role}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#5B6472]">
                      {conn.peerId}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={`font-medium ${
                          conn.state === 'connected'
                            ? 'text-emerald-700'
                            : conn.state === 'connecting'
                              ? 'text-amber-700'
                              : 'text-[#7A8494]'
                        }`}
                      >
                        {conn.state === 'connected'
                          ? conn.mediaActive
                            ? 'Media + Data'
                            : 'Connected'
                          : conn.state === 'connecting'
                            ? 'Connecting...'
                            : 'Disconnected'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-[#5B6472] tabular-nums">
                      {computeLatencyLabel(conn.latencyMs)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-[#5B6472] tabular-nums">
                      {formatBytes(conn.bytesTransferred)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onPingPeer(conn.peerId)}
                          aria-label={`Ping ${conn.name}`}
                          className="p-1.5 text-[#5B6472] hover:text-[#131619] hover:bg-[#F3F5F8] rounded-md transition-colors cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenChat(conn.peerId)}
                          aria-label={`Message ${conn.name}`}
                          className="p-1.5 text-[#5B6472] hover:text-[#0B5CFF] hover:bg-[#EBF3FF] rounded-md transition-colors cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall(conn.peerId)}
                          aria-label={`Call ${conn.name}`}
                          className="p-1.5 text-[#5B6472] hover:text-[#0B5CFF] hover:bg-[#EBF3FF] rounded-md transition-colors cursor-pointer"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                        </button>
                        {conn.state === 'connected' ? (
                          <button
                            type="button"
                            onClick={() => onDisconnectPeer(conn.peerId)}
                            aria-label={`Disconnect ${conn.name}`}
                            className="p-1.5 text-[#5B6472] hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          >
                            <Unplug className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onConnectPeer(conn.peerId, { name: conn.name, role: conn.role })
                            }
                            className="px-2.5 py-1 text-xs font-medium text-[#0B5CFF] bg-[#EBF3FF] hover:bg-[#DCEAFE] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Reconnect
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Contacts Directory */}
      <section className="bg-white border border-[#E4E8F0] rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-[#131619]">Contacts</h2>
          <span className="text-xs font-mono text-[#5B6472] tabular-nums">
            {filteredContacts.length}
          </span>
        </div>

        {filteredContacts.length === 0 ? (
          <p className="text-sm text-[#5B6472] py-4">No saved contacts yet.</p>
        ) : (
          <div className="divide-y divide-[#EEF1F6]">
            {filteredContacts.map((contact) => {
              const live = connections.find(
                (c) => c.peerId === contact.peerId && c.state === 'connected'
              );
              return (
                <div
                  key={contact.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {contact.avatarUrl ? (
                      <img
                        src={contact.avatarUrl}
                        alt={contact.name}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-xl object-cover border border-[#E4E8F0] shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-[#EBF3FF] text-[#0B5CFF] flex items-center justify-center text-xs font-semibold shrink-0">
                        {contact.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-[#131619] truncate">
                          {contact.name}
                        </p>
                        <span className="text-xs text-[#9AA4B2]">·</span>
                        <span className="text-xs text-[#5B6472] truncate">{contact.role}</span>
                      </div>
                      <p className="text-xs font-mono text-[#5B6472] truncate">
                        {contact.peerId}
                        {contact.email ? ` · ${contact.email}` : ''}
                        {contact.notes ? ` · ${contact.notes}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onToggleFavorite(contact)}
                      aria-label={
                        contact.favorite
                          ? `Unfavorite ${contact.name}`
                          : `Favorite ${contact.name}`
                      }
                      className={`p-2 rounded-lg transition-colors cursor-pointer ${
                        contact.favorite
                          ? 'text-amber-500 bg-amber-50'
                          : 'text-[#9AA4B2] hover:text-[#131619] hover:bg-[#F3F5F8]'
                      }`}
                    >
                      <Star className="w-4 h-4" fill={contact.favorite ? 'currentColor' : 'none'} />
                    </button>

                    {!live && (
                      <button
                        type="button"
                        onClick={() =>
                          onConnectPeer(contact.peerId, {
                            name: contact.name,
                            role: contact.role,
                          })
                        }
                        className="px-3 py-1.5 text-xs font-medium text-[#131619] bg-[#F3F5F8] hover:bg-[#E7EBF2] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Connect
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenChat(contact.peerId)}
                      className="px-3 py-1.5 text-xs font-medium text-[#0B5CFF] bg-[#EBF3FF] hover:bg-[#DCEAFE] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Chat
                    </button>

                    <button
                      type="button"
                      onClick={() => onStartCall(contact.peerId)}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Meet
                    </button>

                    <button
                      type="button"
                      onClick={() => void onDeleteContact(contact.id)}
                      aria-label={`Remove ${contact.name}`}
                      className="p-2 text-[#9AA4B2] hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
