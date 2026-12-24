import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GitBranch,
  Loader2,
  LogOut,
  Paperclip,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Send,
  CheckCircle2,
  Trash2,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { useCurrentUser, useDb } from '../lib/hooks';
import {
  ApiError,
  addEntry,
  addMember,
  archiveTask,
  canAccept,
  canCancelOrArchive,
  canClaim,
  canEditTask,
  canManageMembers,
  canMoveStatus,
  canUnblock,
  canWriteEntry,
  cancelTask,
  claimTask,
  deleteEntry,
  leaveTask,
  moveTaskStatus,
  removeMember,
  setOwner,
  unblockTask,
  updateEntry,
  updateMemberResponsibility,
  uploadAttachment,
  visibleEntries,
} from '../lib/api';
import type {
  Attachment,
  EntryType,
  ProgressEntry,
  Task,
  TaskStatus,
  User,
} from '../lib/types';
import { STATUS_LABEL } from '../lib/types';
import {
  cn,
  formatDate,
  formatDateTime,
  formatRelative,
  isOverdue,
} from '../lib/format';
import { Markdown } from '../components/Markdown';
import { AttachmentList } from '../components/AttachmentList';
import { EditTaskDrawer } from '../components/EditTaskDrawer';
import { Modal } from '../components/ui/Overlay';
import { useToast } from '../components/ui/Toast';
import {
  Avatar,
  BlockedBadge,
  PriorityBadge,
  SourceBadge,
  StatusBadge,
  TagChip,
  TypeBadge,
} from '../components/ui/Badges';

const secondaryBtn =
  'inline-flex items-center justify-center gap-1.5 min-h-[44px] px-gutter-md py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-title text-label-lg whitespace-nowrap cursor-pointer transition-colors duration-state-change hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const accentBtn =
  'inline-flex items-center justify-center gap-1.5 min-h-[44px] px-gutter-md py-gutter-sm rounded bg-accent text-white font-title text-label-lg whitespace-nowrap cursor-pointer transition-colors duration-state-change hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

const dangerBtn =
  'inline-flex items-center justify-center gap-1.5 min-h-[44px] px-gutter-md py-gutter-sm rounded border border-light-error dark:border-dark-error text-light-error dark:text-dark-error font-title text-label-lg whitespace-nowrap cursor-pointer transition-colors duration-state-change hover:bg-light-error-container dark:hover:bg-dark-error-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const inputClass =
  'min-h-[44px] px-gutter-md py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-sm text-light-on-surface dark:text-dark-on-surface focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-ring';

