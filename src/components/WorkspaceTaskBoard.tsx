import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowCounterClockwise,
  ArrowRight,
  ArrowSquareOut,
  ArrowsOut,
  ChartBar,
  ChatCircleText,
  CheckCircle,
  CheckSquare,
  Clock,
  ClockCounterClockwise,
  CloudCheck,
  CloudSlash,
  Kanban,
  LinkSimple,
  ListChecks,
  MagnifyingGlass,
  PaperPlaneTilt,
  PencilSimple,
  Play,
  Plus,
  Square,
  Tag,
  Trash,
  UserCircle,
  WarningCircle,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { isSafeExternalUrl } from '../lib/domain';
import { fetchContractBoardApi, saveContractBoardApi } from '../lib/workspaceBoardApi';
import { Modal } from './Modal';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Input, Textarea } from './ui/input';
import { Progress } from './ui/progress';

export type MiniTaskStatus = 'todo' | 'in_progress' | 'in_review' | 'approved';
export type MiniTaskPriority = 'high' | 'medium' | 'low';
export type MiniTaskAssignee = 'talent' | 'employer';
export type MiniTaskCategory = 'brief' | 'production' | 'revision' | 'handover';

export interface MiniTaskSubCheck {
  id: string;
  label: string;
  done: boolean;
}

export interface MiniTaskComment {
  id: string;
  author: string;
  text: string;
  time: string;
}

export interface MiniTaskItem {
  id: string;
  key: string;
  title: string;
  note: string;
  status: MiniTaskStatus;
  priority: MiniTaskPriority;
  assignee: MiniTaskAssignee;
  category: MiniTaskCategory;
  dueLabel: string;
  checklist: MiniTaskSubCheck[];
  comments: MiniTaskComment[];
  proofUrl?: string;
  revisionNote?: string;
  updatedAt: string;
}

interface MiniTaskActivity {
  id: string;
  text: string;
  time: string;
}

interface StoredBoardState {
  tasks: MiniTaskItem[];
  activities: MiniTaskActivity[];
  nextSeq: number;
}

interface WorkspaceTaskBoardProps {
  contractId: string;
  projectTitle: string;
  scopeSummary: string;
  employerName?: string;
  talentName?: string;
  isEmployer: boolean;
  isTalent: boolean;
  easyMode: boolean;
  actorName: string;
  fullPage?: boolean;
  onPostChatUpdate?: (message: string) => Promise<void>;
}

const STATUS_META: Record<
  MiniTaskStatus,
  {
    label: string;
    easyLabel: string;
    badgeVariant: 'neutral' | 'brand' | 'warning' | 'emerald';
    colBg: string;
    dotCls: string;
  }
> = {
  todo: {
    label: 'To Do',
    easyLabel: 'Belum Mulai',
    badgeVariant: 'neutral',
    colBg: 'bg-canvas',
    dotCls: 'bg-caption',
  },
  in_progress: {
    label: 'In Progress',
    easyLabel: 'Dikerjakan',
    badgeVariant: 'brand',
    colBg: 'bg-brand-soft/30',
    dotCls: 'bg-brand',
  },
  in_review: {
    label: 'Menunggu Approval',
    easyLabel: 'Perlu Dicek',
    badgeVariant: 'warning',
    colBg: 'bg-subtle/70',
    dotCls: 'bg-gold',
  },
  approved: {
    label: 'Approved',
    easyLabel: 'Disetujui',
    badgeVariant: 'emerald',
    colBg: 'bg-subtle/70',
    dotCls: 'bg-emerald-accent',
  },
};

const PRIORITY_META: Record<MiniTaskPriority, { label: string; cls: string }> = {
  high: { label: 'Tinggi', cls: 'bg-status-error-bg text-status-error-text border-line' },
  medium: { label: 'Sedang', cls: 'bg-subtle text-ink border-line' },
  low: { label: 'Rendah', cls: 'bg-canvas text-muted border-line' },
};

const CATEGORY_META: Record<MiniTaskCategory, { label: string; cls: string }> = {
  brief: { label: 'Brief & Konsep', cls: 'bg-subtle text-ink border-line' },
  production: { label: 'Produksi', cls: 'bg-subtle text-ink border-line' },
  revision: { label: 'Revisi', cls: 'bg-subtle text-ink border-line' },
  handover: { label: 'Serah Terima', cls: 'bg-subtle text-ink border-line' },
};

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function hydrateTask(raw: Partial<MiniTaskItem>, index: number): MiniTaskItem {
  return {
    id: raw.id || `t_${index + 1}`,
    key: raw.key || `TM-${index + 1}`,
    title: raw.title || 'Tugas Proyek',
    note: raw.note || '',
    status: raw.status || 'todo',
    priority: raw.priority || 'medium',
    assignee: raw.assignee || 'talent',
    category: raw.category || 'production',
    dueLabel: raw.dueLabel || 'Fleksibel',
    checklist: Array.isArray(raw.checklist) ? raw.checklist : [],
    comments: Array.isArray(raw.comments) ? raw.comments : [],
    proofUrl: raw.proofUrl,
    revisionNote: raw.revisionNote,
    updatedAt: raw.updatedAt || nowTimeLabel(),
  };
}

function buildInitialBoard(projectTitle: string, scopeSummary: string): StoredBoardState {
  const shortTitle = projectTitle.trim() || 'Proyek TiMu';
  const shortScope = scopeSummary.trim() || 'Sesuai kesepakatan brief awal.';
  const now = nowTimeLabel();
  return {
    nextSeq: 5,
    tasks: [
      {
        id: 't_1',
        key: 'TM-1',
        title: 'Kickoff & Konfirmasi Brief',
        note: `Menyamakan target, gaya visual, dan referensi awal untuk "${shortTitle}".`,
        status: 'approved',
        priority: 'high',
        assignee: 'employer',
        category: 'brief',
        dueLabel: 'Hari 1',
        checklist: [
          { id: 'ck_1a', label: 'Referensi & warna brand disepakati', done: true },
          { id: 'ck_1b', label: 'Target ukuran & format file dikonfirmasi', done: true },
        ],
        comments: [],
        updatedAt: now,
      },
      {
        id: 't_2',
        key: 'TM-2',
        title: 'Draft Awal & Pratinjau Konsep',
        note: 'Konsep pertama sudah siap diperiksa UMKM sebelum masuk tahap finalisasi.',
        status: 'in_review',
        priority: 'high',
        assignee: 'talent',
        category: 'production',
        dueLabel: 'Hari 2',
        checklist: [
          { id: 'ck_2a', label: 'Tata letak utama & hierarki informasi', done: true },
          { id: 'ck_2b', label: 'Pratinjau resolusi tinggi untuk review UMKM', done: true },
        ],
        comments: [
          {
            id: 'cm_1',
            author: 'Sistem TiMu',
            text: 'Draft v1 siap diperiksa. Klik "Approve Tugas" jika sudah sesuai atau "Revisi" bila ada penyesuaian.',
            time: now,
          },
        ],
        updatedAt: now,
      },
      {
        id: 't_3',
        key: 'TM-3',
        title: 'Finalisasi & Penyempurnaan Detail',
        note: `Menyesuaikan revisi minor dan menyiapkan hasil: ${shortScope.slice(0, 110)}`,
        status: 'in_progress',
        priority: 'medium',
        assignee: 'talent',
        category: 'revision',
        dueLabel: 'Hari 3',
        checklist: [
          { id: 'ck_3a', label: 'Cek ulang ejaan, angka & harga', done: true },
          { id: 'ck_3b', label: 'Terapkan catatan revisi dari UMKM', done: false },
        ],
        comments: [],
        updatedAt: now,
      },
      {
        id: 't_4',
        key: 'TM-4',
        title: 'Ekspor File Akhir & Serah Terima',
        note: 'Unggah file final siap pakai ke Ruang Kerja untuk pencairan dana Rekening Bersama.',
        status: 'todo',
        priority: 'medium',
        assignee: 'talent',
        category: 'handover',
        dueLabel: 'Hari 4',
        checklist: [
          { id: 'ck_4a', label: 'Ekspor format final siap cetak / digital', done: false },
          { id: 'ck_4b', label: 'Unggah tautan deliverable di Ruang Kerja', done: false },
        ],
        comments: [],
        updatedAt: now,
      },
    ],
    activities: [
      {
        id: 'act_1',
        text: 'Papan monitoring tugas dibuat otomatis dari ruang lingkup proyek.',
        time: now,
      },
    ],
  };
}

