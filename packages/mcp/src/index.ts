#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import type { ProgressEntry, Task } from '@task-factory/shared';

const rawUrl = (process.env.TASKFACTORY_API_URL ?? 'http://127.0.0.1:3001').replace(/\/+$/, '');
const API_BASE = rawUrl.endsWith('/api/v1') ? rawUrl : `${rawUrl}/api/v1`;
const TOKEN = process.env.TASKFACTORY_TOKEN ?? '';

interface UserLite {
  id: string;
  username: string;
  name: string;
  systemRole: string;
}

type TaskLite = Pick<
  Task,
  'id' | 'title' | 'status' | 'priority' | 'ownerId' | 'tags' | 'description' | 'dueDate' | 'updatedAt'
>;

interface Attachment {
  id: string;
  taskId: string;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

type EntryWithAttachments = ProgressEntry & { attachments?: Attachment[] };

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.zip': 'application/zip',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

function mimeForFile(filename: string): string {
  return MIME_BY_EXT[extname(filename).toLowerCase()] ?? 'application/octet-stream';
}

function readAttachmentFile(filePath: string): Buffer {
  try {
    return readFileSync(filePath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') throw new Error(`附件文件不存在：${filePath}`);
    if (code === 'EISDIR') throw new Error(`附件路径是目录，不是文件：${filePath}`);
    throw new Error(
      `无法读取附件文件 ${filePath}：${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (!TOKEN) {
    throw new Error(
      '未配置 TASKFACTORY_TOKEN。请在 MCP 客户端配置中设置环境变量 TASKFACTORY_TOKEN（在个人设置页生成访问令牌）。',
    );
  }
  const isForm = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw new Error(`无法连接 Task Factory API：${API_BASE}`);
  }
  if (res.status === 204) return undefined as T;
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // ignore
  }
  if (!res.ok) {
    const err = (data as { error?: { message?: string } } | null)?.error;
    throw new Error(err?.message ?? `API 请求失败（${res.status}）`);
  }
  return data as T;
}

async function uploadAttachment(taskId: string, filePath: string): Promise<Attachment> {
  const bytes = readAttachmentFile(filePath);
  const filename = basename(filePath);
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(bytes)], { type: mimeForFile(filename) }), filename);
  const res = await api<{ attachment: Attachment }>(
    'POST',
    `/tasks/${encodeURIComponent(taskId)}/attachments`,
    form,
  );
  return res.attachment;
}

function ok(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

function fail(err: unknown) {
  return {
    isError: true,
    content: [
      { type: 'text' as const, text: err instanceof Error ? err.message : String(err) },
    ],
  };
}

const server = new McpServer({ name: 'task-factory', version: '0.1.0' });

server.tool(
  'list_tasks',
  '列出 Task Factory 中的 Task，可按状态、优先级、标签、负责人或关键词筛选。',
  {
    mine: z.boolean().optional().describe('仅返回当前令牌所属用户负责的 Task'),
    status: z
      .enum(['open', 'forming', 'in_progress', 'in_review', 'done', 'cancelled'])
      .optional()
      .describe('按状态筛选'),
    priority: z.enum(['high', 'medium', 'low']).optional().describe('按优先级筛选'),
    tag: z.string().optional().describe('按标签筛选'),
    owner: z.string().optional().describe('按负责人筛选：me、用户 ID 或姓名'),
    search: z.string().optional().describe('按标题、TF-ID 或负责人搜索'),
  },
  async (args) => {
    try {
      const params = new URLSearchParams();
      if (args.status) params.set('status', args.status);
      if (args.priority) params.set('priority', args.priority);
      if (args.tag) params.set('tag', args.tag);
      if (args.search) params.set('q', args.search);
      const query = params.toString();
      const data = await api<{ tasks: TaskLite[] }>('GET', `/tasks${query ? `?${query}` : ''}`);
      let tasks = data.tasks;
      if (args.mine || args.owner === 'me') {
        const me = await api<{ user: UserLite }>('GET', '/auth/me');
        tasks = tasks.filter((t) => t.ownerId === me.user.id);
      } else if (args.owner) {
        const usersRes = await api<{ users: UserLite[] }>('GET', '/users');
        const matched = usersRes.users.filter(
          (u) => u.id === args.owner || u.name === args.owner || u.username === args.owner,
        );
        const ids = new Set(matched.map((u) => u.id));
        tasks = tasks.filter((t) => (t.ownerId ? ids.has(t.ownerId) : false));
      }
      return ok({ tasks });
    } catch (e) {
      return fail(e);
    }
  },
);

server.tool(
  'get_task',
  '读取单个 Task 的完整信息（需求描述、技术方案、代码仓、成员）以及最近的进展时间线。',
  {
    taskId: z.string().describe('Task ID，例如 TF-101'),
    entryLimit: z.number().int().min(1).max(50).optional().describe('返回最近几条进展，默认 10'),
  },
  async (args) => {
    try {
      const limit = args.entryLimit ?? 10;
      const [taskRes, entriesRes] = await Promise.all([
        api<{ task: Task }>('GET', `/tasks/${encodeURIComponent(args.taskId)}`),
        api<{ entries: EntryWithAttachments[] }>(
          'GET',
          `/tasks/${encodeURIComponent(args.taskId)}/entries?limit=${limit}`,
        ),
      ]);
      return ok({ task: taskRes.task, entries: entriesRes.entries });
    } catch (e) {
      return fail(e);
    }
  },
);

server.tool(
  'list_progress',
  '分页读取某个 Task 的进展时间线（最新在前）。',
  {
    taskId: z.string().describe('Task ID'),
    limit: z.number().int().min(1).max(100).optional().describe('每页条数，默认 20'),
    offset: z.number().int().min(0).optional().describe('偏移量，默认 0'),
  },
  async (args) => {
    try {
      const limit = args.limit ?? 20;
      const offset = args.offset ?? 0;
      const res = await api<{ entries: EntryWithAttachments[] }>(
        'GET',
        `/tasks/${encodeURIComponent(args.taskId)}/entries?limit=${limit}&offset=${offset}`,
      );
      return ok({ entries: res.entries });
    } catch (e) {
      return fail(e);
    }
  },
);

server.tool(
  'add_progress',
  '向指定 Task 提交一条进展（来源自动标记为 mcp）。type=block 会将 Task 置为阻塞状态。可通过 filePath 真实上传本地文件作为附件（图片/PDF/文本/Markdown/ZIP/Office，单文件上限 20MB）。',
  {
    taskId: z.string().describe('Task ID，例如 TF-101'),
    type: z.enum(['progress', 'block', 'milestone']).describe('条目类型'),
    content: z
      .string()
      .optional()
      .describe('进展内容，支持 Markdown；提供 filePath 时可省略，默认“上传附件：<文件名>”'),
    filePath: z.string().optional().describe('本地文件路径（可选），会真实上传为附件'),
  },
  async (args) => {
    try {
      const filePath = args.filePath?.trim() || undefined;
      let content = args.content?.trim() ?? '';
      if (!content && filePath) content = `上传附件：${basename(filePath)}`;
      if (!content) throw new Error('请提供 content，或通过 filePath 上传附件。');

      const attachment = filePath ? await uploadAttachment(args.taskId, filePath) : null;
      const res = await api<{ entry: EntryWithAttachments }>(
        'POST',
        `/tasks/${encodeURIComponent(args.taskId)}/entries`,
        {
          type: args.type,
          content,
          source: 'mcp',
          ...(attachment ? { attachmentIds: [attachment.id] } : {}),
        },
      );
      return ok({ entry: res.entry });
    } catch (e) {
      return fail(e);
    }
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
