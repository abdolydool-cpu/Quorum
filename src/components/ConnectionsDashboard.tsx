import { useState } from 'react';
import {
  Activity,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Unplug,
  UserPlus,
} from 'lucide-react';
import type { ActivePeerConnection, PeerContact } from '../types/workspace';
import { computeLatencyLabel, formatBytes } from '../utils/transfer';
import { validateContactForm } from '../utils/validation';

interface ConnectionsDashboardProps {
  signalingState: 'idle' | 'connecting' | 'ready' | 'offline';
  activePeerId: string;
  signalingError: string | null;
  connections: ActivePeerConnection[];
  contacts: PeerContact[];
  onConnectPeer: (peerId: string, meta?: { name?: string; role?: string }) => void;
  onDisconnectPeer: (peerId: string) => void;
  onPingPeer: (peerId: string) => void;
  onAddContact: (input: { peerId: string; name: string; role: string; notes: string }) => Promise<void>;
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
  onConnectPeer,
  onDisconnectPeer,
  onPingPeer,
  onAddContact,
  onToggleFavorite,
  onDeleteContact,
  onOpenChat,
  onStartCall,
}: ConnectionsDashboardProps) {
  const [peerIdInput, setPeerIdInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [roleInput, setRoleInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'connected' | 'disconnected'>('all');

  const handleAddAndConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateContactForm({
      peerId: peerIdInput,
      name: nameInput,
      role: roleInput,
      notes: notesInput,
    });

    if (!validation.ok || !validation.sanitized) {
      setFormError(validation.error || 'Please check the peer details.');
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      await onAddContact(validation.sanitized);
      onConnectPeer(validation.sanitized.peerId, {
        name: validation.sanitized.name,
        role: validation.sanitized.role,
      });
      setPeerIdInput('');
      setNameInput('');
      setRoleInput('');
      setNotesInput('');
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
      c.role.toLowerCase().includes(q)
    );
  });

  const signalingLabels: Record<typeof signalingState, string> = {
    idle: 'Initializing PeerJS',
    connecting: 'Connecting to signaling server',
    ready: 'Signaling Ready',
    offline: 'Signaling Offline (Demo Peers Active)',
  };

  return (
    <div className="space-y-6">
      {/* Add User via PeerJS & Signaling Status */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Add Peer &amp; Establish Connection
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Save a colleague or student by their PeerJS ID and open a direct data &amp; media link.
            </p>
          </div>
          <div className="text-xs text-slate-600 flex items-center gap-2 shrink-0">
            <Activity
              className={`w-3.5 h-3.5 ${
                signalingState === 'ready' ? 'text-emerald-600' : 'text-amber-600'
              }`}
            />
            <span>{signalingLabels[signalingState]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-900">{activePeerId}</span>
          </div>
        </div>

        {signalingError && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            {signalingError}
          </p>
        )}

        <form onSubmit={(e) => void handleAddAndConnect(e)} className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-3">
            <label htmlFor="add-peer-id" className="block text-xs font-medium text-slate-700 mb-1">
              PeerJS ID
            </label>
            <input
              id="add-peer-id"
              type="text"
              value={peerIdInput}
              onChange={(e) => setPeerIdInput(e.target.value)}
              placeholder="quorum-sarah-kim"
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="add-peer-name" className="block text-xs font-medium text-slate-700 mb-1">
              Display Name
            </label>
            <input
              id="add-peer-name"
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Sarah Kim"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="add-peer-role" className="block text-xs font-medium text-slate-700 mb-1">
              Role
            </label>
            <input
              id="add-peer-role"
              type="text"
              value={roleInput}
              onChange={(e) => setRoleInput(e.target.value)}
              placeholder="Student / TA"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="add-peer-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Notes
            </label>
            <input
              id="add-peer-notes"
              type="text"
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              placeholder="CS 402 Lab partner"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <UserPlus className="w-4 h-4" />
              <span>{submitting ? 'Adding...' : 'Add & Connect'}</span>
            </button>
          </div>
        </form>

        {formError && (
          <p role="alert" className="text-xs text-red-700">
            {formError}
          </p>
        )}
      </section>

      {/* Active Connections Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Active Connections Dashboard
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Monitor live PeerJS channels, RTT ping, data throughput, and launch calls.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Filter peers"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search peers..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'connected', 'disconnected'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === tab
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'all' ? 'All' : tab === 'connected' ? 'Connected' : 'Disconnected'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredConnections.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">No active connections match your filter</p>
            <p className="text-xs text-slate-500">
              Add a PeerJS ID above or connect to a saved contact below.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Peer</th>
                  <th className="py-3 px-4">PeerJS ID</th>
                  <th className="py-3 px-4">Channel State</th>
                  <th className="py-3 px-4 text-right">Ping RTT</th>
                  <th className="py-3 px-4 text-right">Transferred</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredConnections.map((conn) => (
                  <tr key={conn.peerId} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{conn.name}</p>
                      <p className="text-xs text-slate-500">{conn.role}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700">
                      {conn.peerId}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={`font-medium ${
                          conn.state === 'connected'
                            ? 'text-emerald-700'
                            : conn.state === 'connecting'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {conn.state === 'connected'
                          ? conn.mediaActive
                            ? 'Live Media + Data'
                            : 'Data Open'
                          : conn.state === 'connecting'
                            ? 'Negotiating...'
                            : 'Disconnected'}
                      </span>
                      {conn.isLoopbackDemo && (
                        <span className="text-slate-400"> · Simulated Peer</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {computeLatencyLabel(conn.latencyMs)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {formatBytes(conn.bytesTransferred)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onPingPeer(conn.peerId)}
                          aria-label={`Ping ${conn.name}`}
                          className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenChat(conn.peerId)}
                          aria-label={`Message ${conn.name}`}
                          className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-md transition-colors cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall(conn.peerId)}
                          aria-label={`Call ${conn.name}`}
                          className="p-1.5 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-md transition-colors cursor-pointer"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                        </button>
                        {conn.state === 'connected' ? (
                          <button
                            type="button"
                            onClick={() => onDisconnectPeer(conn.peerId)}
                            aria-label={`Disconnect ${conn.name}`}
                            className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          >
                            <Unplug className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onConnectPeer(conn.peerId, { name: conn.name, role: conn.role })
                            }
                            className="px-2.5 py-1 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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

      {/* Saved Peer Directory */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Saved Peer Directory
          </h2>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {filteredContacts.length} contacts
          </span>
        </div>

        {filteredContacts.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">
            No saved contacts match your search. Use the form above to add a peer.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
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
                        className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center text-xs font-semibold shrink-0">
                        {contact.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {contact.name}
                        </p>
                        <span className="text-xs text-slate-400">·</span>
                        <span className="text-xs text-slate-600 truncate">{contact.role}</span>
                      </div>
                      <p className="text-xs font-mono text-slate-500 truncate">
                        {contact.peerId}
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
                          : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100'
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
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Connect
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenChat(contact.peerId)}
                      className="px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Chat
                    </button>

                    <button
                      type="button"
                      onClick={() => onStartCall(contact.peerId)}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Call
                    </button>

                    <button
                      type="button"
                      onClick={() => void onDeleteContact(contact.id)}
                      aria-label={`Remove ${contact.name}`}
                      className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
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