function plainPreview(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^#+\s*/gm, '')
    .replace(/^-\s+/gm, '')
    .replace(/[*`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function EntryView({
  entry,
  author,
  currentUser,
  expanded,
  onToggle,
  editing,
  editContent,
  setEditContent,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onDelete,
}: {
  entry: ProgressEntry;
  author: User | undefined;
  currentUser: User;
  expanded: boolean;
  onToggle: () => void;
  editing: boolean;
  editContent: string;
  setEditContent: (v: string) => void;
  onStartEdit: () => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onDelete: () => void;
}) {
  if (entry.type === 'system') {
    return (
      <div className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container px-3 py-2 flex items-center gap-2 text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
        <UserPlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="flex-1 min-w-0 break-words">系统事件：{entry.content}</span>
        <span className="tabular-nums shrink-0">{formatDateTime(entry.createdAt).slice(5, 16)}</span>
      </div>
    );
  }

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={false}
        className="timeline-collapsed-row entry-enter w-full text-left rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-2 flex items-center gap-2 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high cursor-pointer transition-all duration-200 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Avatar user={author} size="xs" />
        <span className="font-title text-body-sm text-light-on-surface dark:text-dark-on-surface whitespace-nowrap shrink-0">
          {author?.name ?? '未知成员'}
        </span>
        <TypeBadge type={entry.type} />
        <SourceBadge source={entry.source} />
        <span className="flex-1 min-w-0 truncate text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {plainPreview(entry.content)}
        </span>
        <span className="text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums whitespace-nowrap shrink-0">
          {formatRelative(entry.createdAt)}
        </span>
        <ChevronDown
          className="w-4 h-4 shrink-0 text-light-on-surface-variant dark:text-dark-on-surface-variant"
          aria-hidden="true"
        />
      </button>
    );
  }

  const isOwn = entry.authorId === currentUser.id;

  return (
    <div className="timeline-entry-expanded entry-enter rounded-md border border-light-primary/50 dark:border-dark-primary/40 bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-md flex flex-col gap-gutter-sm">
      <div className="flex items-center gap-2 flex-wrap">
        <Avatar user={author} size="sm" />
        <span className="font-title text-body-sm text-light-on-surface dark:text-dark-on-surface">
          {author?.name ?? '未知成员'}
          {entry.source === 'mcp' ? ' (AI Agent)' : ''}
        </span>
        <TypeBadge type={entry.type} />
        <SourceBadge source={entry.source} />
        <span className="ml-auto text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
          {formatRelative(entry.createdAt)}
        </span>
        <button
          type="button"
          onClick={onToggle}
          aria-label="收起进展详情"
          aria-expanded={true}
          className="w-8 h-8 inline-flex items-center justify-center rounded hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronUp className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {editing ? (
        <div className="flex flex-col gap-gutter-sm">
          <textarea
            rows={3}
            value={editContent}
            onChange={(e) => setEditContent(e.target.value)}
            className={inputClass}
            aria-label="编辑进展内容"
          />
          <div className="flex items-center justify-end gap-gutter-sm">
            <button type="button" onClick={onCancelEdit} className={secondaryBtn}>
              取消
            </button>
            <button type="button" onClick={onSaveEdit} className={accentBtn}>
              保存修改
            </button>
          </div>
        </div>
      ) : (
        <>
          <Markdown content={entry.content} />
          <AttachmentList attachments={entry.attachments} />
          {entry.attachmentName && (!entry.attachments || entry.attachments.length === 0) && (
            <div className="inline-flex items-center gap-1.5 self-start px-2 py-1 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
              {entry.attachmentName}
            </div>
          )}
          <div className="flex items-center gap-3 text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {entry.editedAt && <span>已编辑</span>}
            {isOwn && (
              <>
                <button
                  type="button"
                  onClick={onStartEdit}
                  className="inline-flex items-center gap-1 text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  编辑
                </button>
                <button
                  type="button"
                  onClick={onDelete}
                  className="inline-flex items-center gap-1 text-light-error dark:text-dark-error hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  删除
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function TaskDetailPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  const backTo = from || '/board';
  const backLabel = backTo.startsWith('/my-tasks') ? '我的 Task' : '看板';
  const db = useDb();
  const user = useCurrentUser();
  const { showToast } = useToast();

  const task = db.tasks.find((t) => t.id === id);
  const usersMap = useMemo(() => new Map(db.users.map((u) => [u.id, u])), [db.users]);
  const entries = useMemo(() => (task ? visibleEntries(db, task.id) : []), [db, task]);
  const latestNonSystemId = entries.find((e) => e.type !== 'system')?.id ?? null;

  const [expandedIds, setExpandedIds] = useState<Set<string>>(
    () => new Set(latestNonSystemId ? [latestNonSystemId] : []),
  );
  useEffect(() => {
    setExpandedIds(new Set(latestNonSystemId ? [latestNonSystemId] : []));
  }, [latestNonSystemId]);

  const [entryType, setEntryType] = useState<EntryType>('progress');
  const [content, setContent] = useState('');
  const [uploadedAttachments, setUploadedAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [deleteEntryId, setDeleteEntryId] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimSize, setClaimSize] = useState('');
  const [claimNeeds, setClaimNeeds] = useState('');
  const [confirmAction, setConfirmAction] = useState<'cancel' | 'archive' | null>(null);

  const [memberModal, setMemberModal] = useState<
    { mode: 'add' } | { mode: 'edit'; userId: string } | null
  >(null);
  const [memberUserId, setMemberUserId] = useState('');
  const [memberResp, setMemberResp] = useState('');
  const [ownerOpen, setOwnerOpen] = useState(false);

  if (!task || !user) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-gutter-md px-gutter-lg py-section text-center">
        <AlertCircle className="w-8 h-8 text-light-on-surface-variant dark:text-dark-on-surface-variant" />
        <h1 className="font-headline text-headline-md">Task 不存在</h1>
        <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          该 Task 可能已被删除或链接有误。
        </p>
        <Link to="/board" className={accentBtn}>
          返回看板
        </Link>
      </div>
    );
  }

  const initiator = usersMap.get(task.initiatorId);
  const owner = task.ownerId ? usersMap.get(task.ownerId) : undefined;
  const overdue = isOverdue(task.dueDate, task.status);
  const isEnded = task.status === 'done' || task.status === 'cancelled';
  const canEdit = canEditTask(user, task) && !task.archivedAt;
  const canClaimTask = canClaim(user, task);
  const canAcceptNow = canAccept(user, task) && task.status === 'in_review';
  const isOwner = task.ownerId === user.id;
  const isMember = task.members.some((m) => m.userId === user.id);
  const currentTask: Task = task;

  async function move(target: TaskStatus) {
    try {
      await moveTaskStatus(currentTask.id, target);
      showToast(`状态已更新为「${STATUS_LABEL[target]}」`);
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : '状态流转失败。', 'error');
    }
  }

  async function handleAttachmentChange(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setUploading(true);
    const uploaded: Attachment[] = [];
    for (const file of files) {
      try {
        const att = await uploadAttachment(currentTask.id, file);
        uploaded.push(att);
      } catch (err) {
        showToast(
          err instanceof ApiError ? err.message : `附件「${file.name}」上传失败，请重试。`,
          'error',
        );
      }
    }
    if (uploaded.length > 0) {
      setUploadedAttachments((prev) => [...prev, ...uploaded]);
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = '';
  }

  async function handlePublish() {
    try {
      await addEntry(currentTask.id, {
        type: entryType,
        content,
        attachmentIds: uploadedAttachments.map((a) => a.id),
      });
      showToast(entryType === 'block' ? '已发布阻塞进展' : '进展已发布');
      setContent('');
      setUploadedAttachments([]);
      setEntryType('progress');
      if (fileRef.current) fileRef.current.value = '';
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : '发布失败，请重试。', 'error');
    }
  }

  async function handleLeave() {
    setLeaving(true);
    try {
      await leaveTask(currentTask.id);
      showToast('已退出协作');
      setLeaveOpen(false);
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : '退出协作失败，请重试。', 'error');
    } finally {
      setLeaving(false);
    }
  }

  async function handleClaim() {
    try {
      await claimTask(currentTask.id, {
        teamSizeTarget: claimSize ? Number(claimSize) : null,
        teamNeeds: claimNeeds,
      });
      showToast(`你已认领 ${currentTask.id}，现在是该 Task 的 Owner`);
      setClaimOpen(false);
      setClaimSize('');
      setClaimNeeds('');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : '认领失败。', 'error');
    }
  }

  async function handleUnblock() {
    try {
      await unblockTask(currentTask.id);
      showToast('已解除阻塞');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : '操作失败。', 'error');
    }
  }

  async function handleConfirmAction() {
    if (!confirmAction) return;
    try {
      if (confirmAction === 'cancel') {
        await cancelTask(currentTask.id);
        showToast(`${currentTask.id} 已取消`);
      } else {
        await archiveTask(currentTask.id);
        showToast(`${currentTask.id} 已归档`);
      }
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : '操作失败。', 'error');
    }
    setConfirmAction(null);
  }

  function openAddMember() {
    const candidates = db.users.filter(
      (u) =>
        u.isActive &&
        u.id !== currentTask.ownerId &&
        !currentTask.members.some((m) => m.userId === u.id),
    );
    setMemberUserId(candidates[0]?.id ?? '');
    setMemberResp('');
    setMemberModal({ mode: 'add' });
  }

  function openEditMember(userId: string) {
    const m = currentTask.members.find((x) => x.userId === userId);
    setMemberResp(m?.responsibility ?? '');
    setMemberModal({ mode: 'edit', userId });
  }

  async function handleMemberSubmit() {
    if (!memberModal) return;
    try {
      if (memberModal.mode === 'add') {
        if (!memberUserId) {
          showToast('请选择要添加的成员。', 'error');
          return;
        }
        await addMember(currentTask.id, memberUserId, memberResp);
        showToast('已添加协作成员');
      } else {
        await updateMemberResponsibility(currentTask.id, memberModal.userId, memberResp);
        showToast('分工说明已更新');
      }
      setMemberModal(null);
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : '操作失败。', 'error');
    }
  }

  async function handleRemoveMember(userId: string) {
    try {
      await removeMember(currentTask.id, userId);
      showToast('已移除协作成员');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : '操作失败。', 'error');
    }
  }

  async function handleSetOwner(userId: string | null) {
    try {
      await setOwner(currentTask.id, userId);
      showToast(
        userId ? `Owner 已变更为 ${usersMap.get(userId)?.name ?? ''}` : '已重新设为待认领',
      );
      setOwnerOpen(false);
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : '操作失败。', 'error');
    }
  }

  async function handleSaveEdit() {
    if (!editingId) return;
    try {
      await updateEntry(editingId, editContent);
      showToast('进展已更新');
      setEditingId(null);
      setEditContent('');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : '保存失败。', 'error');
    }
  }

  async function handleDeleteEntry() {
    if (!deleteEntryId) return;
    try {
      await deleteEntry(deleteEntryId);
      showToast('已删除该条进展');
      setDeleteEntryId(null);
      if (editingId === deleteEntryId) setEditingId(null);
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : '删除失败。', 'error');
    }
  }

  function toggleEntry(entryId: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(entryId)) next.delete(entryId);
      else next.add(entryId);
      return next;
    });
  }

  const memberCandidates = db.users.filter(
    (u) =>
      u.isActive &&
      u.id !== task.ownerId &&
      !task.members.some((m) => m.userId === u.id),
  );

  const canManage = canManageMembers(user, task) && !task.archivedAt;
  const canPost = canWriteEntry(user, task) && !task.archivedAt;

  return (
    <div className="flex-1 px-gutter-md lg:px-gutter-lg py-gutter-lg flex flex-col gap-gutter-md min-w-0">
      {/* Breadcrumb */}
      <Link
        to={backTo}
        className="inline-flex items-center gap-1.5 self-start text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        <span>返回{backLabel} / {task.id}</span>
      </Link>

      {/* Header */}
      <header className="flex flex-col lg:flex-row lg:items-start justify-between gap-gutter-md">
        <div className="flex flex-col gap-gutter-sm min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              {task.id}
            </span>
            <StatusBadge status={task.status} />
            {task.priority !== 'medium' && (
              <PriorityBadge priority={task.priority} verbose />
            )}
            {task.blocked && <BlockedBadge />}
            {task.archivedAt && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <Archive className="w-3 h-3" aria-hidden="true" />
                已归档
              </span>
            )}
          </div>
          <h1 className="page-title font-headline text-[26px] leading-9 font-bold text-light-on-surface dark:text-dark-on-surface break-words">
            {task.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
          {canClaimTask && (
            <button type="button" onClick={() => setClaimOpen(true)} className={accentBtn}>
              <UserPlus className="w-4 h-4" aria-hidden="true" />
              认领 Task
            </button>
          )}
          {task.status === 'forming' && canMoveStatus(user, task, 'in_progress') && (
            <button type="button" onClick={() => move('in_progress')} className={accentBtn}>
              <Play className="w-4 h-4" aria-hidden="true" />
              开始执行
            </button>
          )}
          {task.status === 'in_progress' && canMoveStatus(user, task, 'in_review') && (
            <button type="button" onClick={() => move('in_review')} className={accentBtn}>
              <Send className="w-4 h-4" aria-hidden="true" />
              提交验收
            </button>
          )}
          {canAcceptNow && (
            <>
              <button type="button" onClick={() => move('done')} className={accentBtn}>
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                验收通过
              </button>
              <button type="button" onClick={() => move('in_progress')} className={secondaryBtn}>
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                打回进行中
              </button>
            </>
          )}
          {canEdit && (
            <button type="button" onClick={() => setEditOpen(true)} className={secondaryBtn}>
              <Pencil className="w-4 h-4" aria-hidden="true" />
              编辑
            </button>
          )}
          {canCancelOrArchive(user, task) && !task.archivedAt && !isEnded && (
            <button
              type="button"
              onClick={() => setConfirmAction('cancel')}
              className={dangerBtn}
            >
              <XCircle className="w-4 h-4" aria-hidden="true" />
              取消 Task
            </button>
          )}
          {canCancelOrArchive(user, task) &&
            !task.archivedAt &&
            isEnded && (
              <button
                type="button"
                onClick={() => setConfirmAction('archive')}
                className={secondaryBtn}
              >
                <Archive className="w-4 h-4" aria-hidden="true" />
                归档
              </button>
            )}
        </div>
      </header>

      {/* Blocked banner */}
      {task.blocked && (
        <div
          role="status"
          className="blocked-banner rounded-md border border-status-blocked/40 bg-light-error-container dark:bg-dark-error-container px-gutter-md py-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-sm"
        >
          <p className="flex items-start gap-gutter-sm text-body-sm text-light-on-error-container dark:text-dark-on-error-container">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <span className="font-title font-semibold">当前处于阻塞状态：</span>
              {task.blockedReason || '等待解除阻塞'}
            </span>
          </p>
          {canUnblock(user, task) && !task.archivedAt && (
            <button
              type="button"
              onClick={handleUnblock}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-gutter-md rounded bg-status-blocked text-white font-title text-label-lg whitespace-nowrap cursor-pointer hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 shrink-0"
            >
              解除阻塞
            </button>
          )}
        </div>
      )}

      {/* Body */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-gutter-lg items-start">
        <div className="flex flex-col gap-gutter-md min-w-0">
          {/* Info card */}
          <section
            aria-label="Task 信息"
            className="tech-card rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-lg flex flex-col gap-gutter-md"
          >
            <div>
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface mb-gutter-sm">
                需求描述
              </h2>
              {task.description.trim() ? (
                <Markdown content={task.description} />
              ) : (
                <p className="text-body-sm italic text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  暂无需求描述。
                </p>
              )}
            </div>

            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-gutter-md">
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface mb-gutter-sm">
                技术方案
              </h2>
              {task.techSolution.trim() ? (
                <Markdown content={task.techSolution} />
              ) : (
                <p className="text-body-sm italic text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  待补充 — 点击右上角「编辑」补充架构设计与接口契约。
                </p>
              )}
            </div>

            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-gutter-md">
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface mb-gutter-sm">
                关联代码仓
              </h2>
              {task.repos.length === 0 ? (
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  暂未关联代码仓。
                </p>
              ) : (
                <div className="flex flex-col gap-gutter-sm">
                  {task.repos.map((repo, idx) => (
                    <a
                      key={repo.id}
                      href={repo.url}
                      target="_blank"
                      rel="noreferrer"
                      className="group flex items-center gap-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container px-gutter-sm py-gutter-sm hover:border-light-primary/50 dark:hover:border-dark-primary/50 cursor-pointer"
                    >
                      {idx % 2 === 0 ? (
                        <GitBranch
                          className="w-4 h-4 shrink-0 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                          aria-hidden="true"
                        />
                      ) : (
                        <span
                          className="w-4 h-4 shrink-0 inline-flex items-center justify-center font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                          aria-hidden="true"
                        >
                          &gt;_
                        </span>
                      )}
                      <span className="font-title text-body-sm text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
                        {repo.name}
                      </span>
                      <span className="flex-1 min-w-0 truncate font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {repo.url}
                      </span>
                      <ExternalLink
                        className="w-4 h-4 shrink-0 text-light-on-surface-variant dark:text-dark-on-surface-variant group-hover:text-light-primary dark:group-hover:text-dark-primary"
                        aria-hidden="true"
                      />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Timeline card */}
          <section
            aria-label="进展时间线"
            className="tech-card rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-lg flex flex-col gap-gutter-md"
          >
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                进展时间线（{entries.length}）
              </h2>
              <span className="text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
                默认仅展开最新一条，点击摘要行展开历史
              </span>
            </div>

            {canPost ? (
              <div className="tech-input-surface rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-gutter-sm flex flex-col gap-gutter-sm">
                <textarea
                  rows={3}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="记录最新进展、阻塞原因或里程碑（支持 Markdown）..."
                  aria-label="记录最新进展"
                  className="w-full resize-y min-h-[84px] px-gutter-md py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant/70 dark:placeholder:text-dark-on-surface-variant/70 focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <select
                    value={entryType}
                    onChange={(e) => setEntryType(e.target.value as EntryType)}
                    aria-label="进展类型"
                    className="min-h-[40px] px-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-sm cursor-pointer focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="progress">类型：进展</option>
                    <option value="block">类型：阻塞</option>
                    <option value="milestone">类型：里程碑</option>
                  </select>
                  <input
                    ref={fileRef}
                    type="file"
                    multiple
                    aria-label="上传附件"
                    className="hidden"
                    onChange={handleAttachmentChange}
                  />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={uploading}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-sm text-light-on-surface dark:text-dark-on-surface cursor-pointer hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {uploading ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Paperclip className="w-4 h-4" aria-hidden="true" />
                    )}
                    {uploading ? '上传中…' : '上传附件'}
                  </button>
                  {uploadedAttachments.map((att) => (
                    <span
                      key={att.id}
                      className="inline-flex items-center gap-1 max-w-[240px] px-2 py-1 rounded bg-light-surface-container-high dark:bg-dark-surface-container-high text-label-sm font-label"
                    >
                      <Paperclip className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{att.originalName}</span>
                      <button
                        type="button"
                        aria-label={`移除附件 ${att.originalName}`}
                        onClick={() =>
                          setUploadedAttachments((prev) => prev.filter((a) => a.id !== att.id))
                        }
                        className="cursor-pointer hover:text-light-error shrink-0"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={handlePublish}
                    disabled={!content.trim() || uploading}
                    className="ml-auto inline-flex items-center justify-center gap-1.5 min-h-[40px] px-gutter-md rounded bg-accent text-white font-title text-label-lg cursor-pointer transition-colors hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    发布进展
                  </button>
                </div>
              </div>
            ) : (
              !task.archivedAt && (
                <p className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container px-gutter-md py-gutter-sm text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  只有 Owner、Members、发起人或 Admin 可以记录进展。
                </p>
              )
            )}

            <div className="flex flex-col gap-gutter-sm">
              {entries.length === 0 && (
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  还没有任何进展记录。
                </p>
              )}
              {entries.map((entry) => {
                const author = entry.authorId ? usersMap.get(entry.authorId) : undefined;
                return (
                  <EntryView
                    key={entry.id}
                    entry={entry}
                    author={author}
                    currentUser={user}
                    expanded={expandedIds.has(entry.id)}
                    onToggle={() => toggleEntry(entry.id)}
                    editing={editingId === entry.id}
                    editContent={editContent}
                    setEditContent={setEditContent}
                    onStartEdit={() => {
                      setEditingId(entry.id);
                      setEditContent(entry.content);
                      setExpandedIds((prev) => new Set(prev).add(entry.id));
                    }}
                    onSaveEdit={handleSaveEdit}
                    onCancelEdit={() => {
                      setEditingId(null);
                      setEditContent('');
                    }}
                    onDelete={() => setDeleteEntryId(entry.id)}
                  />
                );
              })}
            </div>
          </section>
        </div>

        {/* Right column */}
        <aside
          aria-label="协作信息"
          className="tech-card rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-lg flex flex-col gap-gutter-sm lg:sticky lg:top-20"
        >
          <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface mb-gutter-xs">
            协作信息
          </h2>

          <div className="flex items-center justify-between gap-gutter-sm py-1.5 text-body-sm">
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">发起人</span>
            <span className="font-title text-light-on-surface dark:text-dark-on-surface">
              {initiator?.name ?? '未知'}
              {initiator?.systemRole === 'admin' ? ' (Admin)' : ''}
            </span>
          </div>

          <div className="flex items-center justify-between gap-gutter-sm py-1.5 text-body-sm">
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Owner</span>
            <span className="flex items-center gap-2">
              {owner ? (
                <>
                  <Avatar user={owner} size="xs" />
                  <span className="font-title text-light-on-surface dark:text-dark-on-surface">
                    {owner.name}
                  </span>
                </>
              ) : (
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  待认领
                </span>
              )}
              {user.systemRole === 'admin' && !task.archivedAt && !isEnded && (
                <button
                  type="button"
                  onClick={() => setOwnerOpen(true)}
                  className="text-label-sm font-label text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                >
                  变更
                </button>
              )}
            </span>
          </div>

          <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-gutter-sm">
            <div className="flex items-center justify-between mb-gutter-sm">
              <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Members（{task.members.length}）
              </span>
              <span className="inline-flex items-center gap-gutter-sm">
                {isMember && !isOwner && (
                  <button
                    type="button"
                    onClick={() => setLeaveOpen(true)}
                    className="inline-flex items-center gap-1 text-label-sm font-label text-light-error dark:text-dark-error hover:underline cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    退出协作
                  </button>
                )}
                {canManage && (
                  <button
                    type="button"
                    onClick={openAddMember}
                    className="inline-flex items-center gap-1 text-label-sm font-label text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    添加
                  </button>
                )}
              </span>
            </div>
            {task.members.length === 0 ? (
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                暂无协作成员，Owner 可独立完成。
              </p>
            ) : (
              <div className="flex flex-col gap-gutter-xs">
                {task.members.map((m) => {
                  const mu = usersMap.get(m.userId);
                  return (
                    <div
                      key={m.userId}
                      className="flex items-center justify-between gap-2 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high px-gutter-sm py-1.5 text-body-sm"
                    >
                      <button
                        type="button"
                        disabled={!canManage}
                        onClick={() => openEditMember(m.userId)}
                        className={cn(
                          'text-left min-w-0 flex-1 truncate text-light-on-surface dark:text-dark-on-surface',
                          canManage && 'cursor-pointer hover:underline',
                        )}
                        title={canManage ? '点击编辑分工说明' : undefined}
                      >
                        {mu?.name ?? '未知成员'}
                        {m.responsibility ? ` · ${m.responsibility}` : ''}
                      </button>
                      {canManage && (
                        <button
                          type="button"
                          aria-label={`移除 ${mu?.name ?? '成员'}`}
                          onClick={() => handleRemoveMember(m.userId)}
                          className="w-7 h-7 inline-flex items-center justify-center rounded hover:bg-light-error-container dark:hover:bg-dark-error-container hover:text-light-error cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-gutter-sm flex flex-col gap-gutter-xs text-body-sm">
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">组队需求</span>
            <span className="text-light-on-surface dark:text-dark-on-surface">
              {task.teamSizeTarget || task.teamNeeds
                ? [
                    task.teamSizeTarget ? `目标 ${task.teamSizeTarget} 人` : null,
                    task.teamNeeds || null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : '未填写组队需求'}
            </span>
          </div>

          <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-gutter-sm flex items-center justify-between gap-2 text-body-sm">
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">标签</span>
            <span className="flex flex-wrap gap-1 justify-end">
              {task.tags.length > 0 ? (
                task.tags.map((t) => <TagChip key={t} tag={t} />)
              ) : (
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">—</span>
              )}
            </span>
          </div>

          <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-gutter-sm flex items-center justify-between gap-4 text-body-sm">
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">截止日期</span>
            <span
              className={cn(
                'font-label text-label-sm tabular-nums',
                overdue ? 'text-status-blocked' : 'text-light-on-surface dark:text-dark-on-surface',
              )}
            >
              {formatDate(task.dueDate)}
              {overdue ? '（已逾期）' : ''}
            </span>
          </div>

          <div className="flex items-center justify-between gap-4 text-body-sm">
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">创建时间</span>
            <span className="font-label text-label-sm tabular-nums text-light-on-surface dark:text-dark-on-surface">
              {formatDateTime(task.createdAt)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-4 text-body-sm">
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">最后更新</span>
            <span className="font-label text-label-sm tabular-nums text-light-on-surface dark:text-dark-on-surface">
              {formatDateTime(task.updatedAt)}
            </span>
          </div>
        </aside>
      </div>

      {/* Claim modal */}
      <Modal
        open={claimOpen}
        onClose={() => setClaimOpen(false)}
        title={`认领 ${task.id}`}
        footer={
          <>
            <button type="button" onClick={() => setClaimOpen(false)} className={secondaryBtn}>
              取消
            </button>
            <button type="button" onClick={handleClaim} className={accentBtn}>
              认领 Task
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-gutter-md">
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            认领后你将成为该 Task 的 Owner，状态进入「组队中」。可以填写组队需求，也可以稍后直接开始执行。
          </p>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-title text-label-lg">目标人数（可选）</span>
            <input
              type="number"
              min={1}
              max={20}
              value={claimSize}
              onChange={(e) => setClaimSize(e.target.value)}
              placeholder="例如：3"
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-title text-label-lg">所需能力 / 角色（可选）</span>
            <input
              type="text"
              value={claimNeeds}
              onChange={(e) => setClaimNeeds(e.target.value)}
              placeholder="例如：需 Node.js / MCP SDK 经验"
              className={inputClass}
            />
          </label>
        </div>
      </Modal>

      {/* Add/edit member modal */}
      <Modal
        open={!!memberModal}
        onClose={() => setMemberModal(null)}
        title={memberModal?.mode === 'edit' ? '编辑分工说明' : '添加协作成员'}
        footer={
          <>
            <button type="button" onClick={() => setMemberModal(null)} className={secondaryBtn}>
              取消
            </button>
            <button type="button" onClick={handleMemberSubmit} className={accentBtn}>
              {memberModal?.mode === 'edit' ? '保存' : '添加成员'}
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-gutter-md">
          {memberModal?.mode === 'add' &&
            (memberCandidates.length === 0 ? (
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                暂无可添加的成员。
              </p>
            ) : (
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-title text-label-lg">选择成员</span>
                <select
                  value={memberUserId}
                  onChange={(e) => setMemberUserId(e.target.value)}
                  className={`${inputClass} cursor-pointer`}
                >
                  {memberCandidates.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}（{u.username}）
                    </option>
                  ))}
                </select>
              </label>
            ))}
          {memberModal?.mode === 'edit' && (
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              成员：{usersMap.get(memberModal.userId)?.name ?? '未知成员'}
            </p>
          )}
          <label className="flex flex-col gap-gutter-xs">
            <span className="font-title text-label-lg">分工说明</span>
            <input
              type="text"
              value={memberResp}
              onChange={(e) => setMemberResp(e.target.value)}
              placeholder="例如：MCP 协议适配"
              className={inputClass}
            />
          </label>
        </div>
      </Modal>

      {/* Owner modal */}
      <Modal
        open={ownerOpen}
        onClose={() => setOwnerOpen(false)}
        title="变更 Owner"
      >
        <div className="flex flex-col gap-gutter-sm">
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            选择新的 Owner（Admin 操作会写入时间线）。
          </p>
          {db.users
            .filter((u) => u.isActive)
            .map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => handleSetOwner(u.id)}
                className={cn(
                  'flex items-center gap-gutter-sm w-full text-left min-h-[44px] px-gutter-sm rounded border cursor-pointer hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container',
                  task.ownerId === u.id
                    ? 'border-light-primary dark:border-dark-primary'
                    : 'border-light-outline-variant dark:border-dark-outline-variant',
                )}
              >
                <Avatar user={u} size="sm" />
                <span className="font-title text-body-sm">{u.name}</span>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {u.username}
                </span>
                {task.ownerId === u.id && (
                  <span className="ml-auto text-label-sm font-label text-light-primary dark:text-dark-primary">
                    当前 Owner
                  </span>
                )}
              </button>
            ))}
          <button
            type="button"
            onClick={() => handleSetOwner(null)}
            className="min-h-[44px] px-gutter-sm rounded border border-dashed border-light-outline-variant dark:border-dark-outline-variant text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container cursor-pointer"
          >
            重新设为待认领（清空 Owner）
          </button>
        </div>
      </Modal>

      {/* Delete entry confirm */}
      <Modal
        open={!!deleteEntryId}
        onClose={() => setDeleteEntryId(null)}
        title="删除这条进展？"
        footer={
          <>
            <button type="button" onClick={() => setDeleteEntryId(null)} className={secondaryBtn}>
              取消
            </button>
            <button
              type="button"
              onClick={handleDeleteEntry}
              className="inline-flex items-center justify-center min-h-[44px] px-gutter-md rounded bg-light-error dark:bg-dark-error text-white font-title text-label-lg cursor-pointer hover:opacity-90"
            >
              删除
            </button>
          </>
        }
      >
        <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          删除后该条进展将不再显示在时间线中（软删除，保留审计痕迹）。
        </p>
      </Modal>

      {/* Cancel / archive confirm */}
      <Modal
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        title={confirmAction === 'cancel' ? '取消这个 Task？' : '归档这个 Task？'}
        footer={
          <>
            <button type="button" onClick={() => setConfirmAction(null)} className={secondaryBtn}>
              返回
            </button>
            <button
              type="button"
              onClick={handleConfirmAction}
              className="inline-flex items-center justify-center min-h-[44px] px-gutter-md rounded bg-light-error dark:bg-dark-error text-white font-title text-label-lg cursor-pointer hover:opacity-90"
            >
              {confirmAction === 'cancel' ? '确认取消' : '确认归档'}
            </button>
          </>
        }
      >
        <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {confirmAction === 'cancel'
            ? '取消后 Task 状态变为「已取消」，默认不再显示在看板，可在「显示已归档和已取消」中找回。'
            : '归档后 Task 默认不再显示在看板，可在「显示已归档和已取消」中找回。'}
        </p>
      </Modal>

      {/* Leave collaboration confirm */}
      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title="退出协作？"
        footer={
          <>
            <button type="button" onClick={() => setLeaveOpen(false)} className={secondaryBtn}>
              取消
            </button>
            <button
              type="button"
              onClick={handleLeave}
              disabled={leaving}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-gutter-md rounded bg-light-error dark:bg-dark-error text-white font-title text-label-lg cursor-pointer hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {leaving ? '退出中…' : '确认退出'}
            </button>
          </>
        }
      >
        <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          退出后你将不再是该 Task 的协作成员，也不再出现在成员列表中。如需再次参与，请联系 Owner 重新添加。
        </p>
      </Modal>

      {editOpen && (
        <EditTaskDrawer task={task} open={editOpen} onClose={() => setEditOpen(false)} />
      )}
    </div>
  );
}
