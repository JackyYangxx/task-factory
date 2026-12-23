import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Loader2, Plus, Trash2, Upload } from 'lucide-react';
import { Modal } from './ui/Overlay';
import { useToast } from './ui/Toast';
import { ApiError, attachmentUrl, updateTask, uploadAttachment } from '../lib/api';
import type { Priority, Task } from '../lib/types';

const inputClass =
  'min-h-[44px] px-gutter-md py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-sm text-light-on-surface dark:text-dark-on-surface focus:border-brand-teal focus:outline-none focus:ring-2 focus:ring-ring';

const labelClass = 'font-title text-label-lg text-light-on-surface dark:text-dark-on-surface';

interface RepoRow {
  id?: string;
  name: string;
  url: string;
}

export function EditTaskDrawer({
  task,
  open,
  onClose,
}: {
  task: Task;
  open: boolean;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [techSolution, setTechSolution] = useState(task.techSolution);
  const [priority, setPriority] = useState<Priority>(task.priority);
  const [dueDate, setDueDate] = useState(task.dueDate ?? '');
  const [tags, setTags] = useState(task.tags.join(', '));
  const [repos, setRepos] = useState<RepoRow[]>(task.repos.map((r) => ({ ...r })));
  const [titleError, setTitleError] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const imageRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(task.title);
    setDescription(task.description);
    setTechSolution(task.techSolution);
    setPriority(task.priority);
    setDueDate(task.dueDate ?? '');
    setTags(task.tags.join(', '));
    setRepos(task.repos.map((r) => ({ ...r })));
    setTitleError('');
    setUploadingImage(false);
  }, [open, task]);

  async function handleImageChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (imageRef.current) imageRef.current.value = '';
    if (!file) return;
    setUploadingImage(true);
    try {
      const att = await uploadAttachment(task.id, file);
      setDescription((prev) => `${prev}\n![${file.name}](${attachmentUrl(att.id)})\n`);
      showToast('图片已上传，保存修改后生效');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : '图片上传失败，请重试。', 'error');
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setTitleError('Task 标题不能为空。');
      return;
    }
    try {
      await updateTask(task.id, {
        title,
        description,
        techSolution,
        priority,
        dueDate: dueDate || null,
        tags: tags.split(/[,，]/).map((t) => t.trim()).filter(Boolean),
        repos,
      });
      showToast('Task 信息已更新');
      onClose();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : '保存失败，请重试。', 'error');
    }
  }

  return (
    <Modal
      open={open}
      className="max-w-2xl"
      onClose={onClose}
      title={`编辑 ${task.id}`}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-gutter-md py-gutter-sm rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-title text-label-lg cursor-pointer hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container"
          >
            取消
          </button>
          <button
            type="submit"
            form="edit-task-form"
            className="min-h-[44px] px-gutter-md py-gutter-sm rounded bg-accent text-white font-title text-label-lg cursor-pointer transition-colors duration-state-change hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            保存修改
          </button>
        </>
      }
    >
      <form
        id="edit-task-form"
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
            aria-invalid={!!titleError}
            className={inputClass}
          />
          {titleError && (
            <span role="alert" className="text-body-sm text-light-error dark:text-dark-error">
              {titleError}
            </span>
          )}
        </label>

        <div className="flex flex-col gap-gutter-xs">
          <div className="flex items-center justify-between gap-gutter-sm">
            <label htmlFor="edit-task-description" className={labelClass}>
              需求描述 (Markdown)
            </label>
            <input
              ref={imageRef}
              type="file"
              accept="image/*"
              aria-label="上传图片到需求描述"
              className="hidden"
              onChange={handleImageChange}
            />
            <button
              type="button"
              onClick={() => imageRef.current?.click()}
              disabled={uploadingImage}
              className="inline-flex items-center gap-1 text-label-sm font-label text-light-primary dark:text-dark-primary hover:underline cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {uploadingImage ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {uploadingImage ? '上传中…' : '上传图片'}
            </button>
          </div>
          <textarea
            id="edit-task-description"
            rows={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass}
          />
        </div>

        <label className="flex flex-col gap-gutter-xs">
          <span className={labelClass}>技术方案 (Markdown)</span>
          <textarea
            rows={5}
            value={techSolution}
            onChange={(e) => setTechSolution(e.target.value)}
            placeholder="补充架构设计与接口契约…"
            className={inputClass}
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          <label className="flex flex-col gap-gutter-xs">
            <span className={labelClass}>优先级</span>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              className={`${inputClass} cursor-pointer`}
            >
              <option value="high">高优先级</option>
              <option value="medium">中优先级</option>
              <option value="low">低优先级</option>
            </select>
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
          {repos.map((repo, idx) => (
            <div key={repo.id ?? idx} className="grid grid-cols-[1fr_1.6fr_auto] gap-gutter-xs">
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