export const WorkspaceTaskBoard: React.FC<WorkspaceTaskBoardProps> = ({
  contractId,
  projectTitle,
  scopeSummary,
  employerName = 'UMKM',
  talentName = 'Talenta',
  isEmployer,
  isTalent,
  easyMode,
  actorName,
  fullPage = false,
  onPostChatUpdate,
}) => {
  const storageKey = `timu_ws_board_v1_${contractId}`;

  const [board, setBoard] = useState<StoredBoardState>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredBoardState;
        if (Array.isArray(parsed.tasks) && parsed.tasks.length > 0) {
          return {
            tasks: parsed.tasks.map((t, idx) => hydrateTask(t, idx)),
            activities: Array.isArray(parsed.activities) ? parsed.activities : [],
            nextSeq: typeof parsed.nextSeq === 'number' ? parsed.nextSeq : parsed.tasks.length + 1,
          };
        }
      }
    } catch {
      // fallback to default template
    }
    return buildInitialBoard(projectTitle, scopeSummary);
  });

  // Full page defaults to 4-column Jira Kanban; embedded defaults to clean List
  const [viewMode, setViewMode] = useState<'kanban' | 'list' | 'monitoring' | 'activity'>(
    fullPage ? 'kanban' : 'list'
  );
  const [syncState, setSyncState] = useState<'loading' | 'synced' | 'saving' | 'local'>('loading');
  const lastRemoteUpdatedAtRef = useRef<string | null>(null);
  const pendingSaveRef = useRef<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | MiniTaskStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | MiniTaskPriority>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<'all' | MiniTaskAssignee>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MiniTaskCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Quick Add Task Form
  const [addOpen, setAddOpen] = useState(false);
  const [addInitialStatus, setAddInitialStatus] = useState<MiniTaskStatus>('todo');
  const [newTitle, setNewTitle] = useState('');
  const [newNote, setNewNote] = useState('');
  const [newPriority, setNewPriority] = useState<MiniTaskPriority>('medium');
  const [newAssignee, setNewAssignee] = useState<MiniTaskAssignee>('talent');
  const [newCategory, setNewCategory] = useState<MiniTaskCategory>('production');
  const [newDue, setNewDue] = useState('Besok');

  // Inline Revision / Submit Review states
  const [revisingTaskId, setRevisingTaskId] = useState<string | null>(null);
  const [revisionInput, setRevisionInput] = useState('');
  const [submittingReviewId, setSubmittingReviewId] = useState<string | null>(null);
  const [proofInput, setProofInput] = useState('');
  const [showLog, setShowLog] = useState(false);

  // Drag & Drop state (Kanban)
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<MiniTaskStatus | null>(null);

  // Celebratory approval pulse animation state
  const [justApprovedId, setJustApprovedId] = useState<string | null>(null);

  // Rich Task Detail / Edit Drawer state
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [newChecklistLabel, setNewChecklistLabel] = useState('');
  const [newCommentText, setNewCommentText] = useState('');

  // Persist per-contract board state cleanly in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(board));
    } catch {
      // ignore storage quota errors
    }
  }, [board, storageKey]);

  const hydrateBoardPayload = useCallback(
    (parsed: StoredBoardState): StoredBoardState => ({
      tasks: parsed.tasks.map((t, idx) => hydrateTask(t, idx)),
      activities: Array.isArray(parsed.activities) ? parsed.activities : [],
      nextSeq: typeof parsed.nextSeq === 'number' ? parsed.nextSeq : parsed.tasks.length + 1,
    }),
    []
  );

  const persistBoardToServer = useCallback(
    (nextBoard: StoredBoardState) => {
      if (pendingSaveRef.current) {
        window.clearTimeout(pendingSaveRef.current);
      }
      setSyncState('saving');
      pendingSaveRef.current = window.setTimeout(() => {
        void (async () => {
          const res = await saveContractBoardApi(contractId, nextBoard);
          if (res.ok) {
            if (res.updatedAt) lastRemoteUpdatedAtRef.current = res.updatedAt;
            setSyncState('synced');
          } else {
            setSyncState('local');
          }
        })();
      }, 280);
    },
    [contractId]
  );

  // Hydrate from PostgreSQL on mount & live-poll every 8s so UMKM & Talent stay synchronized
  useEffect(() => {
    let cancelled = false;

    const loadRemote = async (isInitial: boolean) => {
      if (document.visibilityState === 'hidden' && !isInitial) return;
      const res = await fetchContractBoardApi<StoredBoardState>(contractId);
      if (cancelled) return;
      if (!res.ok) {
        if (isInitial) setSyncState('local');
        return;
      }
      const remoteBoard = res.data?.board;
      const remoteUpdatedAt = res.data?.updatedAt || null;
      if (remoteBoard && Array.isArray(remoteBoard.tasks) && remoteBoard.tasks.length > 0) {
        if (isInitial || (remoteUpdatedAt && remoteUpdatedAt !== lastRemoteUpdatedAtRef.current)) {
          lastRemoteUpdatedAtRef.current = remoteUpdatedAt;
          setBoard(hydrateBoardPayload(remoteBoard));
        }
        setSyncState('synced');
      } else if (isInitial) {
        // Seed initial board to server so counterparty immediately sees the same starter tasks
        setSyncState('synced');
        void saveContractBoardApi(contractId, board).then((saved) => {
          if (!cancelled && saved.ok && saved.updatedAt) {
            lastRemoteUpdatedAtRef.current = saved.updatedAt;
          }
        });
      }
    };

    void loadRemote(true);
    const interval = window.setInterval(() => {
      void loadRemote(false);
    }, 8000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      if (pendingSaveRef.current) window.clearTimeout(pendingSaveRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contractId]);

  const effectiveView = easyMode ? 'list' : viewMode;

  const activeTask = useMemo(
    () => (activeTaskId ? board.tasks.find((t) => t.id === activeTaskId) ?? null : null),
    [activeTaskId, board.tasks]
  );

  const stats = useMemo(() => {
    const total = board.tasks.length;
    const todo = board.tasks.filter((t) => t.status === 'todo').length;
    const approved = board.tasks.filter((t) => t.status === 'approved').length;
    const inReview = board.tasks.filter((t) => t.status === 'in_review').length;
    const inProgress = board.tasks.filter((t) => t.status === 'in_progress').length;
    const pct = total === 0 ? 0 : Math.round((approved / total) * 100);
    return { total, todo, approved, inReview, inProgress, pct };
  }, [board.tasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return board.tasks.filter((t) => {
      if (!easyMode && statusFilter !== 'all' && effectiveView === 'list' && t.status !== statusFilter) {
        return false;
      }
      if (!easyMode && priorityFilter !== 'all' && t.priority !== priorityFilter) {
        return false;
      }
      if (!easyMode && assigneeFilter !== 'all' && t.assignee !== assigneeFilter) {
        return false;
      }
      if (!easyMode && categoryFilter !== 'all' && t.category !== categoryFilter) {
        return false;
      }
      if (q) {
        const hay = `${t.key} ${t.title} ${t.note} ${CATEGORY_META[t.category].label}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    board.tasks,
    statusFilter,
    priorityFilter,
    assigneeFilter,
    categoryFilter,
    searchQuery,
    easyMode,
    effectiveView,
  ]);

  const pushActivity = (
    updater: (prev: MiniTaskItem[]) => MiniTaskItem[],
    activityText: string,
    bumpSeq = false
  ) => {
    const time = nowTimeLabel();
    setBoard((prev) => {
      const next: StoredBoardState = {
        tasks: updater(prev.tasks),
        activities: [
          {
            id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            text: activityText,
            time,
          },
          ...prev.activities,
        ].slice(0, 40),
        nextSeq: bumpSeq ? prev.nextSeq + 1 : prev.nextSeq,
      };
      persistBoardToServer(next);
      return next;
    });
  };

  const openAddForColumn = (col: MiniTaskStatus) => {
    setAddInitialStatus(col);
    setAddOpen(true);
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (newTitle.trim().length < 3) {
      toast.error('Judul tugas minimal 3 karakter.');
      return;
    }
    const key = `TM-${board.nextSeq}`;
    const item: MiniTaskItem = {
      id: `t_${Date.now()}`,
      key,
      title: newTitle.trim(),
      note: newNote.trim() || 'Pekerjaan bagian dari kesepakatan brief proyek.',
      status: addInitialStatus,
      priority: newPriority,
      assignee: newAssignee,
      category: newCategory,
      dueLabel: newDue.trim() || 'Fleksibel',
      checklist: [],
      comments: [],
      updatedAt: nowTimeLabel(),
    };
    pushActivity(
      (prev) => [...prev, item],
      `${actorName} menambahkan tugas ${key}: ${item.title} (${STATUS_META[addInitialStatus].label})`,
      true
    );
    setNewTitle('');
    setNewNote('');
    setAddOpen(false);
    setAddInitialStatus('todo');
    toast.success(`Tugas ${key} ditambahkan ke papan monitoring.`);
  };

  const handleUpdateTaskFields = (taskId: string, patch: Partial<MiniTaskItem>, logLabel?: string) => {
    const target = board.tasks.find((t) => t.id === taskId);
    if (!target) return;
    pushActivity(
      (prev) =>
        prev.map((t) =>
          t.id === taskId
            ? {
                ...t,
                ...patch,
                updatedAt: nowTimeLabel(),
              }
            : t
        ),
      logLabel || `${actorName} memperbarui detail ${target.key} (${target.title})`
    );
  };

  const handleMoveStatus = (task: MiniTaskItem, nextStatus: MiniTaskStatus, extra?: Partial<MiniTaskItem>) => {
    if (task.status === nextStatus && !extra) return;
    const label = STATUS_META[nextStatus].label;
    pushActivity(
      (prev) =>
        prev.map((t) =>
          t.id === task.id
            ? {
                ...t,
                ...extra,
                status: nextStatus,
                revisionNote: nextStatus === 'approved' ? undefined : extra?.revisionNote ?? t.revisionNote,
                updatedAt: nowTimeLabel(),
              }
            : t
        ),
      `${actorName} memindahkan ${task.key} (${task.title}) → ${label}`
    );
  };

  const handleApproveTask = async (task: MiniTaskItem) => {
    handleMoveStatus(task, 'approved');
    setJustApprovedId(task.id);
    window.setTimeout(() => {
      setJustApprovedId((cur) => (cur === task.id ? null : cur));
    }, 850);
    toast.success(`Tugas "${task.title}" disetujui!`);
    if (onPostChatUpdate) {
      await onPostChatUpdate(`[Approval Tugas ${task.key}] "${task.title}" telah disetujui oleh UMKM.`);
    }
  };

  const handleConfirmRevision = async (task: MiniTaskItem) => {
    const note = revisionInput.trim();
    if (note.length < 3) {
      toast.error('Tulis catatan perbaikan singkat minimal 3 karakter.');
      return;
    }
    handleMoveStatus(task, 'in_progress', { revisionNote: note });
    setRevisingTaskId(null);
    setRevisionInput('');
    toast.info(`Permintaan perbaikan untuk "${task.title}" dicatat.`);
    if (onPostChatUpdate) {
      await onPostChatUpdate(
        `↺ [Perbaikan Tugas ${task.key}] "${task.title}" perlu diperbaiki: ${note}`
      );
    }
  };

  const handleConfirmSubmitReview = async (task: MiniTaskItem) => {
    const proof = proofInput.trim();
    handleMoveStatus(task, 'in_review', {
      proofUrl: proof || task.proofUrl,
      revisionNote: undefined,
    });
    setSubmittingReviewId(null);
    setProofInput('');
    toast.success(`"${task.title}" diajukan untuk approval UMKM.`);
    if (onPostChatUpdate) {
      await onPostChatUpdate(
        `[Ajukan Review ${task.key}] "${task.title}" siap diperiksa UMKM.${proof ? ` (${proof})` : ''}`
      );
    }
  };

  const handleDeleteTask = (task: MiniTaskItem) => {
    if (activeTaskId === task.id) setActiveTaskId(null);
    pushActivity(
      (prev) => prev.filter((t) => t.id !== task.id),
      `${actorName} menghapus tugas ${task.key} (${task.title})`
    );
    toast.info(`Tugas ${task.key} dihapus.`);
  };

  // Sub-checklist handlers inside detail drawer
  const handleToggleSubCheck = (task: MiniTaskItem, checkId: string) => {
    const nextList = task.checklist.map((c) => (c.id === checkId ? { ...c, done: !c.done } : c));
    handleUpdateTaskFields(
      task.id,
      { checklist: nextList },
      `${actorName} memperbarui ceklis pada ${task.key}`
    );
  };

  const handleAddSubCheck = (e: React.FormEvent, task: MiniTaskItem) => {
    e.preventDefault();
    const label = newChecklistLabel.trim();
    if (label.length < 2) return;
    const nextItem: MiniTaskSubCheck = { id: `ck_${Date.now()}`, label, done: false };
    handleUpdateTaskFields(
      task.id,
      { checklist: [...task.checklist, nextItem] },
      `${actorName} menambah item ceklis pada ${task.key}: ${label}`
    );
    setNewChecklistLabel('');
  };

  const handleDeleteSubCheck = (task: MiniTaskItem, checkId: string) => {
    handleUpdateTaskFields(
      task.id,
      { checklist: task.checklist.filter((c) => c.id !== checkId) },
      `${actorName} menghapus item ceklis pada ${task.key}`
    );
  };

  // Per-task comment handler
  const handleAddComment = async (e: React.FormEvent, task: MiniTaskItem, syncToChat = false) => {
    e.preventDefault();
    const text = newCommentText.trim();
    if (text.length < 2) return;
    const comment: MiniTaskComment = {
      id: `cm_${Date.now()}`,
      author: actorName,
      text,
      time: nowTimeLabel(),
    };
    handleUpdateTaskFields(
      task.id,
      { comments: [...task.comments, comment] },
      `${actorName} mengomentari ${task.key}: "${text.slice(0, 60)}"`
    );
    setNewCommentText('');
    if (syncToChat && onPostChatUpdate) {
      await onPostChatUpdate(`[${task.key} · ${task.title}] ${text}`);
      toast.success('Komentar tersimpan & diteruskan ke Chat Proyek.');
    }
  };

  // Drag & Drop handlers for Kanban columns
  const handleDragStart = (e: React.DragEvent, taskId: string) => {
    setDraggingTaskId(taskId);
    e.dataTransfer.setData('text/plain', taskId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDropOnColumn = (e: React.DragEvent, targetCol: MiniTaskStatus) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('text/plain') || draggingTaskId;
    setDraggingTaskId(null);
    setDragOverCol(null);
    if (!taskId) return;
    const task = board.tasks.find((t) => t.id === taskId);
    if (!task || task.status === targetCol) return;

    if (targetCol === 'approved' && !(isEmployer || !isTalent)) {
      toast.error('Hanya UMKM yang dapat menyetujui (Approve) tugas.');
      return;
    }
    handleMoveStatus(task, targetCol);
    toast.success(`${task.key} dipindahkan ke ${STATUS_META[targetCol].label}.`);
  };

  const assigneeDisplay = (assignee: MiniTaskAssignee) =>
    assignee === 'employer' ? employerName : talentName;

  const renderTaskActions = (task: MiniTaskItem, compact = false) => {
    const canApprove = isEmployer || !isTalent;
    const canWork = isTalent || isEmployer;

    return (
      <div className="space-y-2 pt-2">
        {revisingTaskId === task.id && (
          <div className="rounded-[var(--radius-md)] border border-line-strong bg-subtle p-3 space-y-2">
            <label className="block text-xs font-bold text-ink">
              Catatan perbaikan untuk {task.key}:
            </label>
            <Input
              type="text"
              value={revisionInput}
              onChange={(e) => setRevisionInput(e.target.value)}
              placeholder="Contoh: Warna judul diperjelas & harga diperbesar..."
              className="bg-surface text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="brand"
                onClick={() => void handleConfirmRevision(task)}
              >
                Kirim Catatan
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setRevisingTaskId(null);
                  setRevisionInput('');
                }}
              >
                Batal
              </Button>
            </div>
          </div>
        )}

        {submittingReviewId === task.id && (
          <div className="rounded-[var(--radius-md)] border border-brand/30 bg-brand-soft/50 p-3 space-y-2">
            <label className="block text-xs font-bold text-ink">
              Tautan / catatan singkat hasil {task.key} (opsional):
            </label>
            <Input
              type="text"
              value={proofInput}
              onChange={(e) => setProofInput(e.target.value)}
              placeholder="Contoh: https://drive.google.com/... atau 'Draft v1 siap dicek'"
              className="bg-surface text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="brand"
                onClick={() => void handleConfirmSubmitReview(task)}
              >
                <PaperPlaneTilt className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                Ajukan Approval
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setSubmittingReviewId(null);
                  setProofInput('');
                }}
              >
                Batal
              </Button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          {task.status === 'todo' && canWork && (
            <Button
              type="button"
              size={easyMode ? 'default' : 'sm'}
              variant="outline"
              onClick={() => handleMoveStatus(task, 'in_progress')}
              className={easyMode ? 'w-full sm:w-auto font-bold' : compact ? 'h-8 px-2.5 text-xs' : ''}
            >
              <Play className="h-3.5 w-3.5 text-brand" weight="fill" aria-hidden="true" />
              <span>{easyMode ? 'Mulai Kerjakan Tugas Ini' : 'Mulai'}</span>
            </Button>
          )}

          {task.status === 'in_progress' && canWork && (
            <Button
              type="button"
              size={easyMode ? 'default' : 'sm'}
              variant="brand"
              onClick={() => {
                setSubmittingReviewId(task.id);
                setProofInput(task.proofUrl || '');
              }}
              className={easyMode ? 'w-full sm:w-auto font-bold' : compact ? 'h-8 px-2.5 text-xs' : ''}
            >
              <ArrowRight className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
              <span>{easyMode ? 'Selesai · Minta Persetujuan' : 'Ajukan Review'}</span>
            </Button>
          )}

          {task.status === 'in_review' && canApprove && (
            <>
              <Button
                type="button"
                size={easyMode ? 'default' : 'sm'}
                variant="emerald"
                data-testid={`approve-mini-task-${task.key}`}
                onClick={() => void handleApproveTask(task)}
                className={easyMode ? 'flex-1 font-extrabold' : compact ? 'h-8 px-2.5 text-xs' : ''}
              >
                <CheckCircle className="h-4 w-4" weight="fill" aria-hidden="true" />
                <span>{easyMode ? 'Setujui Pekerjaan Ini' : 'Approve'}</span>
              </Button>
              <Button
                type="button"
                size={easyMode ? 'default' : 'sm'}
                variant="outline"
                onClick={() => {
                  setRevisingTaskId(task.id);
                  setRevisionInput('');
                }}
                className={easyMode ? 'flex-1 font-bold' : compact ? 'h-8 px-2.5 text-xs' : ''}
              >
                <ArrowCounterClockwise className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                <span>{easyMode ? 'Minta Perbaiki' : 'Revisi'}</span>
              </Button>
            </>
          )}

          {task.status === 'approved' && (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-ink">
              <CheckCircle className="h-4 w-4 text-emerald-accent" weight="fill" aria-hidden="true" />
              <span>Disetujui · {task.updatedAt}</span>
            </span>
          )}

          {!easyMode && (
            <button
              type="button"
              onClick={() => setActiveTaskId(task.id)}
              className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-muted hover:bg-subtle hover:text-brand transition-colors"
            >
              <PencilSimple className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Detail</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <Card
        className={`${fullPage ? 'p-5 sm:p-7' : 'p-5 sm:p-6'} space-y-5 shadow-card`}
        data-testid="workspace-task-board"
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className={fullPage ? 'type-h2 text-ink' : 'type-h3 text-ink'}>
                {easyMode
                  ? 'Daftar Ceklis Pekerjaan Kecil'
                  : fullPage
                  ? 'Papan Monitoring & Approval Tugas'
                  : 'Monitoring & Approval Tugas'}
              </h2>
              {!easyMode && (
                <>
                  <Badge variant="brand" className="tabular-nums">
                    {fullPage ? 'Mode Workspace · Live' : 'Mini-Board'}
                  </Badge>
                  <span
                    className={`inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-0.5 text-[10px] font-bold ${
                      syncState === 'synced'
                        ? 'bg-emerald-soft text-emerald-ink'
                        : syncState === 'saving'
                        ? 'bg-brand-soft text-brand'
                        : 'bg-subtle text-muted'
                    }`}
                  >
                    {syncState === 'local' ? (
                      <CloudSlash className="h-3 w-3" weight="bold" />
                    ) : (
                      <CloudCheck className="h-3 w-3" weight="bold" />
                    )}
                    <span>
                      {syncState === 'synced'
                        ? 'Tersinkron Server'
                        : syncState === 'saving'
                        ? 'Menyimpan...'
                        : syncState === 'loading'
                        ? 'Memuat...'
                        : 'Cache Lokal'}
                    </span>
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-muted">
              {easyMode
                ? `${stats.approved} dari ${stats.total} pekerjaan kecil sudah Anda setujui. Klik tombol hijau untuk menyetujui yang perlu dicek.`
                : fullPage
                ? 'Seret kartu antar kolom (drag & drop), klik kartu untuk membuka sub-ceklis, lampiran, dan komentar per tugas.'
                : 'Pecah proyek menjadi tugas kecil, pantau progres ala Jira, atau buka halaman penuh untuk papan 4 kolom.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!easyMode && (
              <div className="inline-flex rounded-[var(--radius-md)] border border-line bg-canvas p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('kanban')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                    effectiveView === 'kanban'
                      ? 'bg-surface text-brand shadow-xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <Kanban className="h-3.5 w-3.5" weight="duotone" aria-hidden="true" />
                  <span>Kanban</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                    effectiveView === 'list'
                      ? 'bg-surface text-brand shadow-xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <ListChecks className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                  <span>Daftar</span>
                </button>
                {fullPage && (
                  <>
                    <button
                      type="button"
                      onClick={() => setViewMode('monitoring')}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                        effectiveView === 'monitoring'
                          ? 'bg-surface text-brand shadow-xs'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      <ChartBar className="h-3.5 w-3.5" weight="duotone" aria-hidden="true" />
                      <span>Monitoring</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('activity')}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                        effectiveView === 'activity'
                          ? 'bg-surface text-brand shadow-xs'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      <ClockCounterClockwise className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                      <span>Aktivitas ({board.activities.length})</span>
                    </button>
                  </>
                )}
              </div>
            )}

            <Button
              type="button"
              variant="brand"
              size="sm"
              onClick={() => openAddForColumn('todo')}
            >
              <Plus className="h-4 w-4" weight="bold" aria-hidden="true" />
              <span>{easyMode ? 'Tambah Pekerjaan' : 'Tambah Tugas'}</span>
            </Button>

            {!fullPage && (
              <Button asChild variant="outline" size="sm">
                <Link to={`/workspace/${contractId}/board`}>
                  <ArrowsOut className="h-4 w-4 text-brand" weight="bold" aria-hidden="true" />
                  <span>{easyMode ? 'Buka Layar Penuh' : 'Mode Workspace Penuh'}</span>
                </Link>
              </Button>
            )}
          </div>
        </div>

        {/* All-Approved Ready-for-Escrow Banner */}
        {stats.total > 0 && stats.approved === stats.total && (
          <div className="animate-approve-burst flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-emerald-accent/40 bg-emerald-soft/70 px-4 py-3.5">
            <div className="flex items-center gap-2.5">
              <CheckCircle className="h-6 w-6 text-emerald-accent shrink-0" weight="fill" />
              <div>
                <p className="text-sm font-extrabold text-emerald-ink">
                  Semua {stats.total} tugas kecil sudah disetujui (100%)!
                </p>
                <p className="text-xs text-emerald-ink/80">
                  {isEmployer
                    ? 'Anda sudah bisa melanjutkan pemeriksaan hasil akhir & pencairan dana Escrow 90/10.'
                    : 'Semua tahap beres! Silakan kirim deliverable final di Ruang Kerja untuk pencairan dana.'}
                </p>
              </div>
            </div>
            {fullPage && (
              <Button asChild variant="emerald" size="sm">
                <Link to={`/workspace/${contractId}`}>
                  <span>Ke Serah Terima &amp; Escrow</span>
                  <ArrowRight className="h-4 w-4" weight="bold" aria-hidden="true" />
                </Link>
              </Button>
            )}
          </div>
        )}

        {/* Mode Sederhana Spotlight Decision Card: Highlights the #1 task needing UMKM approval right now */}
        {easyMode && (isEmployer || !isTalent) && stats.inReview > 0 && (() => {
          const spotlight = board.tasks.find((t) => t.status === 'in_review');
          if (!spotlight) return null;
          return (
            <div className="animate-pop-in rounded-[var(--radius-lg)] border-2 border-line-strong bg-subtle p-5 space-y-3.5 shadow-card">
              <div className="flex items-center gap-2 text-ink">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-subtle text-ink font-extrabold text-sm animate-float-gentle">
                  !
                </span>
                <div>
                  <p className="text-xs font-extrabold tracking-normal text-ink">
                    Perlu Keputusan Anda Sekarang
                  </p>
                  <h3 className="font-display text-lg font-extrabold text-ink">
                    {spotlight.title}
                  </h3>
                </div>
              </div>
              <p className="text-sm text-ink/90 leading-relaxed">{spotlight.note}</p>
              {spotlight.proofUrl && (
                <p className="text-sm font-bold text-brand break-all">
                  Hasil / Catatan: {spotlight.proofUrl}
                </p>
              )}
              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <Button
                  type="button"
                  variant="emerald"
                  size="lg"
                  className="flex-1 font-extrabold text-base"
                  onClick={() => void handleApproveTask(spotlight)}
                >
                  <CheckCircle className="h-5 w-5" weight="fill" />
                  <span>YA, SETUJU PEKERJAAN INI</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="flex-1 font-extrabold bg-surface"
                  onClick={() => {
                    setRevisingTaskId(spotlight.id);
                    setRevisionInput('');
                  }}
                >
                  <ArrowCounterClockwise className="h-5 w-5" weight="bold" />
                  <span>MINTA PERBAIKI</span>
                </Button>
              </div>
            </div>
          );
        })()}

        {/* Progress & KPI Strip */}
        <div className="space-y-3 rounded-[var(--radius-lg)] border border-line-subtle bg-canvas p-4">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-ink">
              Progres Pekerjaan Kecil ({stats.approved}/{stats.total} Disetujui)
            </span>
            <span className="tabular-nums text-brand">{stats.pct}%</span>
          </div>
          <Progress value={stats.pct} className="h-2.5 bg-subtle [&>*]:bg-emerald-accent" />

          <div className={`grid gap-2 pt-1 text-center text-xs ${fullPage ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
            {fullPage && (
              <div className="rounded-[var(--radius-md)] border border-line bg-surface px-2.5 py-2 text-ink">
                <p className="tabular-nums text-base font-extrabold text-muted">{stats.todo}</p>
                <p className="text-[11px] font-semibold text-muted">
                  {easyMode ? 'Belum Mulai' : 'To Do'}
                </p>
              </div>
            )}
            <div className="rounded-[var(--radius-md)] border border-line bg-surface px-2.5 py-2 text-ink">
              <p className="tabular-nums text-base font-extrabold text-brand">{stats.inProgress}</p>
              <p className="text-[11px] font-semibold text-muted">Dikerjakan</p>
            </div>
            <div
              className={`rounded-[var(--radius-md)] px-2.5 py-2 border ${
                stats.inReview > 0
                  ? 'border-line-strong bg-subtle text-ink'
                  : 'border-line bg-surface text-muted'
              }`}
            >
              <p className="tabular-nums text-base font-extrabold">{stats.inReview}</p>
              <p className="text-[11px] font-semibold">
                {easyMode ? 'Perlu Dicek' : 'Perlu Approval'}
              </p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-emerald-accent/30 bg-emerald-soft/60 px-2.5 py-2 text-emerald-ink">
              <p className="tabular-nums text-base font-extrabold">{stats.approved}</p>
              <p className="text-[11px] font-semibold">Disetujui</p>
            </div>
          </div>
        </div>

        {/* Full-Page Search & Filter Bar */}
        {fullPage && !easyMode && effectiveView !== 'activity' && effectiveView !== 'monitoring' && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 items-center">
            <div className="relative sm:col-span-5">
              <MagnifyingGlass
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-caption"
                aria-hidden="true"
              />
              <Input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari tugas (kode TM-1, judul, catatan)..."
                className="pl-9 text-xs bg-canvas"
              />
            </div>
            <div className="sm:col-span-2">
              <select
                aria-label="Filter prioritas"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as 'all' | MiniTaskPriority)}
                className="h-10 w-full rounded-[var(--radius-md)] border border-line bg-canvas px-3 text-xs font-semibold text-ink"
              >
                <option value="all">Semua Prioritas</option>
                <option value="high">Prioritas: Tinggi</option>
                <option value="medium">Prioritas: Sedang</option>
                <option value="low">Prioritas: Rendah</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <select
                aria-label="Filter penanggung jawab"
                value={assigneeFilter}
                onChange={(e) => setAssigneeFilter(e.target.value as 'all' | MiniTaskAssignee)}
                className="h-10 w-full rounded-[var(--radius-md)] border border-line bg-canvas px-3 text-xs font-semibold text-ink"
              >
                <option value="all">Semua PIC</option>
                <option value="talent">PIC: {talentName}</option>
                <option value="employer">PIC: {employerName}</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <select
                aria-label="Filter kategori"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | MiniTaskCategory)}
                className="h-10 w-full rounded-[var(--radius-md)] border border-line bg-canvas px-3 text-xs font-semibold text-ink"
              >
                <option value="all">Semua Kategori</option>
                <option value="brief">Brief &amp; Konsep</option>
                <option value="production">Produksi</option>
                <option value="revision">Revisi</option>
                <option value="handover">Serah Terima</option>
              </select>
            </div>
          </div>
        )}

        {/* Inline Add Task Form */}
        {addOpen && (
          <form
            onSubmit={handleAddTask}
            className="animate-pop-in rounded-[var(--radius-lg)] border border-brand/30 bg-brand-soft/40 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-brand">
                {easyMode
                  ? 'Tambah Pekerjaan Kecil Baru'
                  : `Buat Sub-Tugas Baru · Kolom ${STATUS_META[addInitialStatus].label}`}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className={easyMode ? 'sm:col-span-7' : 'sm:col-span-5'}>
                <Input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Contoh: Revisi ukuran font daftar harga"
                  className="bg-surface"
                />
              </div>
              {!easyMode && (
                <>
                  <div className="sm:col-span-2">
                    <select
                      aria-label="Prioritas tugas"
                      value={newPriority}
                      onChange={(e) => setNewPriority(e.target.value as MiniTaskPriority)}
                      className="h-10 w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-2.5 text-xs font-semibold text-ink"
                    >
                      <option value="high">Tinggi</option>
                      <option value="medium">Sedang</option>
                      <option value="low">Rendah</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <select
                      aria-label="Kategori tugas"
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value as MiniTaskCategory)}
                      className="h-10 w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-2.5 text-xs font-semibold text-ink"
                    >
                      <option value="brief">Brief</option>
                      <option value="production">Produksi</option>
                      <option value="revision">Revisi</option>
                      <option value="handover">Serah Terima</option>
                    </select>
                  </div>
                  <div className="sm:col-span-1">
                    <select
                      aria-label="Penanggung jawab"
                      value={newAssignee}
                      onChange={(e) => setNewAssignee(e.target.value as MiniTaskAssignee)}
                      className="h-10 w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-2 text-xs font-semibold text-ink"
                    >
                      <option value="talent">Talenta</option>
                      <option value="employer">UMKM</option>
                    </select>
                  </div>
                </>
              )}
              <div className={easyMode ? 'sm:col-span-5' : 'sm:col-span-2'}>
                <Input
                  type="text"
                  value={newDue}
                  onChange={(e) => setNewDue(e.target.value)}
                  placeholder="Target (mis. Hari 3)"
                  className="bg-surface text-xs"
                />
              </div>
            </div>
            <Input
              type="text"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Catatan singkat / kriteria selesai (opsional)"
              className="bg-surface text-xs"
            />
            <div className="flex items-center justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setAddOpen(false)}>
                Batal
              </Button>
              <Button type="submit" variant="brand" size="sm">
                Simpan Tugas
              </Button>
            </div>
          </form>
        )}

        {/* Status Filter Pills (Standard Mode List View) */}
        {!easyMode && effectiveView === 'list' && (
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `Semua (${board.tasks.length})` },
                { id: 'in_review', label: `Perlu Approval (${stats.inReview})` },
                { id: 'in_progress', label: `In Progress (${stats.inProgress})` },
                { id: 'todo', label: `To Do (${stats.todo})` },
                { id: 'approved', label: `Approved (${stats.approved})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`rounded-[var(--radius-sm)] px-3 py-1 text-xs font-bold transition-colors ${
                  statusFilter === f.id
                    ? 'bg-brand text-brand-fg'
                    : 'border border-line bg-canvas text-muted hover:text-ink'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}

        {/* VIEW 0: Monitoring & Progres Analytics Tab (Full-Page Mode Workspace) */}
        {effectiveView === 'monitoring' ? (
          <div className="space-y-5 animate-fade-slide">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Progress per Category */}
              <div className="rounded-[var(--radius-lg)] border border-line bg-canvas p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-extrabold text-ink">
                    Progres per Tahap / Kategori
                  </h3>
                  <span className="tabular-nums text-xs font-bold text-brand">
                    {stats.approved}/{stats.total} Selesai
                  </span>
                </div>
                <div className="space-y-3">
                  {(['brief', 'production', 'revision', 'handover'] as MiniTaskCategory[]).map(
                    (catKey) => {
                      const items = board.tasks.filter((t) => t.category === catKey);
                      const done = items.filter((t) => t.status === 'approved').length;
                      const pct = items.length === 0 ? 0 : Math.round((done / items.length) * 100);
                      return (
                        <div key={catKey} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-ink">{CATEGORY_META[catKey].label}</span>
                            <span className="tabular-nums text-muted">
                              {done}/{items.length} ({pct}%)
                            </span>
                          </div>
                          <Progress value={pct} className="h-2 bg-subtle [&>*]:bg-brand" />
                        </div>
                      );
                    }
                  )}
                </div>
              </div>

              {/* PIC Workload & Approval Attention */}
              <div className="rounded-[var(--radius-lg)] border border-line bg-canvas p-5 space-y-4">
                <h3 className="font-display text-sm font-extrabold text-ink">
                  Distribusi PIC &amp; Status Persetujuan
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  {(['talent', 'employer'] as MiniTaskAssignee[]).map((pic) => {
                    const picTasks = board.tasks.filter((t) => t.assignee === pic);
                    const picDone = picTasks.filter((t) => t.status === 'approved').length;
                    return (
                      <div
                        key={pic}
                        className="rounded-[var(--radius-md)] border border-line bg-surface p-3.5 space-y-1"
                      >
                        <p className="text-[11px] font-bold text-muted">
                          {pic === 'talent' ? 'Talenta' : 'UMKM'}
                        </p>
                        <p className="font-display text-sm font-extrabold text-ink truncate">
                          {assigneeDisplay(pic)}
                        </p>
                        <p className="tabular-nums text-xs font-bold text-brand">
                          {picDone}/{picTasks.length} tugas disetujui
                        </p>
                      </div>
                    );
                  })}
                </div>

                {/* High Priority / Needs Approval List */}
                <div className="space-y-2 pt-1">
                  <p className="text-xs font-extrabold text-ink">
                    Butuh Perhatian Segera (Menunggu Approval / Prioritas Tinggi)
                  </p>
                  {board.tasks.filter(
                    (t) => t.status === 'in_review' || (t.priority === 'high' && t.status !== 'approved')
                  ).length === 0 ? (
                    <p className="rounded-[var(--radius-md)] border border-emerald-accent/30 bg-emerald-soft/50 px-3 py-2.5 text-xs font-semibold text-emerald-ink">
                      Tidak ada hambatan. Semua tugas prioritas tinggi berjalan lancar!
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {board.tasks
                        .filter(
                          (t) =>
                            t.status === 'in_review' ||
                            (t.priority === 'high' && t.status !== 'approved')
                        )
                        .map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setActiveTaskId(t.id)}
                            className="w-full flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line bg-surface px-3 py-2 text-left text-xs hover:border-brand transition-colors"
                          >
                            <span className="font-bold text-ink truncate">
                              <span className="tabular-nums text-caption mr-1.5">{t.key}</span>
                              {t.title}
                            </span>
                            <Badge variant={STATUS_META[t.status].badgeVariant}>
                              {STATUS_META[t.status].label}
                            </Badge>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : effectiveView === 'activity' ? (
          <div className="space-y-2.5">
            {board.activities.length === 0 ? (
              <p className="rounded-[var(--radius-md)] border border-line bg-canvas px-4 py-8 text-center text-xs text-muted">
                Belum ada aktivitas tercatat.
              </p>
            ) : (
              board.activities.map((act) => (
                <div
                  key={act.id}
                  className="flex items-start gap-3 rounded-[var(--radius-md)] border border-line bg-canvas px-4 py-3 text-xs"
                >
                  <span className="tabular-nums font-bold text-brand shrink-0">{act.time}</span>
                  <span className="text-ink leading-relaxed">{act.text}</span>
                </div>
              ))
            )}
          </div>
        ) : effectiveView === 'list' ? (
          /* VIEW 2: Clean List / Easy-Mode Checklist */
          <div className="space-y-3">
            {filteredTasks.length === 0 ? (
              <p className="rounded-[var(--radius-md)] border border-line bg-canvas px-4 py-6 text-center text-xs text-muted">
                Tidak ada tugas yang cocok dengan filter saat ini.
              </p>
            ) : (
              filteredTasks.map((task) => {
                const meta = STATUS_META[task.status];
                const prio = PRIORITY_META[task.priority];
                const cat = CATEGORY_META[task.category];
                const doneChecks = task.checklist.filter((c) => c.done).length;
                return (
                  <div
                    key={task.id}
                    className={`timu-card-interactive animate-fade-slide rounded-[var(--radius-lg)] border p-4 transition-colors ${
                      justApprovedId === task.id ? 'animate-approve-burst' : ''
                    } ${
                      task.status === 'in_review'
                        ? 'border-line-strong bg-subtle'
                        : task.status === 'approved'
                        ? 'border-emerald-accent/30 bg-emerald-soft/20'
                        : 'border-line bg-surface hover:border-brand/35'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {!easyMode && (
                            <span className="tabular-nums text-[11px] font-bold text-caption">
                              {task.key}
                            </span>
                          )}
                          <Badge variant={meta.badgeVariant}>
                            {easyMode ? meta.easyLabel : meta.label}
                          </Badge>
                          {!easyMode && (
                            <>
                              <span
                                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${prio.cls}`}
                              >
                                {prio.label}
                              </span>
                              <span
                                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${cat.cls}`}
                              >
                                {cat.label}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted">
                                <UserCircle className="h-3.5 w-3.5 text-caption" aria-hidden="true" />
                                {assigneeDisplay(task.assignee)}
                              </span>
                            </>
                          )}
                          <span className="inline-flex items-center gap-1 text-[11px] text-caption">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {task.dueLabel}
                          </span>
                          {task.checklist.length > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-canvas px-1.5 py-0.5 tabular-nums text-[10px] font-bold text-ink border border-line">
                              <CheckSquare className="h-3 w-3 text-emerald-accent" weight="bold" />
                              {doneChecks}/{task.checklist.length}
                            </span>
                          )}
                          {task.comments.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-muted">
                              <ChatCircleText className="h-3.5 w-3.5" />
                              {task.comments.length}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => !easyMode && setActiveTaskId(task.id)}
                          className={`text-left font-display font-bold text-ink ${
                            easyMode ? 'text-base cursor-default' : 'text-sm hover:text-brand'
                          } ${task.status === 'approved' ? 'line-through opacity-75' : ''}`}
                        >
                          {task.title}
                        </button>
                        <p className="text-xs text-muted leading-relaxed">{task.note}</p>

                        {task.proofUrl && (
                          <p className="text-xs font-semibold text-brand break-all">
                            Bukti/Catatan: {task.proofUrl}
                          </p>
                        )}
                        {task.revisionNote && (
                          <p className="inline-flex items-center gap-1.5 rounded-lg bg-status-error-bg px-2.5 py-1 text-xs font-semibold text-status-error-text">
                            <WarningCircle className="h-3.5 w-3.5 shrink-0" weight="bold" />
                            Revisi UMKM: {task.revisionNote}
                          </p>
                        )}
                      </div>

                      {!easyMode && (
                        <button
                          type="button"
                          title="Hapus tugas"
                          aria-label={`Hapus tugas ${task.title}`}
                          onClick={() => handleDeleteTask(task)}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-caption hover:bg-status-error-bg hover:text-status-error-text transition-colors"
                        >
                          <Trash className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {renderTaskActions(task)}
                  </div>
                );
              })
            )}
          </div>
        ) : (
          /* VIEW 3: 4-Column Jira-Style Kanban Board (Full 4-col horizontal in fullPage, 2-col in embedded) */
          <div
            className={`grid grid-cols-1 gap-3.5 ${
              fullPage ? 'md:grid-cols-2 xl:grid-cols-4' : 'sm:grid-cols-2'
            }`}
          >
            {(['todo', 'in_progress', 'in_review', 'approved'] as MiniTaskStatus[]).map((col) => {
              const colMeta = STATUS_META[col];
              const colTasks = filteredTasks.filter((t) => t.status === col);
              const isDropTarget = dragOverCol === col;
              return (
                <div
                  key={col}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverCol !== col) setDragOverCol(col);
                  }}
                  onDragLeave={() => {
                    if (dragOverCol === col) setDragOverCol(null);
                  }}
                  onDrop={(e) => handleDropOnColumn(e, col)}
                  className={`flex flex-col rounded-[var(--radius-lg)] border p-3 space-y-2.5 transition-colors min-h-[240px] ${
                    colMeta.colBg
                  } ${
                    isDropTarget
                      ? 'border-brand ring-2 ring-brand/40 bg-brand-soft/40'
                      : 'border-line'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 px-1">
                    <div className="flex items-center gap-2">
                      <span className={`h-2.5 w-2.5 rounded-full ${colMeta.dotCls}`} />
                      <span className="text-xs font-extrabold text-ink">{colMeta.label}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-[var(--radius-sm)] bg-surface px-2 py-0.5 tabular-nums text-[11px] font-bold text-muted border border-line">
                        {colTasks.length}
                      </span>
                      {col !== 'approved' && (
                        <button
                          type="button"
                          title={`Tambah tugas di ${colMeta.label}`}
                          aria-label={`Tambah tugas di ${colMeta.label}`}
                          onClick={() => openAddForColumn(col)}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-brand transition-colors"
                        >
                          <Plus className="h-3.5 w-3.5" weight="bold" />
                        </button>
                      )}
                    </div>
                  </div>

                  {colTasks.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center rounded-[var(--radius-md)] border border-dashed border-line bg-surface/60 px-3 py-8 text-center text-[11px] text-caption">
                      {isDropTarget ? 'Lepaskan kartu di sini' : 'Tarik kartu ke sini atau tambah baru'}
                    </div>
                  ) : (
                    <div className="space-y-2.5 flex-1">
                      {colTasks.map((task) => {
                        const doneChecks = task.checklist.filter((c) => c.done).length;
                        const cat = CATEGORY_META[task.category];
                        return (
                          <div
                            key={task.id}
                            draggable
                            onDragStart={(e) => handleDragStart(e, task.id)}
                            onDragEnd={() => {
                              setDraggingTaskId(null);
                              setDragOverCol(null);
                            }}
                            className={`timu-card-interactive animate-pop-in rounded-[var(--radius-md)] border border-line bg-surface p-3.5 shadow-xs space-y-2 cursor-grab active:cursor-grabbing hover:border-brand/40 transition-colors ${
                              justApprovedId === task.id ? 'animate-approve-burst' : ''
                            } ${
                              draggingTaskId === task.id ? 'opacity-50 scale-[0.97] rotate-1' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="tabular-nums text-[10px] font-bold text-caption">
                                {task.key} · {task.dueLabel}
                              </span>
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${PRIORITY_META[task.priority].cls}`}
                              >
                                {PRIORITY_META[task.priority].label}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => setActiveTaskId(task.id)}
                              className="block w-full text-left font-display text-sm font-bold text-ink leading-snug hover:text-brand transition-colors"
                            >
                              {task.title}
                            </button>

                            <p className="text-[11px] text-muted line-clamp-2 leading-relaxed">
                              {task.note}
                            </p>

                            {/* Category, Checklist Progress & Comment Count Row */}
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${cat.cls}`}
                              >
                                {cat.label}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded bg-canvas px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                                <UserCircle className="h-3 w-3" />
                                {assigneeDisplay(task.assignee)}
                              </span>
                              {task.checklist.length > 0 && (
                                <span className="inline-flex items-center gap-1 rounded bg-canvas px-1.5 py-0.5 tabular-nums text-[10px] font-bold text-ink">
                                  <CheckSquare
                                    className="h-3 w-3 text-emerald-accent"
                                    weight="bold"
                                  />
                                  {doneChecks}/{task.checklist.length}
                                </span>
                              )}
                              {task.comments.length > 0 && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-muted">
                                  <ChatCircleText className="h-3 w-3" />
                                  {task.comments.length}
                                </span>
                              )}
                            </div>

                            {task.revisionNote && (
                              <p className="rounded-lg bg-status-error-bg px-2 py-1 text-[11px] font-semibold text-status-error-text">
                                Revisi: {task.revisionNote}
                              </p>
                            )}

                            {renderTaskActions(task, true)}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Compact Activity Log Toggle (Embedded mode only) */}
        {!fullPage && !easyMode && board.activities.length > 0 && (
          <div className="border-t border-line-subtle pt-3">
            <button
              type="button"
              onClick={() => setShowLog((v) => !v)}
              className="text-xs font-bold text-muted hover:text-brand transition-colors"
            >
              {showLog
                ? 'Sembunyikan Log Aktivitas Tugas ▲'
                : `Lihat Log Aktivitas Tugas (${board.activities.length}) ▼`}
            </button>
            {showLog && (
              <ul className="mt-2.5 space-y-1.5 text-xs text-muted">
                {board.activities.map((act) => (
                  <li key={act.id} className="flex items-start gap-2">
                    <span className="tabular-nums text-[11px] font-bold text-caption shrink-0">
                      {act.time}
                    </span>
                    <span>{act.text}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Card>

      {/* Jira-Style Task Detail & Edit Side Drawer */}
      <Modal
        open={Boolean(activeTask)}
        onClose={() => {
          setActiveTaskId(null);
          setNewChecklistLabel('');
          setNewCommentText('');
        }}
        variant="drawer"
        maxWidthClass="max-w-[580px]"
        badge={
          activeTask ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="brand" className="tabular-nums">
                {activeTask.key}
              </Badge>
              <Badge variant={STATUS_META[activeTask.status].badgeVariant}>
                {STATUS_META[activeTask.status].label}
              </Badge>
            </div>
          ) : undefined
        }
        title={activeTask?.title || 'Detail Tugas'}
        description="Ubah detail tugas, centang sub-ceklis, tambahkan tautan bukti, atau diskusikan langsung di sini."
      >
        {activeTask && (
          <div className="space-y-6">
            {/* Core Editable Fields */}
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-ink">Judul Tugas</label>
                <Input
                  type="text"
                  value={activeTask.title}
                  onChange={(e) => handleUpdateTaskFields(activeTask.id, { title: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-ink">Status Kolom</label>
                  <select
                    value={activeTask.status}
                    onChange={(e) => {
                      const next = e.target.value as MiniTaskStatus;
                      if (next === 'approved' && !(isEmployer || !isTalent)) {
                        toast.error('Hanya UMKM yang dapat menyetujui tugas.');
                        return;
                      }
                      handleMoveStatus(activeTask, next);
                    }}
                    className="h-10 w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-3 text-xs font-semibold text-ink"
                  >
                    <option value="todo">To Do</option>
                    <option value="in_progress">In Progress</option>
                    <option value="in_review">Menunggu Approval</option>
                    <option value="approved">Approved</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-ink">Prioritas</label>
                  <select
                    value={activeTask.priority}
                    onChange={(e) =>
                      handleUpdateTaskFields(activeTask.id, {
                        priority: e.target.value as MiniTaskPriority,
                      })
                    }
                    className="h-10 w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-3 text-xs font-semibold text-ink"
                  >
                    <option value="high">Tinggi</option>
                    <option value="medium">Sedang</option>
                    <option value="low">Rendah</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-ink">
                    <span className="inline-flex items-center gap-1">
                      <Tag className="h-3.5 w-3.5" /> Kategori
                    </span>
                  </label>
                  <select
                    value={activeTask.category}
                    onChange={(e) =>
                      handleUpdateTaskFields(activeTask.id, {
                        category: e.target.value as MiniTaskCategory,
                      })
                    }
                    className="h-10 w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-3 text-xs font-semibold text-ink"
                  >
                    <option value="brief">Brief &amp; Konsep</option>
                    <option value="production">Produksi</option>
                    <option value="revision">Revisi</option>
                    <option value="handover">Serah Terima</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-ink">PIC / Penanggung Jawab</label>
                  <select
                    value={activeTask.assignee}
                    onChange={(e) =>
                      handleUpdateTaskFields(activeTask.id, {
                        assignee: e.target.value as MiniTaskAssignee,
                      })
                    }
                    className="h-10 w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-3 text-xs font-semibold text-ink"
                  >
                    <option value="talent">Talenta ({talentName})</option>
                    <option value="employer">UMKM ({employerName})</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-ink">Target Waktu</label>
                <Input
                  type="text"
                  value={activeTask.dueLabel}
                  onChange={(e) =>
                    handleUpdateTaskFields(activeTask.id, { dueLabel: e.target.value })
                  }
                  placeholder="Contoh: Hari 2 / 20 Des"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-ink">
                  Deskripsi &amp; Kriteria Selesai
                </label>
                <Textarea
                  rows={3}
                  value={activeTask.note}
                  onChange={(e) => handleUpdateTaskFields(activeTask.id, { note: e.target.value })}
                  placeholder="Jelaskan detail pekerjaan atau standar kualitas yang diharapkan..."
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-ink">
                  <span className="inline-flex items-center gap-1">
                    <LinkSimple className="h-3.5 w-3.5" /> Tautan Bukti / File Pratinjau (Opsional)
                  </span>
                </label>
                <div className="flex gap-2">
                  <Input
                    type="text"
                    value={activeTask.proofUrl || ''}
                    onChange={(e) =>
                      handleUpdateTaskFields(activeTask.id, { proofUrl: e.target.value })
                    }
                    placeholder="https://drive.google.com/... atau https://figma.com/..."
                  />
                  {activeTask.proofUrl && isSafeExternalUrl(activeTask.proofUrl) && (
                    <Button asChild variant="outline" size="sm" className="shrink-0">
                      <a href={activeTask.proofUrl} target="_blank" rel="noopener noreferrer">
                        <ArrowSquareOut className="h-4 w-4" />
                        <span>Buka</span>
                      </a>
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Sub-Checklist inside Task */}
            <div className="space-y-3 rounded-[var(--radius-lg)] border border-line bg-canvas p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-extrabold text-ink">
                  Sub-Ceklis Pekerjaan (
                  {activeTask.checklist.filter((c) => c.done).length}/{activeTask.checklist.length})
                </p>
              </div>
              {activeTask.checklist.length > 0 && (
                <Progress
                  value={Math.round(
                    (activeTask.checklist.filter((c) => c.done).length /
                      activeTask.checklist.length) *
                      100
                  )}
                  className="h-1.5 bg-subtle [&>*]:bg-emerald-accent"
                />
              )}
              <div className="space-y-1.5">
                {activeTask.checklist.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] bg-surface px-3 py-2 border border-line-subtle"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleSubCheck(activeTask, item.id)}
                      className="flex items-center gap-2 text-left text-xs font-medium text-ink flex-1"
                    >
                      {item.done ? (
                        <CheckSquare
                          className="h-4 w-4 text-emerald-accent shrink-0"
                          weight="fill"
                        />
                      ) : (
                        <Square className="h-4 w-4 text-caption shrink-0" />
                      )}
                      <span className={item.done ? 'line-through text-muted' : ''}>
                        {item.label}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label="Hapus ceklis"
                      onClick={() => handleDeleteSubCheck(activeTask, item.id)}
                      className="text-caption hover:text-status-error-text p-1"
                    >
                      <Trash className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <form
                onSubmit={(e) => handleAddSubCheck(e, activeTask)}
                className="flex items-center gap-2"
              >
                <Input
                  type="text"
                  value={newChecklistLabel}
                  onChange={(e) => setNewChecklistLabel(e.target.value)}
                  placeholder="Tambah langkah kecil baru..."
                  className="bg-surface text-xs h-9"
                />
                <Button type="submit" variant="outline" size="sm">
                  <Plus className="h-3.5 w-3.5" weight="bold" />
                  <span>Tambah</span>
                </Button>
              </form>
            </div>

            {/* Per-Task Comments */}
            <div className="space-y-3 rounded-[var(--radius-lg)] border border-line bg-canvas p-4">
              <p className="text-xs font-extrabold text-ink">
                Diskusi Tugas ({activeTask.comments.length})
              </p>
              {activeTask.comments.length === 0 ? (
                <p className="text-xs text-muted">
                  Belum ada catatan diskusi di tugas ini.
                </p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {activeTask.comments.map((cm) => (
                    <div
                      key={cm.id}
                      className="rounded-[var(--radius-md)] border border-line-subtle bg-surface px-3 py-2 space-y-0.5"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-brand">{cm.author}</span>
                        <span className="tabular-nums text-caption">{cm.time}</span>
                      </div>
                      <p className="text-xs text-ink leading-relaxed">{cm.text}</p>
                    </div>
                  ))}
                </div>
              )}
              <form
                onSubmit={(e) => void handleAddComment(e, activeTask, false)}
                className="space-y-2"
              >
                <Input
                  type="text"
                  value={newCommentText}
                  onChange={(e) => setNewCommentText(e.target.value)}
                  placeholder="Tulis komentar atau catatan teknis untuk tugas ini..."
                  className="bg-surface text-xs"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="submit" variant="brand" size="sm" disabled={!newCommentText.trim()}>
                    Simpan Komentar
                  </Button>
                  {onPostChatUpdate && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!newCommentText.trim()}
                      onClick={(e) => void handleAddComment(e, activeTask, true)}
                    >
                      <PaperPlaneTilt className="h-3.5 w-3.5" weight="bold" />
                      <span>Simpan &amp; Kirim ke Chat</span>
                    </Button>
                  )}
                </div>
              </form>
            </div>

            {/* Footer Quick Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleDeleteTask(activeTask)}
                className="text-status-error-text hover:bg-status-error-bg border-line"
              >
                <Trash className="h-4 w-4" />
                <span>Hapus Tugas</span>
              </Button>

              {activeTask.status === 'in_review' && (isEmployer || !isTalent) && (
                <Button
                  type="button"
                  variant="emerald"
                  size="sm"
                  onClick={() => void handleApproveTask(activeTask)}
                >
                  <CheckCircle className="h-4 w-4" weight="fill" />
                  <span>Approve Tugas Ini</span>
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
};
