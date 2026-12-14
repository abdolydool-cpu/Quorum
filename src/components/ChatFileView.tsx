import { useEffect, useRef, useState } from 'react';
import {
  Download,
  FileText,
  Image as ImageIcon,
  Paperclip,
  PhoneCall,
  Send,
  Smile,
  UploadCloud,
  Video,
  X,
} from 'lucide-react';
import type { ActivePeerConnection, ChatMessage, PeerContact } from '../types/workspace';
import { formatBytes } from '../utils/transfer';

interface ChatFileViewProps {
  contacts: PeerContact[];
  connections: ActivePeerConnection[];
  selectedPeerId: string | null;
  onSelectPeer: (peerId: string) => void;
  messagesByPeer: Record<string, ChatMessage[]>;
  onSendText: (peerId: string, text: string) => void;
  onSendFile: (peerId: string, file: File) => Promise<void>;
  onConnectPeer: (peerId: string, meta?: { name?: string; role?: string }) => void;
  onStartCall: (peerId: string, video: boolean) => void;
}

const QUICK_REACTIONS = ['👍', '✅', '🎉', '📎', '👋', '💡'];

export function ChatFileView({
  contacts,
  connections,
  selectedPeerId,
  onSelectPeer,
  messagesByPeer,
  onSendText,
  onSendFile,
  onConnectPeer,
  onStartCall,
}: ChatFileViewProps) {
  const [draft, setDraft] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  const [sendingFile, setSendingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const streamEndRef = useRef<HTMLDivElement | null>(null);

  // Merge contacts + any ad-hoc active peer connections
  const peerList = (() => {
    const map = new Map<string, { peerId: string; name: string; role: string; connected: boolean }>();
    contacts.forEach((c) => {
      const live = connections.find((conn) => conn.peerId === c.peerId && conn.state === 'connected');
      map.set(c.peerId, {
        peerId: c.peerId,
        name: c.name,
        role: c.role,
        connected: Boolean(live),
      });
    });
    connections.forEach((conn) => {
      if (!map.has(conn.peerId)) {
        map.set(conn.peerId, {
          peerId: conn.peerId,
          name: conn.name,
          role: conn.role,
          connected: conn.state === 'connected',
        });
      }
    });
    return Array.from(map.values());
  })();

  const activePeerId = selectedPeerId || peerList[0]?.peerId || null;
  const activePeer = peerList.find((p) => p.peerId === activePeerId) || null;
  const messages = activePeerId ? messagesByPeer[activePeerId] || [] : [];

  useEffect(() => {
    streamEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activePeerId]);

  const handleSendSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePeerId || !draft.trim()) return;
    onSendText(activePeerId, draft);
    setDraft('');
    setShowEmojiPicker(false);
  };

  const handleFilesUpload = async (files: FileList | File[]) => {
    if (!activePeerId) return;
    const arr = Array.from(files);
    if (arr.length === 0) return;
    setSendingFile(true);
    try {
      for (const file of arr) {
        await onSendFile(activePeerId, file);
      }
    } finally {
      setSendingFile(false);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items || !activePeerId) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      if (items[i].kind === 'file') {
        const f = items[i].getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      void handleFilesUpload(files);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[620px]">
      {/* Left Peer Conversation List */}
      <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900">Direct Channels</h2>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {peerList.length} peers
          </span>
        </div>

        {peerList.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Add a PeerJS user in Connections to start chatting and transferring files.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 overflow-y-auto max-h-60 lg:max-h-[560px]">
            {peerList.map((peer) => {
              const isSelected = peer.peerId === activePeerId;
              const thread = messagesByPeer[peer.peerId] || [];
              const lastMsg = thread[thread.length - 1];
              return (
                <button
                  key={peer.peerId}
                  type="button"
                  onClick={() => onSelectPeer(peer.peerId)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    isSelected ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {peer.name}
                    </span>
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        peer.connected ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {peer.connected ? 'Connected' : 'Offline'}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-slate-500 truncate mt-0.5">
                    {peer.peerId}
                  </p>
                  {lastMsg && (
                    <p className="text-xs text-slate-600 truncate mt-1.5">{lastMsg.text}</p>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </aside>

      {/* Right Chat & File Transfer Stage */}
      <section
        className="lg:col-span-8 flex flex-col relative"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length) {
            void handleFilesUpload(e.dataTransfer.files);
          }
        }}
      >
        {isDragging && (
          <div className="absolute inset-0 z-20 bg-indigo-50/90 border-2 border-dashed border-indigo-500 flex flex-col items-center justify-center p-6 text-center pointer-events-none">
            <UploadCloud className="w-8 h-8 text-indigo-600 mb-2" />
            <p className="text-sm font-semibold text-indigo-900">
              Drop files or images to send directly via PeerJS
            </p>
          </div>
        )}

        {activePeer ? (
          <>
            {/* Conversation Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-sm font-semibold text-slate-900 truncate">
                    {activePeer.name}
                  </h3>
                  <span className="text-xs text-slate-400">·</span>
                  <span className="text-xs font-mono text-slate-500 truncate">
                    {activePeer.peerId}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  {activePeer.connected
                    ? 'WebRTC data channel active · Ready for text, images & files'
                    : 'Peer channel idle · Connect to stream live'}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!activePeer.connected && (
                  <button
                    type="button"
                    onClick={() =>
                      onConnectPeer(activePeer.peerId, {
                        name: activePeer.name,
                        role: activePeer.role,
                      })
                    }
                    className="px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Connect Peer
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onStartCall(activePeer.peerId, false)}
                  aria-label={`Start audio call with ${activePeer.name}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>Audio</span>
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall(activePeer.peerId, true)}
                  aria-label={`Start video call with ${activePeer.name}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>Video Call</span>
                </button>
              </div>
            </div>

            {/* Message Stream */}
            <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[420px] bg-slate-50/40">
              {messages.length === 0 ? (
                <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-6">
                  <p className="text-sm font-medium text-slate-700">
                    Start a direct conversation with {activePeer.name}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm">
                    Send text messages, paste screenshots, or drag and drop files of any format over PeerJS.
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isSelf = msg.sender === 'self';
                  const timeStr = new Date(msg.timestampMs).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-2 mb-1 text-xs text-slate-500">
                        <span className="font-medium text-slate-700">{msg.senderName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{timeStr}</span>
                      </div>

                      <div
                        className={`max-w-md rounded-xl px-4 py-2.5 text-sm border ${
                          isSelf
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-slate-900 border-slate-200'
                        }`}
                      >
                        {msg.kind === 'text' && (
                          <p className="whitespace-pre-wrap break-words leading-relaxed">
                            {msg.text}
                          </p>
                        )}

                        {msg.kind === 'image' && (
                          <div className="space-y-2">
                            {msg.previewUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxImage({ url: msg.previewUrl!, name: msg.fileName })
                                }
                                className="block rounded-lg overflow-hidden border border-black/10 cursor-pointer"
                              >
                                <img
                                  src={msg.previewUrl}
                                  alt={msg.fileName || 'Shared image'}
                                  referrerPolicy="no-referrer"
                                  className="max-h-56 w-auto object-contain bg-slate-900/5"
                                />
                              </button>
                            )}
                            <div className="flex items-center justify-between gap-4 text-xs">
                              <span className="truncate">{msg.fileName}</span>
                              <span className="font-mono tabular-nums shrink-0 opacity-80">
                                {formatBytes(msg.fileSize)}
                              </span>
                            </div>
                            {msg.downloadUrl && (
                              <a
                                href={msg.downloadUrl}
                                download={msg.fileName || 'image'}
                                className={`inline-flex items-center gap-1.5 text-xs font-medium underline ${
                                  isSelf ? 'text-indigo-100' : 'text-indigo-700'
                                }`}
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Download image</span>
                              </a>
                            )}
                          </div>
                        )}

                        {msg.kind === 'file' && (
                          <div className="flex items-center gap-3">
                            <div
                              className={`p-2 rounded-lg shrink-0 ${
                                isSelf ? 'bg-indigo-500/50' : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              <FileText className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium truncate">{msg.fileName}</p>
                              <p
                                className={`text-xs font-mono tabular-nums ${
                                  isSelf ? 'text-indigo-100' : 'text-slate-500'
                                }`}
                              >
                                {formatBytes(msg.fileSize)} · {msg.mimeType || 'File'}
                              </p>
                            </div>
                            {msg.downloadUrl && (
                              <a
                                href={msg.downloadUrl}
                                download={msg.fileName || 'download'}
                                aria-label={`Download ${msg.fileName}`}
                                className={`p-2 rounded-lg transition-colors shrink-0 ${
                                  isSelf
                                    ? 'bg-white/15 hover:bg-white/25 text-white'
                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                                }`}
                              >
                                <Download className="w-4 h-4" />
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={streamEndRef} />
            </div>

            {/* Composer */}
            <form onSubmit={handleSendSubmit} className="p-4 border-t border-slate-200 bg-white space-y-2">
              {showEmojiPicker && (
                <div className="flex items-center gap-1.5 pb-1">
                  {QUICK_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => setDraft((prev) => `${prev}${emoji}`)}
                      className="px-2 py-1 text-sm bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-end gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      void handleFilesUpload(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      void handleFilesUpload(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={sendingFile}
                  aria-label="Attach file"
                  className="p-2.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors shrink-0 cursor-pointer"
                >
                  <Paperclip className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={sendingFile}
                  aria-label="Attach image"
                  className="p-2.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors shrink-0 cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowEmojiPicker((v) => !v)}
                  aria-label="Toggle quick reactions"
                  className="p-2.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors shrink-0 cursor-pointer"
                >
                  <Smile className="w-4 h-4" />
                </button>

                <textarea
                  rows={1}
                  aria-label="Message text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onPaste={handlePaste}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendSubmit(e);
                    }
                  }}
                  placeholder={
                    sendingFile
                      ? 'Transferring file...'
                      : 'Write a message, paste an image, or drop files...'
                  }
                  className="flex-1 min-w-0 px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />

                <button
                  type="submit"
                  disabled={!draft.trim()}
                  aria-label="Send message"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>Send</span>
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500">
            Select or add a peer to open chat &amp; file transfer.
          </div>
        )}
      </section>

      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Image preview"
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-6"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-w-4xl w-full bg-white rounded-xl overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-medium text-slate-900 truncate">
                {lightboxImage.name}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Close image preview"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-950 flex justify-center">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.name}
                referrerPolicy="no-referrer"
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
