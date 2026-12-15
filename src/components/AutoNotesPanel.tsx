import { useState } from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  Download,
  FileText,
  Plus,
  Save,
  Square,
} from 'lucide-react';
import type { ActionItemEntry, MeetingNote } from '../types/workspace';
import { formatMeetingNotesMarkdown } from '../utils/meetingNotes';

interface AutoNotesPanelProps {
  currentNote: MeetingNote;
  autoNotesEnabled: boolean;
  captionsEnabled: boolean;
  savedNotes: MeetingNote[];
  savingNote: boolean;
  onToggleAutoNotes: () => void;
  onToggleCaptions: () => void;
  onChangeTitle: (title: string) => void;
  onAddNoteLine: (text: string) => void;
  onToggleActionItem: (actionId: string) => void;
  onSaveCurrentNote: () => Promise<void>;
}

export function AutoNotesPanel({
  currentNote,
  autoNotesEnabled,
  captionsEnabled,
  savedNotes,
  savingNote,
  onToggleAutoNotes,
  onToggleCaptions,
  onChangeTitle,
  onAddNoteLine,
  onToggleActionItem,
  onSaveCurrentNote,
}: AutoNotesPanelProps) {
  const [noteInput, setNoteInput] = useState('');
  const [copiedMd, setCopiedMd] = useState(false);
  const [notesSubTab, setNotesSubTab] = useState<'live' | 'history'>('live');
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);

  const displayedNote =
    notesSubTab === 'history' && selectedHistoryId
      ? savedNotes.find((n) => n.id === selectedHistoryId) || currentNote
      : currentNote;

  const handleCopyMarkdown = async (target: MeetingNote) => {
    try {
      await navigator.clipboard.writeText(formatMeetingNotesMarkdown(target));
      setCopiedMd(true);
      window.setTimeout(() => setCopiedMd(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleDownloadMarkdown = (target: MeetingNote) => {
    const md = formatMeetingNotesMarkdown(target);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quorum-notes-${target.roomCode || 'session'}.md`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    onAddNoteLine(noteInput);
    setNoteInput('');
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Subheader controls */}
      <div className="px-4 py-2.5 border-b border-[#EEF1F6] flex flex-wrap items-center justify-between gap-2 bg-[#F9FBFE]">
        <div className="flex items-center gap-1 p-0.5 bg-[#E9EEF6] rounded-lg">
          <button
            type="button"
            onClick={() => setNotesSubTab('live')}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
              notesSubTab === 'live'
                ? 'bg-white text-[#131619] shadow-xs'
                : 'text-[#5B6472] hover:text-[#131619]'
            }`}
          >
            Live Notes
          </button>
          <button
            type="button"
            onClick={() => setNotesSubTab('history')}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
              notesSubTab === 'history'
                ? 'bg-white text-[#131619] shadow-xs'
                : 'text-[#5B6472] hover:text-[#131619]'
            }`}
          >
            Saved ({savedNotes.length})
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleAutoNotes}
            className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
              autoNotesEnabled
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-[#F3F5F8] text-[#5B6472]'
            }`}
          >
            {autoNotesEnabled ? 'Auto-Notes On' : 'Auto-Notes Off'}
          </button>
          {!captionsEnabled && (
            <button
              type="button"
              onClick={onToggleCaptions}
              className="px-2 py-1 text-[11px] font-medium text-[#0B5CFF] bg-[#EBF3FF] hover:bg-[#DCEAFE] rounded-md cursor-pointer"
            >
              Enable CC
            </button>
          )}
        </div>
      </div>

      {notesSubTab === 'history' ? (
        <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[470px]">
          {savedNotes.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <FileText className="w-7 h-7 text-[#94A3B8] mx-auto" />
              <p className="text-xs text-[#5B6472]">No saved meeting notes yet.</p>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                {savedNotes.map((item) => (
                  <div
                    key={item.id}
                    className={`p-3 rounded-xl border transition-colors ${
                      displayedNote.id === item.id
                        ? 'border-[#0B5CFF] bg-[#F5F9FF]'
                        : 'border-[#E4E8F0] bg-[#F8FAFC] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedHistoryId(item.id)}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-[#131619] truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-[#5B6472] mt-0.5 tabular-nums">
                          Room {item.roomCode} · {item.participantCount} participant
                          {item.participantCount === 1 ? '' : 's'} ·{' '}
                          {new Date(item.updatedAtMs).toLocaleDateString()}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadMarkdown(item)}
                        aria-label={`Download ${item.title} markdown`}
                        className="p-1.5 text-[#5B6472] hover:text-[#0B5CFF] rounded-md cursor-pointer shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-[#475569] mt-2 line-clamp-2">{item.summary}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-4 space-y-4 max-h-[420px]">
          <div className="space-y-1">
            <label htmlFor="auto-notes-title" className="block text-[11px] font-medium text-[#5B6472]">
              Session Title
            </label>
            <input
              id="auto-notes-title"
              type="text"
              value={currentNote.title}
              onChange={(e) => onChangeTitle(e.target.value)}
              maxLength={120}
              className="w-full px-3 py-1.5 text-xs font-medium bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
            />
          </div>

          <div className="p-3 bg-[#F6F8FB] border border-[#E4E8F0] rounded-xl space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[#5B6472]">
              <span className="font-semibold text-[#131619]">Summary</span>
              <span className="tabular-nums">
                {currentNote.participantCount} participant
                {currentNote.participantCount === 1 ? '' : 's'}
              </span>
            </div>
            <p className="text-xs text-[#334155] leading-relaxed">{currentNote.summary}</p>
          </div>

          {/* Action Items */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#131619]">
                Action Items ({currentNote.actionItems.length})
              </h3>
            </div>
            {currentNote.actionItems.length === 0 ? (
              <p className="text-xs text-[#64748B]">
                Action cues like &ldquo;I will...&rdquo; or &ldquo;Need to...&rdquo; appear here automatically.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {currentNote.actionItems.map((item: ActionItemEntry) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onToggleActionItem(item.id)}
                      className="w-full text-left p-2 rounded-lg border border-[#E4E8F0] hover:bg-[#F8FAFC] flex items-start gap-2 cursor-pointer"
                    >
                      {item.done ? (
                        <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-[#64748B] shrink-0 mt-0.5" />
                      )}
                      <span
                        className={`text-xs leading-snug ${
                          item.done ? 'line-through text-[#94A3B8]' : 'text-[#131619]'
                        }`}
                      >
                        <strong className="font-semibold">{item.assignee}:</strong> {item.text}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Decisions */}
          {currentNote.decisions.length > 0 && (
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold text-[#131619]">
                Decisions ({currentNote.decisions.length})
              </h3>
              <ul className="space-y-1 text-xs text-[#334155] list-disc pl-4">
                {currentNote.decisions.map((d, idx) => (
                  <li key={idx}>{d}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Open Questions */}
          {currentNote.questions.length > 0 && (
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold text-[#131619]">
                Questions ({currentNote.questions.length})
              </h3>
              <ul className="space-y-1 text-xs text-[#334155] list-disc pl-4">
                {currentNote.questions.map((q, idx) => (
                  <li key={idx}>{q}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Transcript */}
          {currentNote.transcript && (
            <div className="space-y-1.5 pt-2 border-t border-[#EEF1F6]">
              <h3 className="text-xs font-semibold text-[#131619]">Transcript</h3>
              <pre className="text-[11px] font-mono text-[#475569] whitespace-pre-wrap bg-[#F8FAFC] border border-[#E4E8F0] rounded-lg p-2.5 max-h-40 overflow-y-auto">
                {currentNote.transcript}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Quick Manual Note + Export Actions */}
      <div className="p-3 border-t border-[#E4E8F0] space-y-2.5 bg-white">
        {notesSubTab === 'live' && (
          <form onSubmit={handleAddSubmit} className="flex items-center gap-2">
            <input
              type="text"
              aria-label="Add quick note or action item"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Add note (e.g. We will ship v2 Friday)..."
              className="flex-1 min-w-0 px-3 py-1.5 text-xs bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
            />
            <button
              type="submit"
              aria-label="Add note"
              className="p-2 text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>
        )}

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleCopyMarkdown(displayedNote)}
            className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#131619] bg-[#F3F5F8] hover:bg-[#E7EBF2] rounded-lg cursor-pointer"
          >
            {copiedMd ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedMd ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadMarkdown(displayedNote)}
            className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#131619] bg-[#F3F5F8] hover:bg-[#E7EBF2] rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export .md</span>
          </button>
          <button
            type="button"
            disabled={savingNote}
            onClick={() => void onSaveCurrentNote()}
            className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingNote ? 'Saving...' : 'Save'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
