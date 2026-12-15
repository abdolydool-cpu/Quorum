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

  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxImage(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxImage]);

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
    <div className="bg-white border border-[#E4E8F0] rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[620px]">
      {/* Left Conversation List */}
      <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#E4E8F0] flex flex-col">
        <div className="px-4 py-3.5 border-b border-[#E4E8F0] flex items-center justify-between">
          <h1 className="font-display text-sm font-semibold text-[#131619]">Team Chat</h1>
          <span className="text-xs font-mono text-[#5B6472] tabular-nums">
            {peerList.length}
          </span>
        </div>

        {peerList.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#5B6472]">
            Add a contact in Contacts to message or transfer files.
          </div>
        ) : (
          <div className="divide-y divide-[#EEF1F6] overflow-y-auto max-h-60 lg:max-h-[560px]">
            {peerList.map((peer) => {
              const isSelected = peer.peerId === activePeerId;
              const thread = messagesByPeer[peer.peerId] || [];
              const lastMsg = thread[thread.length - 1];
              return (
                <button
                  key={peer.peerId}
                  type="button"
                  onClick={() => onSelectPeer(peer.peerId)}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#EBF3FF]' : 'hover:bg-[#F9FBFD]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#131619] truncate">
                      {peer.name}
                    </span>
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        peer.connected ? 'text-emerald-700' : 'text-[#7A8494]'
                      }`}
                    >
                      {peer.connected ? 'Online' : 'Offline'}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-[#5B6472] truncate mt-0.5">
                    {peer.peerId}
                  </p>
                  {lastMsg && (
                    <p className="text-xs text-[#5B6472] truncate mt-1">{lastMsg.text}</p>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </aside>

      {/* Right Chat Stage */}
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
          <div className="absolute inset-0 z-20 bg-[#EBF3FF]/90 border-2 border-dashed border-[#0B5CFF] flex flex-col items-center justify-center p-6 text-center pointer-events-none">
            <UploadCloud className="w-8 h-8 text-[#0B5CFF] mb-2" />
            <p className="text-sm font-semibold text-[#131619]">Drop files or images to send</p>
          </div>
        )}

        {activePeer ? (
          <>
            <div className="px-5 py-3.5 border-b border-[#E4E8F0] flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-sm font-semibold text-[#131619] truncate">
                    {activePeer.name}
                  </h2>
                  <span className="text-xs text-[#9AA4B2]">·</span>
                  <span className="text-xs font-mono text-[#5B6472] truncate">
                    {activePeer.peerId}
                  </span>
                </div>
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
                    className="px-3 py-1.5 text-xs font-medium text-[#0B5CFF] bg-[#EBF3FF] hover:bg-[#DCEAFE] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Connect
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onStartCall(activePeer.peerId, false)}
                  aria-label={`Start audio call with ${activePeer.name}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#131619] bg-[#F3F5F8] hover:bg-[#E7EBF2] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>Audio</span>
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall(activePeer.peerId, true)}
                  aria-label={`Start video call with ${activePeer.name}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Video className="w-3.5 h-3.5" />
                  <span>Meet</span>
                </button>
              </div>
            </div>

            <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[430px] bg-[#FAFBFD]">
              {messages.length === 0 ? (
                <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-6">
                  <p className="text-sm font-medium text-[#5B6472]">
                    No messages with {activePeer.name} yet.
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
                      <div className="flex items-center gap-2 mb-1 text-xs text-[#5B6472]">
                        <span className="font-medium text-[#131619]">{msg.senderName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{timeStr}</span>
                      </div>

                      <div
                        className={`max-w-md rounded-xl px-4 py-2.5 text-sm border ${
                          isSelf
                            ? 'bg-[#0B5CFF] text-white border-[#0B5CFF]'
                            : 'bg-white text-[#131619] border-[#E4E8F0]'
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
                                  isSelf ? 'text-blue-100' : 'text-[#0B5CFF]'
                                }`}
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Download</span>
                              </a>
                            )}
                          </div>
                        )}

                        {msg.kind === 'file' && (
                          <div className="flex items-center gap-3">
                            <div
                              className={`p-2 rounded-lg shrink-0 ${
                                isSelf ? 'bg-white/15' : 'bg-[#F3F5F8] text-[#131619]'
                              }`}
                            >
                              <FileText className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium truncate">{msg.fileName}</p>
                              <p
                                className={`text-xs font-mono tabular-nums ${
                                  isSelf ? 'text-blue-100' : 'text-[#5B6472]'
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
                                    : 'bg-[#F3F5F8] hover:bg-[#E7EBF2] text-[#131619]'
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

            <form onSubmit={handleSendSubmit} className="p-4 border-t border-[#E4E8F0] bg-white space-y-2">
              {showEmojiPicker && (
                <div className="flex items-center gap-1.5 pb-1">
                  {QUICK_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => setDraft((prev) => `${prev}${emoji}`)}
                      className="px-2 py-1 text-sm bg-[#F3F5F8] hover:bg-[#E7EBF2] rounded-md cursor-pointer"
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
                  className="p-2.5 text-[#5B6472] hover:text-[#131619] hover:bg-[#F3F5F8] rounded-lg transition-colors shrink-0 cursor-pointer"
                >
                  <Paperclip className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={sendingFile}
                  aria-label="Attach image"
                  className="p-2.5 text-[#5B6472] hover:text-[#131619] hover:bg-[#F3F5F8] rounded-lg transition-colors shrink-0 cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowEmojiPicker((v) => !v)}
                  aria-label="Toggle quick reactions"
                  className="p-2.5 text-[#5B6472] hover:text-[#131619] hover:bg-[#F3F5F8] rounded-lg transition-colors shrink-0 cursor-pointer"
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
                  placeholder={sendingFile ? 'Sending file...' : 'Write a message or drop files...'}
                  className="flex-1 min-w-0 px-3.5 py-2 text-sm bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white resize-none"
                />

                <button
                  type="submit"
                  disabled={!draft.trim()}
                  aria-label="Send message"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>Send</span>
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center p-8 text-sm text-[#5B6472]">
            Select a contact to start chatting.
          </div>
        )}
      </section>

      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Image preview"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-6"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-w-4xl w-full bg-white rounded-2xl overflow-hidden border border-[#E4E8F0]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[#E4E8F0] flex items-center justify-between">
              <span className="text-sm font-medium text-[#131619] truncate">
                {lightboxImage.name}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Close image preview"
                className="p-1.5 text-[#5B6472] hover:text-[#131619] rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#131619] flex justify-center">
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
