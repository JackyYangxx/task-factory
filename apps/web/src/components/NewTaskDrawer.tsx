import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { Modal } from './ui/Overlay';
import { useToast } from './ui/Toast';
import { ApiError, attachmentUrl, createTask, updateTask, uploadAttachment } from '../lib/api';
import type { Priority } from '../lib/types';

const inputClass =
  'min-h-[44px] px-gutter-md py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-sm text-light-on-surface dark:text-dark-on-surface focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-ring';

const labelClass = 'font-title text-label-lg text-light-on-surface dark:text-dark-on-surface';

interface RepoRow {
  name: string;
  url: string;
}

export function NewTaskDrawer({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const { showToast } = useToast();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [tags, setTags] = useState('');
  const [repos, setRepos] = useState<RepoRow[]>([]);
  const [pendingImages, setPendingImages] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [titleError, setTitleError] = useState('');
  const imageRef = useRef<HTMLInputElement>(null);

  function reset() {
    setTitle('');
    setDescription('');
    setPriority('medium');
    setDueDate('');
    setTags('');
    setRepos([]);
    setPendingImages([]);
    setSubmitting(false);
    setTitleError('');
    if (imageRef.current) imageRef.current.value = '';
  }

  function handleClose() {
    reset();
    onClose();
  }

  function handleImageChange(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) {
      setPendingImages((prev) => [...prev, ...files]);
    }
    if (imageRef.current) imageRef.current.value = '';
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setTitleError('请输入 Task 标题后再创建。');
      return;
    }
    setTitleError('');
    setSubmitting(true);
    let createdTaskId: string | null = null;
    try {
      const task = await createTask({
        title,
        description,
        priority,
        dueDate: dueDate || null,
        tags: tags.split(/[,，]/).map((t) => t.trim()).filter(Boolean),
        repos,
      });
      createdTaskId = task.id;
      let imgFailed = 0;
      let updateFailed = false;
      if (pendingImages.length > 0) {
        const snippets: string[] = [];
        for (const file of pendingImages) {
          try {
            const att = await uploadAttachment(task.id, file);
            snippets.push(`![${file.name}](${attachmentUrl(att.id)})`);
          } catch {
            imgFailed += 1;
          }
        }
        if (snippets.length > 0) {
          const finalDescription = `${description}${description.trim() ? '\n\n' : ''}${snippets.join('\n')}\n`;
          try {
            await updateTask(task.id, { description: finalDescription });
          } catch {
            updateFailed = true;
          }
        }
      }
      if (updateFailed) {
        showToast(`已创建 ${task.id}，但图片描述保存失败，请到编辑中手动补充`, 'error');
      } else if (imgFailed > 0) {
        showToast(`已创建 ${task.id}，但有 ${imgFailed} 张图片上传失败`, 'error');
      } else {
        showToast(`已创建 ${task.id}「${task.title}」`);
      }
      reset();
      onCreated?.(task.id);
      onClose();
    } catch (err) {
      if (createdTaskId) {
        showToast(`已创建 ${createdTaskId}，但图片上传过程失败，请重试`, 'error');
      } else {
        showToast(err instanceof ApiError ? err.message : '创建失败，请重试。', 'error');
      }
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      className="max-w-2xl"
      onClose={handleClose}
      title="新建 Task"
      footer={
        <>
          <button
            type="button"
            onClick={handleClose}
            className="min-h-[44px] px-gutter-md py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-title text-label-lg cursor-pointer hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container"
          >
            取消
          </button>
          <button
            type="submit"
            form="new-task-form"
            disabled={submitting}
            className="min-h-[44px] px-gutter-md py-gutter-sm rounded bg-accent text-white font-title text-label-lg cursor-pointer transition-colors duration-state-change hover:bg-accent-hover disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {submitting ? '创建中…' : '创建 Task'}
          </button>
        </>
      }
    >
      <form
        id="new-task-form"
        onSubmit={handleSubmit}
        className="p-gutter-lg flex flex-col gap-gutter-md"
        noValidate
      >
        <label className="flex flex-col gap-gutter-xs">
          <span className={labelClass}>
            Task 标题 <span className="text-light-error dark:text-dark-error">*</span>
          </span>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (titleError) setTitleError('');
            }}
            placeholder="例如：支持 Webhook 事件推送"
            aria-invalid={!!titleError}
            className={inputClass}
            autoFocus
          />
          {titleError && (
            <span role="alert" className="text-body-sm text-light-error dark:text-dark-error">
              {titleError}
            </span>
          )}
        </label>

        <div className="flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between gap-gutter-sm">
            <label htmlFor="new-task-description" className={labelClass}>
              需求描述 (Markdown)
            </label>
            <input
              ref={imageRef}
              type="file"
              accept="image/*"
              multiple
              aria-label="添加图片"
              className="hidden"
              onChange={handleImageChange}
            />
            <button
              type="button"
              onClick={() => imageRef.current?.click()}
              disabled={submitting}
              className="inline-flex items-center gap-1 text-label-sm font-label text-light-primary dark:text-dark-primary hover:underline cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
              添加图片
            </button>
          </div>
          <textarea
            id="new-task-description"
            rows={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={'## 目标\n- 描述要解决的问题\n- 验收标准'}
            className={inputClass}
          />
          {pendingImages.length > 0 && (
            <div className="flex flex-wrap gap-2" aria-label="待上传图片">
              {pendingImages.map((file, idx) => (
                <span
                  key={`${file.name}-${idx}`}
                  className="inline-flex items-center gap-1 max-w-[240px] px-2 py-1 rounded bg-light-surface-container-high dark:bg-dark-surface-container-high text-label-sm font-label text-light-on-surface dark:text-dark-on-surface"
                >
                  <ImagePlus className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{file.name}</span>
                  <button
                    type="button"
                    aria-label={`移除图片 ${file.name}`}
                    onClick={() => setPendingImages((prev) => prev.filter((_, i) => i !== idx))}
                    className="cursor-pointer hover:text-light-error shrink-0"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          )}
          {pendingImages.length > 0 && (
            <p className="text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
              图片将在创建 Task 后自动上传，并插入到需求描述末尾。
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          <label className="flex flex-col gap-gutter-xs">
            <span className={labelClass}>优先级</span>
            <div className="relative">
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className={`${inputClass} w-full appearance-none pr-9 cursor-pointer`}
              >
                <option value="high">高优先级</option>
                <option value="medium">中优先级</option>
                <option value="low">低优先级</option>
              </select>
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                ▾
              </span>
            </div>
          </label>
          <label className="flex flex-col gap-gutter-xs">
            <span className={labelClass}>截止日期</span>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className={inputClass}
            />
          </label>
        </div>

        <label className="flex flex-col gap-gutter-xs">
          <span className={labelClass}>标签（逗号分隔）</span>
          <input
            type="text"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="后端, 基础设施"
            className={inputClass}
          />
        </label>

        <div className="flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between">
            <span className={labelClass}>关联代码仓</span>
            <button
              type="button"
              onClick={() => setRepos((r) => [...r, { name: '', url: '' }])}
              className="inline-flex items-center gap-1 text-label-lg font-title text-light-primary dark:text-dark-primary hover:underline cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              添加代码仓
            </button>
          </div>
          {repos.length === 0 && (
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              可留空，创建后也可以随时补充。
            </p>
          )}
          {repos.map((repo, idx) => (
            <div key={idx} className="grid grid-cols-[1fr_1.6fr_auto] gap-gutter-xs">
              <input
                type="text"
                value={repo.name}
                onChange={(e) =>
                  setRepos((rows) => rows.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r)))
                }
                placeholder="仓库名"
                className="min-h-[40px] px-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-sm"
              />
              <input
                type="url"
                value={repo.url}
                onChange={(e) =>
                  setRepos((rows) => rows.map((r, i) => (i === idx ? { ...r, url: e.target.value } : r)))
                }
                placeholder="https://github.com/acme/repo"
                className="min-h-[40px] px-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container font-label text-label-sm"
              />
              <button
                type="button"
                aria-label="移除这一行代码仓"
                onClick={() => setRepos((rows) => rows.filter((_, i) => i !== idx))}
                className="w-10 h-10 inline-flex items-center justify-center rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-error-container dark:hover:bg-dark-error-container hover:text-light-error cursor-pointer"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      </form>
    </Modal>
  );
}
