import { useEffect, useRef, useState } from 'react';
import {
  Circle,
  Download,
  Eraser,
  Highlighter,
  Minus,
  Pen,
  Plus,
  Square,
  Trash2,
  Type,
  Undo2,
  Users,
} from 'lucide-react';
import type {
  ActivePeerConnection,
  Whiteboard,
  WhiteboardElement,
  WhiteboardPoint,
  WhiteboardTool,
} from '../types/workspace';
import { downsamplePoints, validateWhiteboardTitle } from '../utils/validation';

const LOGICAL_WIDTH = 1200;
const LOGICAL_HEIGHT = 675;

const COLOR_SWATCHES = [
  { label: 'Ink', value: '#131619' },
  { label: 'Blue', value: '#0B5CFF' },
  { label: 'Red', value: '#E02828' },
  { label: 'Green', value: '#10B981' },
  { label: 'Amber', value: '#F59E0B' },
  { label: 'Violet', value: '#7C3AED' },
];

const STROKE_WIDTHS = [2, 5, 10];

interface WhiteboardViewProps {
  ownerId: string;
  boards: Whiteboard[];
  activeBoardId: string | null;
  elements: WhiteboardElement[];
  loadingElements: boolean;
  connections: ActivePeerConnection[];
  syncPeerId: string;
  onChangeSyncPeerId: (peerId: string) => void;
  onSelectBoard: (boardId: string) => void;
  onCreateBoard: (title: string) => Promise<void>;
  onRenameBoard: (boardId: string, title: string) => Promise<void>;
  onDeleteBoard: (boardId: string) => Promise<void>;
  onAddElement: (element: WhiteboardElement) => Promise<void>;
  onDeleteElement: (elementId: string) => Promise<void>;
  onClearBoard: () => Promise<void>;
}

