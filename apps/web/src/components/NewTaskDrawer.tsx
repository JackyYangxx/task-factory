import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Modal } from './ui/Overlay';
import { useToast } from './ui/Toast';
import { ApiError, createTask } from '../lib/api';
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
  const [titleError, setTitleError] = useState('');

  function reset() {
    setTitle('');
    setDescription('');
    setPriority('medium');
    setDueDate('');
    setTags('');
    setRepos([]);
    setTitleError('');
  }

  function handleClose() {
    reset();
    onClose();
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setTitleError('请输入 Task 标题后再创建。');
      return;
    }
    setTitleError('');
    try {
      const task = await createTask({
        title,
        description,
        priority,
        dueDate: dueDate || null,
        tags: tags.split(/[,，]/).map((t) => t.trim()).filter(Boolean),
        repos,
      });
      showToast(`已创建 ${task.id}「${task.title}」`);
      reset();
      onCreated?.(task.id);
      onClose();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : '创建失败，请重试。', 'error');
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
            className="min-h-[44px] px-gutter-md py-gutter-sm rounded bg-accent text-white font-title text-label-lg cursor-pointer transition-colors duration-state-change hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            创建 Task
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

        <label className="flex flex-col gap-gutter-xs">
          <span className={labelClass}>需求描述 (Markdown)</span>
          <textarea
            rows={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={'## 目标\n- 描述要解决的问题\n- 验收标准'}
            className={inputClass}
          />
        </label>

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
