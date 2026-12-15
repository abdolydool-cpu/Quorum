import type { ActionItemEntry, CaptionSegment, MeetingNote } from '../types/workspace';
import { clampString } from './validation';

const ACTION_REGEX =
  /\b(will|need to|needs to|todo|to-do|action item|follow up|follow-up|send|schedule|prepare|review|share|update|create|fix|check|assign|submit|confirm|deliver|finish|complete)\b/i;

const DECISION_REGEX =
  /\b(decided|agreed|approved|confirmed|resolved|finalized|consensus|let'?s go with|we'?ll use|we chose)\b/i;

const QUESTION_REGEX =
  /\?$|\b(who|what|when|where|why|how|should we|can we|could we|do we|is there)\b/i;

export interface AutoNotesBuildMeta {
  noteId: string;
  ownerId: string;
  roomCode: string;
  title: string;
  participantNames: string[];
  durationSeconds: number;
  existingActionItems?: ActionItemEntry[];
}

export interface AutoNotesResult {
  summary: string;
  keyPoints: string[];
  actionItems: ActionItemEntry[];
  decisions: string[];
  questions: string[];
  transcript: string;
}

function normalizeSentence(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function makeActionId(text: string): string {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0;
  }
  return `act_${Math.abs(hash).toString(36)}`;
}

export function formatTranscriptLine(segment: CaptionSegment): string {
  const time = new Date(segment.timestampMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `[${time}] ${segment.speakerName}: ${normalizeSentence(segment.text)}`;
}

export function extractAutoNotes(
  segments: CaptionSegment[],
  meta: Pick<AutoNotesBuildMeta, 'participantNames' | 'durationSeconds' | 'existingActionItems'>
): AutoNotesResult {
  const finalized = segments.filter(
    (seg) => seg.isFinal && normalizeSentence(seg.text).length >= 2
  );

  const seenSentences = new Set<string>();
  const keyPoints: string[] = [];
  const actionItems: ActionItemEntry[] = [];
  const decisions: string[] = [];
  const questions: string[] = [];
  const doneById = new Map<string, boolean>(
    (meta.existingActionItems || []).map((item) => [item.id, item.done])
  );

  const transcript = finalized.map(formatTranscriptLine).join('\n').slice(0, 12000);

  for (const seg of finalized) {
    const clean = normalizeSentence(seg.text);
    const key = clean.toLowerCase();
    if (seenSentences.has(key)) continue;
    seenSentences.add(key);

    if (DECISION_REGEX.test(clean) && decisions.length < 10) {
      decisions.push(`${seg.speakerName}: ${clean}`);
    }

    if (ACTION_REGEX.test(clean) && actionItems.length < 15) {
      const id = makeActionId(`${seg.speakerName}:${key}`);
      actionItems.push({
        id,
        text: clampString(clean, 220),
        assignee: seg.speakerName,
        done: doneById.get(id) ?? false,
      });
    }

    if ((clean.endsWith('?') || QUESTION_REGEX.test(clean)) && questions.length < 10) {
      questions.push(`${seg.speakerName}: ${clean}`);
    }

    if (clean.split(' ').length >= 4 && keyPoints.length < 12) {
      keyPoints.push(`${seg.speakerName}: ${clean}`);
    }
  }

  const speakers = Array.from(
    new Set([...meta.participantNames, ...finalized.map((s) => s.speakerName)].filter(Boolean))
  );

  let summary: string;
  if (finalized.length === 0) {
    summary =
      speakers.length > 0
        ? `Session active with ${speakers.length} participant${speakers.length === 1 ? '' : 's'} (${speakers.join(', ')}). Enable captions or add notes to capture automatic highlights and action items.`
        : 'Enable live captions or add a quick note to generate structured meeting highlights and action items.';
  } else {
    const mins = Math.max(1, Math.round(meta.durationSeconds / 60));
    const parts: string[] = [
      `Captured ${finalized.length} note${finalized.length === 1 ? '' : 's'} across ${speakers.length || 1} participant${speakers.length === 1 ? '' : 's'} (~${mins} min).`,
    ];
    if (decisions.length > 0) {
      parts.push(`${decisions.length} decision${decisions.length === 1 ? '' : 's'} noted.`);
    }
    if (actionItems.length > 0) {
      parts.push(`${actionItems.length} action item${actionItems.length === 1 ? '' : 's'} identified.`);
    }
    if (questions.length > 0) {
      parts.push(`${questions.length} open question${questions.length === 1 ? '' : 's'}.`);
    }
    summary = parts.join(' ');
  }

  return {
    summary: clampString(summary, 3000),
    keyPoints,
    actionItems,
    decisions,
    questions,
    transcript,
  };
}

export function buildMeetingNoteRecord(
  segments: CaptionSegment[],
  meta: AutoNotesBuildMeta,
  createdAtMs: number = Date.now()
): MeetingNote {
  const extracted = extractAutoNotes(segments, {
    participantNames: meta.participantNames,
    durationSeconds: meta.durationSeconds,
    existingActionItems: meta.existingActionItems,
  });

  return {
    id: meta.noteId,
    ownerId: meta.ownerId,
    roomCode: meta.roomCode,
    title: clampString(meta.title, 120) || `Meeting Room ${meta.roomCode}`,
    summary: extracted.summary,
    keyPoints: extracted.keyPoints,
    actionItems: extracted.actionItems,
    decisions: extracted.decisions,
    questions: extracted.questions,
    transcript: extracted.transcript,
    participantNames: meta.participantNames,
    participantCount: Math.max(1, meta.participantNames.length),
    durationSeconds: Math.max(0, Math.round(meta.durationSeconds)),
    createdAtMs,
    updatedAtMs: Date.now(),
  };
}

export function formatMeetingNotesMarkdown(note: MeetingNote): string {
  const lines: string[] = [
    `# ${note.title}`,
    `- Room Code: ${note.roomCode}`,
    `- Participants (${note.participantCount}): ${note.participantNames.join(', ') || 'You'}`,
    `- Duration: ${Math.floor(note.durationSeconds / 60)}m ${note.durationSeconds % 60}s`,
    `- Updated: ${new Date(note.updatedAtMs).toLocaleString()}`,
    '',
    '## Summary',
    note.summary,
    '',
  ];

  if (note.actionItems.length > 0) {
    lines.push('## Action Items');
    note.actionItems.forEach((item) => {
      lines.push(`- [${item.done ? 'x' : ' '}] **${item.assignee}**: ${item.text}`);
    });
    lines.push('');
  }

  if (note.decisions.length > 0) {
    lines.push('## Decisions');
    note.decisions.forEach((d) => lines.push(`- ${d}`));
    lines.push('');
  }

  if (note.questions.length > 0) {
    lines.push('## Open Questions');
    note.questions.forEach((q) => lines.push(`- ${q}`));
    lines.push('');
  }

  if (note.keyPoints.length > 0) {
    lines.push('## Key Discussion Points');
    note.keyPoints.forEach((kp) => lines.push(`- ${kp}`));
    lines.push('');
  }

  if (note.transcript) {
    lines.push('## Transcript');
    lines.push(note.transcript);
    lines.push('');
  }

  return lines.join('\n');
}