function drawElement(ctx: CanvasRenderingContext2D, el: WhiteboardElement) {
  ctx.save();
  ctx.strokeStyle = el.color;
  ctx.fillStyle = el.color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (el.kind === 'highlighter') {
    ctx.globalAlpha = 0.32;
    ctx.lineWidth = Math.max(10, el.strokeWidth * 3);
  } else {
    ctx.lineWidth = el.strokeWidth;
  }

  if (el.kind === 'pen' || el.kind === 'highlighter') {
    const pts = el.points;
    if (pts.length === 0) {
      ctx.restore();
      return;
    }
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (el.kind === 'line') {
    ctx.beginPath();
    ctx.moveTo(el.x1, el.y1);
    ctx.lineTo(el.x2, el.y2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (el.kind === 'rect') {
    const x = Math.min(el.x1, el.x2);
    const y = Math.min(el.y1, el.y2);
    const w = Math.abs(el.x2 - el.x1);
    const h = Math.abs(el.y2 - el.y1);
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
    return;
  }

  if (el.kind === 'circle') {
    const cx = (el.x1 + el.x2) / 2;
    const cy = (el.y1 + el.y2) / 2;
    const rx = Math.max(2, Math.abs(el.x2 - el.x1) / 2);
    const ry = Math.max(2, Math.abs(el.y2 - el.y1) / 2);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (el.kind === 'text' && el.text) {
    const fontSize = Math.max(18, el.strokeWidth * 4 + 10);
    ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(el.text, el.x1, el.y1);
  }

  ctx.restore();
}

function pointToSegmentDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function hitTestElement(el: WhiteboardElement, x: number, y: number): boolean {
  const pad = Math.max(16, el.strokeWidth * 2);
  if (el.kind === 'pen' || el.kind === 'highlighter') {
    return el.points.some((p) => Math.hypot(p.x - x, p.y - y) <= pad);
  }
  if (el.kind === 'line') {
    return pointToSegmentDist(x, y, el.x1, el.y1, el.x2, el.y2) <= pad;
  }
  if (el.kind === 'rect' || el.kind === 'circle') {
    const minX = Math.min(el.x1, el.x2) - pad;
    const maxX = Math.max(el.x1, el.x2) + pad;
    const minY = Math.min(el.y1, el.y2) - pad;
    const maxY = Math.max(el.y1, el.y2) + pad;
    return x >= minX && x <= maxX && y >= minY && y <= maxY;
  }
  if (el.kind === 'text') {
    const approxWidth = Math.max(40, el.text.length * 13);
    const approxHeight = Math.max(28, el.strokeWidth * 4 + 14);
    return (
      x >= el.x1 - 8 &&
      x <= el.x1 + approxWidth + 8 &&
      y >= el.y1 - 8 &&
      y <= el.y1 + approxHeight + 8
    );
  }
  return false;
}

export function WhiteboardView({
  ownerId,
  boards,
  activeBoardId,
  elements,
  loadingElements,
  connections,
  syncPeerId,
  onChangeSyncPeerId,
  onSelectBoard,
  onCreateBoard,
  onRenameBoard,
  onDeleteBoard,
  onAddElement,
  onDeleteElement,
  onClearBoard,
}: WhiteboardViewProps) {
  const [tool, setTool] = useState<WhiteboardTool>('pen');
  const [color, setColor] = useState<string>('#131619');
  const [strokeWidth, setStrokeWidth] = useState<number>(4);
  const [draftElement, setDraftElement] = useState<WhiteboardElement | null>(null);
  const [textInputPos, setTextInputPos] = useState<{
    logicalX: number;
    logicalY: number;
    pctX: number;
    pctY: number;
  } | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [newBoardOpen, setNewBoardOpen] = useState(false);
  const [newBoardTitle, setNewBoardTitle] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [boardError, setBoardError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const drawingRef = useRef<boolean>(false);
  const draftRef = useRef<WhiteboardElement | null>(null);
  const deletedDuringEraseRef = useRef<Set<string>>(new Set());

  const activeBoard = boards.find((b) => b.id === activeBoardId) || null;
  const connectedPeers = connections.filter((c) => c.state === 'connected');

  // Keep canvas resolution synced to container DPR
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const renderCanvas = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.scale(canvas.width / LOGICAL_WIDTH, canvas.height / LOGICAL_HEIGHT);

      // Subtle dot grid for spatial alignment
      ctx.fillStyle = '#E6ECF5';
      for (let gx = 40; gx < LOGICAL_WIDTH; gx += 40) {
        for (let gy = 40; gy < LOGICAL_HEIGHT; gy += 40) {
          ctx.fillRect(gx, gy, 2, 2);
        }
      }

      elements.forEach((el) => drawElement(ctx, el));
      if (draftElement) {
        drawElement(ctx, draftElement);
      }
    };

    renderCanvas();

    const observer = new ResizeObserver(() => {
      renderCanvas();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [elements, draftElement, activeBoardId]);

  const toLogicalPoint = (clientX: number, clientY: number): WhiteboardPoint => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(LOGICAL_WIDTH, ((clientX - rect.left) / rect.width) * LOGICAL_WIDTH));
    const y = Math.max(0, Math.min(LOGICAL_HEIGHT, ((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT));
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeBoardId) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const pt = toLogicalPoint(e.clientX, e.clientY);

    if (tool === 'text') {
      const pctX = Math.min(82, Math.max(2, (pt.x / LOGICAL_WIDTH) * 100));
      const pctY = Math.min(85, Math.max(2, (pt.y / LOGICAL_HEIGHT) * 100));
      setTextInputPos({ logicalX: pt.x, logicalY: pt.y, pctX, pctY });
      setTextDraft('');
      return;
    }

    if (tool === 'eraser') {
      drawingRef.current = true;
      deletedDuringEraseRef.current.clear();
      e.currentTarget.setPointerCapture(e.pointerId);
      const hit = [...elements].reverse().find((el) => hitTestElement(el, pt.x, pt.y));
      if (hit && !deletedDuringEraseRef.current.has(hit.id)) {
        deletedDuringEraseRef.current.add(hit.id);
        void onDeleteElement(hit.id);
      }
      return;
    }

    drawingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);

    const newEl: WhiteboardElement = {
      id: `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ownerId,
      boardId: activeBoardId,
      kind: tool,
      color,
      strokeWidth,
      points: tool === 'pen' || tool === 'highlighter' ? [pt] : [],
      x1: pt.x,
      y1: pt.y,
      x2: pt.x,
      y2: pt.y,
      text: '',
      createdAtMs: Date.now(),
    };
    draftRef.current = newEl;
    setDraftElement(newEl);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const pt = toLogicalPoint(e.clientX, e.clientY);

    if (tool === 'eraser') {
      const hit = [...elements]
        .reverse()
        .find((el) => !deletedDuringEraseRef.current.has(el.id) && hitTestElement(el, pt.x, pt.y));
      if (hit) {
        deletedDuringEraseRef.current.add(hit.id);
        void onDeleteElement(hit.id);
      }
      return;
    }

    const curr = draftRef.current;
    if (!curr) return;

    let updated: WhiteboardElement;
    if (curr.kind === 'pen' || curr.kind === 'highlighter') {
      const last = curr.points[curr.points.length - 1];
      if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 2) return;
      updated = { ...curr, points: [...curr.points, pt] };
    } else {
      updated = { ...curr, x2: pt.x, y2: pt.y };
    }
    draftRef.current = updated;
    setDraftElement(updated);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (tool === 'eraser') {
      deletedDuringEraseRef.current.clear();
      return;
    }

    const finished = draftRef.current;
    draftRef.current = null;
    setDraftElement(null);
    if (!finished) return;

    if (
      (finished.kind === 'line' || finished.kind === 'rect' || finished.kind === 'circle') &&
      Math.hypot(finished.x2 - finished.x1, finished.y2 - finished.y1) < 3
    ) {
      return;
    }

    const normalized: WhiteboardElement = {
      ...finished,
      points: downsamplePoints(finished.points),
    };
    void onAddElement(normalized);
  };

  const commitTextElement = () => {
    if (!textInputPos || !activeBoardId) {
      setTextInputPos(null);
      return;
    }
    const clean = textDraft.trim().slice(0, 500);
    if (clean) {
      const el: WhiteboardElement = {
        id: `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId,
        boardId: activeBoardId,
        kind: 'text',
        color,
        strokeWidth,
        points: [],
        x1: textInputPos.logicalX,
        y1: textInputPos.logicalY,
        x2: textInputPos.logicalX,
        y2: textInputPos.logicalY,
        text: clean,
        createdAtMs: Date.now(),
      };
      void onAddElement(el);
    }
    setTextInputPos(null);
    setTextDraft('');
  };

  const handleExportPng = () => {
    const offscreen = document.createElement('canvas');
    offscreen.width = LOGICAL_WIDTH * 2;
    offscreen.height = LOGICAL_HEIGHT * 2;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, offscreen.width, offscreen.height);
    ctx.scale(2, 2);
    elements.forEach((el) => drawElement(ctx, el));

    const url = offscreen.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(activeBoard?.title || 'whiteboard').replace(/\s+/g, '_')}.png`;
    a.click();
  };

  const handleCreateBoardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateWhiteboardTitle(newBoardTitle);
    if (!check.ok || !check.sanitized) {
      setBoardError(check.error || 'Enter a board name.');
      return;
    }
    setBoardError(null);
    await onCreateBoard(check.sanitized);
    setNewBoardTitle('');
    setNewBoardOpen(false);
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBoard) return;
    const check = validateWhiteboardTitle(renameDraft);
    if (!check.ok || !check.sanitized) {
      setBoardError(check.error || 'Enter a board name.');
      return;
    }
    setBoardError(null);
    await onRenameBoard(activeBoard.id, check.sanitized);
    setEditingTitle(false);
  };

  const tools: Array<{ id: WhiteboardTool; label: string; icon: typeof Pen }> = [
    { id: 'pen', label: 'Pen', icon: Pen },
    { id: 'highlighter', label: 'Highlight', icon: Highlighter },
    { id: 'line', label: 'Line', icon: Minus },
    { id: 'rect', label: 'Rectangle', icon: Square },
    { id: 'circle', label: 'Circle', icon: Circle },
    { id: 'text', label: 'Text', icon: Type },
    { id: 'eraser', label: 'Eraser', icon: Eraser },
  ];

  return (
    <div className="space-y-4">
      {/* Top Board Switcher & Live Sync Bar */}
      <section className="bg-white border border-[#E4E8F0] rounded-2xl px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h1 className="font-display text-base font-semibold text-[#131619]">Whiteboards</h1>

          {boards.length > 0 && (
            <select
              aria-label="Select whiteboard"
              value={activeBoardId || ''}
              onChange={(e) => onSelectBoard(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF]"
            >
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
          )}

          {activeBoard && !editingTitle && (
            <button
              type="button"
              onClick={() => {
                setRenameDraft(activeBoard.title);
                setEditingTitle(true);
              }}
              className="px-2.5 py-1.5 text-xs font-medium text-[#5B6472] hover:text-[#131619] hover:bg-[#F3F5F8] rounded-lg cursor-pointer"
            >
              Rename
            </button>
          )}

          {editingTitle && (
            <form onSubmit={(e) => void handleRenameSubmit(e)} className="flex items-center gap-1.5">
              <input
                type="text"
                aria-label="Rename board"
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                className="px-2.5 py-1 text-xs bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF]"
              />
              <button
                type="submit"
                className="px-2.5 py-1 text-xs font-medium text-white bg-[#0B5CFF] rounded-lg cursor-pointer"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setEditingTitle(false)}
                className="px-2 py-1 text-xs text-[#5B6472] cursor-pointer"
              >
                Cancel
              </button>
            </form>
          )}

          <button
            type="button"
            onClick={() => setNewBoardOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#0B5CFF] bg-[#EBF3FF] hover:bg-[#DCEAFE] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Board</span>
          </button>

          {activeBoard && boards.length > 1 && (
            <button
              type="button"
              onClick={() => void onDeleteBoard(activeBoard.id)}
              aria-label="Delete current board"
              className="p-1.5 text-[#7A8494] hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Live PeerJS Sync Status */}
        <div className="flex items-center gap-2 text-xs text-[#5B6472] shrink-0">
          <Users className="w-3.5 h-3.5 text-[#0B5CFF]" />
          {connectedPeers.length === 0 ? (
            <span>No live peers connected</span>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-emerald-700 font-medium">Live sync:</span>
              <select
                aria-label="Live whiteboard sync peer"
                value={syncPeerId}
                onChange={(e) => onChangeSyncPeerId(e.target.value)}
                className="px-2.5 py-1 text-xs bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF]"
              >
                <option value="all">All Connected ({connectedPeers.length})</option>
                {connectedPeers.map((p) => (
                  <option key={p.peerId} value={p.peerId}>
                    {p.name} ({p.peerId})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </section>

      {newBoardOpen && (
        <form
          onSubmit={(e) => void handleCreateBoardSubmit(e)}
          className="bg-white border border-[#E4E8F0] rounded-2xl px-4 py-3 flex flex-wrap items-center gap-2.5"
        >
          <input
            type="text"
            aria-label="New whiteboard title"
            value={newBoardTitle}
            onChange={(e) => setNewBoardTitle(e.target.value)}
            placeholder="Board title (e.g. Architecture Diagram)"
            className="flex-1 min-w-[200px] px-3 py-1.5 text-sm bg-[#F6F8FB] border border-[#D7DFEA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B5CFF] focus:bg-white"
          />
          <button
            type="submit"
            className="px-4 py-1.5 text-xs font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg cursor-pointer"
          >
            Create
          </button>
          <button
            type="button"
            onClick={() => setNewBoardOpen(false)}
            className="px-3 py-1.5 text-xs text-[#5B6472] hover:text-[#131619] cursor-pointer"
          >
            Cancel
          </button>
        </form>
      )}

      {boardError && (
        <p role="alert" className="text-xs text-red-700 px-1">
          {boardError}
        </p>
      )}

      {/* Drawing Toolbar + Canvas */}
      <section className="bg-white border border-[#E4E8F0] rounded-2xl overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#E4E8F0] bg-[#FAFBFD] flex flex-wrap items-center justify-between gap-3">
          {/* Tools */}
          <div className="flex flex-wrap items-center gap-1">
            {tools.map((t) => {
              const Icon = t.icon;
              const active = tool === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTool(t.id)}
                  aria-label={t.label}
                  title={t.label}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0B5CFF] text-white'
                      : 'text-[#5B6472] hover:text-[#131619] hover:bg-[#EEF1F6]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Colors + Widths + Actions */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5" role="group" aria-label="Stroke colors">
              {COLOR_SWATCHES.map((sw) => (
                <button
                  key={sw.value}
                  type="button"
                  onClick={() => {
                    setColor(sw.value);
                    if (tool === 'eraser') setTool('pen');
                  }}
                  aria-label={sw.label}
                  title={sw.label}
                  className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                    color === sw.value ? 'ring-2 ring-offset-2 ring-[#0B5CFF] scale-110' : ''
                  }`}
                  style={{ backgroundColor: sw.value }}
                />
              ))}
            </div>

            <div className="h-4 w-px bg-[#D7DFEA]" aria-hidden="true" />

            <div className="flex items-center gap-1" role="group" aria-label="Stroke width">
              {STROKE_WIDTHS.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setStrokeWidth(w)}
                  aria-label={`Stroke ${w}px`}
                  className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer ${
                    strokeWidth === w
                      ? 'bg-[#EBF3FF] text-[#0B5CFF]'
                      : 'text-[#5B6472] hover:bg-[#EEF1F6]'
                  }`}
                >
                  <span
                    className="rounded-full bg-current"
                    style={{ width: w + 3, height: w + 3 }}
                  />
                </button>
              ))}
            </div>

            <div className="h-4 w-px bg-[#D7DFEA]" aria-hidden="true" />

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={elements.length === 0}
                onClick={() => {
                  const last = elements[elements.length - 1];
                  if (last) void onDeleteElement(last.id);
                }}
                aria-label="Undo last stroke"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#5B6472] hover:text-[#131619] hover:bg-[#EEF1F6] disabled:opacity-40 rounded-lg cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Undo</span>
              </button>

              <button
                type="button"
                disabled={elements.length === 0}
                onClick={() => void onClearBoard()}
                aria-label="Clear board"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#5B6472] hover:text-red-700 hover:bg-red-50 disabled:opacity-40 rounded-lg cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Clear</span>
              </button>

              <button
                type="button"
                onClick={handleExportPng}
                aria-label="Export PNG"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0B5CFF] bg-[#EBF3FF] hover:bg-[#DCEAFE] rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">PNG</span>
              </button>
            </div>
          </div>
        </div>

        {/* Interactive Canvas Surface */}
        <div ref={containerRef} className="relative w-full aspect-[16/9] min-h-[360px] bg-white">
          {!activeBoard ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <p className="text-sm text-[#5B6472]">Create a whiteboard to start drawing.</p>
              <button
                type="button"
                onClick={() => void onCreateBoard('Main Whiteboard')}
                className="px-4 py-2 text-xs font-medium text-white bg-[#0B5CFF] hover:bg-[#004AD9] rounded-lg cursor-pointer"
              >
                Create Board
              </button>
            </div>
          ) : (
            <>
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`w-full h-full block touch-none ${
                  tool === 'text'
                    ? 'cursor-text'
                    : tool === 'eraser'
                      ? 'cursor-cell'
                      : 'cursor-crosshair'
                }`}
              />

              {loadingElements && (
                <div className="absolute top-3 left-3 text-xs text-[#5B6472] bg-white/90 border border-[#E4E8F0] rounded-lg px-2.5 py-1">
                  Loading board...
                </div>
              )}

              {textInputPos && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitTextElement();
                  }}
                  style={{
                    left: `${textInputPos.pctX}%`,
                    top: `${textInputPos.pctY}%`,
                  }}
                  className="absolute z-10 flex items-center gap-1 bg-white border border-[#0B5CFF] rounded-lg p-1 shadow-md"
                >
                  <input
                    autoFocus
                    type="text"
                    value={textDraft}
                    onChange={(e) => setTextDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setTextInputPos(null);
                      }
                    }}
                    placeholder="Type text..."
                    className="px-2 py-1 text-xs focus:outline-none w-44"
                  />
                  <button
                    type="submit"
                    className="px-2 py-1 text-xs font-medium text-white bg-[#0B5CFF] rounded cursor-pointer"
                  >
                    Add
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
