#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const rawUrl = (process.env.TASKFACTORY_API_URL ?? 'http://127.0.0.1:3001').replace(/\/+$/, '');
const API_BASE = rawUrl.endsWith('/api/v1') ? rawUrl : `${rawUrl}/api/v1`;
const TOKEN = process.env.TASKFACTORY_TOKEN ?? '';

interface UserLite {
  id: string;
  username: string;
  name: string;
  systemRole: string;
}

interface TaskLite {
  id: string;
  title: string;
  status: string;
  priority: string;
  ownerId: string | null;
  tags: string[];
  description: string;
  dueDate: string | null;
  updatedAt: string;
}

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (!TOKEN) {
    throw new Error(
      '未配置 TASKFACTORY_TOKEN。请在 MCP 客户端配置中设置环境变量 TASKFACTORY_TOKEN（在个人设置页生成访问令牌）。',
    );
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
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
        api<{ task: Record<string, unknown> }>('GET', `/tasks/${encodeURIComponent(args.taskId)}`),
        api<{ entries: Array<Record<string, unknown>> }>(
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
      const res = await api<{ entries: Array<Record<string, unknown>> }>(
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
  '向指定 Task 提交一条进展（来源自动标记为 mcp）。type=block 会将 Task 置为阻塞状态。',
  {
    taskId: z.string().describe('Task ID，例如 TF-101'),
    type: z.enum(['progress', 'block', 'milestone']).describe('条目类型'),
    content: z.string().min(1).describe('进展内容，支持 Markdown'),
    attachmentName: z.string().optional().describe('附件文件名（可选）'),
  },
  async (args) => {
    try {
      const res = await api<{ entry: Record<string, unknown> }>(
        'POST',
        `/tasks/${encodeURIComponent(args.taskId)}/entries`,
        {
          type: args.type,
          content: args.content,
          source: 'mcp',
          attachmentName: args.attachmentName ?? null,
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
