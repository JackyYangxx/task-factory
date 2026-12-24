import { hashPassword } from './lib/crypto.js';
import type { Ctx } from './context.js';

export function seedDemo(ctx: Ctx): boolean {
  const { sqlite } = ctx;
  const userCount = (sqlite.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c;
  if (userCount > 0) return false;

  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  const min = (n: number) => n * 60 * 1000;
  const hour = (n: number) => n * 60 * 60 * 1000;
  const day = (n: number) => n * 24 * 60 * 60 * 1000;
  const localIso = (y: number, m: number, d: number, h: number, mi: number) =>
    new Date(y, m - 1, d, h, mi, 0, 0).toISOString();
  const yesterdayAt = (h: number, mi: number) => {
    const d = new Date(now - day(1));
    d.setHours(h, mi, 0, 0);
    return d.toISOString();
  };

  const users = [
    ['u-admin', 'admin', '管理员', 'admin', '1234'],
    ['u-linxiao', 'linxiao', '林晓', 'member', 'taskfactory'],
    ['u-chenmo', 'chenmo', '陈默', 'member', 'taskfactory'],
    ['u-sushan', 'sushan', '苏珊', 'member', 'taskfactory'],
    ['u-wanghao', 'wanghao', '王浩', 'member', 'taskfactory'],
  ] as const;

  const run = sqlite.transaction(() => {
    const insUser = sqlite.prepare(
      `INSERT INTO users (id, username, name, email, password_hash, system_role, is_active, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, 1, ?)`,
    );
    for (const [id, username, name, role, password] of users) {
      insUser.run(id, username, name, hashPassword(password), role, iso(now - day(30)));
    }

    const insTask = sqlite.prepare(
      `INSERT INTO tasks
       (id, title, description, tech_solution, status, priority, due_date, initiator_id, owner_id,
        team_size_target, team_needs, blocked, blocked_reason, archived_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    );

    type SeedTask = {
      id: string;
      title: string;
      description: string;
      techSolution?: string;
      status: string;
      priority: string;
      dueDate?: string | null;
      initiatorId: string;
      ownerId?: string | null;
      teamSizeTarget?: number | null;
      teamNeeds?: string;
      blocked?: boolean;
      blockedReason?: string;
      createdAt: string;
      updatedAt: string;
      tags?: string[];
      repos?: { name: string; url: string }[];
      members?: { userId: string; responsibility: string }[];
    };

    const tasks: SeedTask[] = [
      {
        id: 'TF-109',
        title: '统计报表导出',
        description: '支持按周导出团队交付吞吐与阻塞时长 CSV。',
        status: 'open',
        priority: 'high',
        dueDate: '2026-12-20',
        initiatorId: 'u-admin',
        createdAt: iso(now - hour(4)),
        updatedAt: iso(now - hour(4)),
        tags: ['后端', '文档'],
      },
      {
        id: 'TF-108',
        title: 'SQLite WAL 备份与定时快照脚本',
        description: '每日凌晨自动归档至对象存储，保留 30 天。',
        status: 'open',
        priority: 'medium',
        dueDate: '2026-12-29',
        initiatorId: 'u-wanghao',
        createdAt: iso(now - day(1)),
        updatedAt: iso(now - day(1)),
        tags: ['基础设施'],
      },
      {
        id: 'TF-105',
        title: '看板拖拽排序与键盘移动替代',
        description: '招募熟悉无障碍键盘焦点与 dnd-kit 的前端伙伴。',
        status: 'forming',
        priority: 'high',
        initiatorId: 'u-admin',
        ownerId: 'u-chenmo',
        teamSizeTarget: 3,
        teamNeeds: '熟悉无障碍键盘焦点与 dnd-kit 的前端伙伴',
        createdAt: iso(now - day(1) - hour(2)),
        updatedAt: iso(now - hour(2)),
        tags: ['前端'],
        members: [{ userId: 'u-wanghao', responsibility: '键盘移动菜单与测试' }],
      },
      {
        id: 'TF-106',
        title: 'CLI 与 MCP 接入指南文档编写',
        description: '补充 Claude Code / Cursor MCP 配置示例。',
        status: 'forming',
        priority: 'low',
        initiatorId: 'u-admin',
        ownerId: 'u-chenmo',
        teamSizeTarget: 2,
        teamNeeds: '文档编写与校对',
        createdAt: iso(now - day(2)),
        updatedAt: iso(now - day(1)),
        tags: ['AI', '文档'],
        members: [{ userId: 'u-wanghao', responsibility: '配置示例校对' }],
      },
      {
        id: 'TF-101',
        title: '接入 MCP Server，支持 AI Agent 提交进展',
        description: [
          '允许团队成员的本地 AI Agent（如 Claude Code、Cursor）通过 MCP Server 直接读取当前 Task 上下文，并在完成子步骤后自动提交进展或标记阻塞。',
          '',
          '- 暴露 `get_task_context` 与 `post_progress` 工具',
          '- 所有由 MCP 提交的进展自动附加 `source: mcp` 来源标记',
          '- 支持 Token 级别权限校验与操作审计',
        ].join('\n'),
        status: 'in_progress',
        priority: 'high',
        dueDate: '2026-12-26',
        initiatorId: 'u-admin',
        ownerId: 'u-linxiao',
        teamSizeTarget: 3,
        teamNeeds: '需 Node.js / MCP SDK 经验',
        blocked: true,
        blockedReason: '等待上游 MCP SDK v1.4 鉴权中间件合并，预计今日 19:00 解除。',
        createdAt: localIso(2026, 12, 20, 14, 20),
        updatedAt: iso(now - min(10)),
        tags: ['AI', '后端'],
        repos: [
          { name: 'task-factory-mcp', url: 'https://github.com/acme/task-factory-mcp' },
          { name: 'task-factory-cli', url: 'https://github.com/acme/task-factory-cli' },
        ],
        members: [
          { userId: 'u-chenmo', responsibility: 'MCP 协议适配' },
          { userId: 'u-sushan', responsibility: '鉴权与测试' },
        ],
      },
      {
        id: 'TF-104',
        title: 'Token 鉴权与 409 状态冲突乐观锁',
        description: '已完成 version 字段校验，正在补充单元测试。',
        techSolution:
          '使用 `version` 字段做乐观锁；状态流转冲突时返回 409 与最新资源快照，客户端提示后刷新。',
        status: 'in_progress',
        priority: 'medium',
        dueDate: '2026-12-30',
        initiatorId: 'u-linxiao',
        ownerId: 'u-sushan',
        teamSizeTarget: 2,
        teamNeeds: '后端测试',
        createdAt: iso(now - day(3)),
        updatedAt: iso(now - hour(1)),
        tags: ['后端'],
        repos: [{ name: 'task-factory-api', url: 'https://github.com/acme/task-factory-api' }],
        members: [{ userId: 'u-admin', responsibility: '接口评审' }],
      },
      {
        id: 'TF-103',
        title: '成员邀请与账号管理后台',
        description: '成员邀请链接注册、Admin 建号兜底、停用与重置密码。',
        techSolution: '邀请 token 存 `invites` 表，带有效期；后台操作全部写入审计日志。',
        status: 'in_review',
        priority: 'medium',
        dueDate: '2026-12-25',
        initiatorId: 'u-linxiao',
        ownerId: 'u-admin',
        teamSizeTarget: 2,
        teamNeeds: '前端联调',
        createdAt: iso(now - day(4)),
        updatedAt: iso(now - hour(3)),
        tags: ['前端', '后端'],
        repos: [{ name: 'task-factory-api', url: 'https://github.com/acme/task-factory-api' }],
        members: [{ userId: 'u-linxiao', responsibility: '前端联调' }],
      },
      {
        id: 'TF-102',
        title: '看板筛选条件持久化至 URL Query',
        description: '让看板的搜索与筛选条件写入 URL，刷新或分享链接后保持相同视图。',
        status: 'in_progress',
        priority: 'medium',
        dueDate: '2026-12-28',
        initiatorId: 'u-wanghao',
        ownerId: 'u-admin',
        createdAt: iso(now - day(3)),
        updatedAt: iso(now - day(1)),
        tags: ['前端'],
        members: [{ userId: 'u-wanghao', responsibility: '测试' }],
      },
      {
        id: 'TF-100',
        title: 'Task 时间线折叠展示优化',
        description: '默认仅展开最新一条进展，其余折叠为摘要行，降低页面信息密度。',
        techSolution: '时间线条目默认只展开最新一条，其余可点击摘要行展开。',
        status: 'done',
        priority: 'medium',
        dueDate: '2026-12-21',
        initiatorId: 'u-admin',
        ownerId: 'u-linxiao',
        teamSizeTarget: 1,
        createdAt: iso(now - day(6)),
        updatedAt: localIso(2026, 12, 21, 16, 0),
        tags: ['前端'],
      },
      {
        id: 'TF-099',
        title: 'PM2 守护与开机自启脚本',
        description: '使用 PM2 守护 API + 静态前端单进程并配置开机自启。',
        techSolution: 'PM2 ecosystem 配置 + 开机启动脚本。',
        status: 'done',
        priority: 'low',
        dueDate: '2026-12-19',
        initiatorId: 'u-admin',
        ownerId: 'u-wanghao',
        teamSizeTarget: 1,
        createdAt: iso(now - day(8)),
        updatedAt: localIso(2026, 12, 19, 16, 0),
        tags: ['基础设施'],
      },
    ];

    const insTag = sqlite.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)');
    const getTag = sqlite.prepare('SELECT id FROM tags WHERE name = ?');
    const linkTag = sqlite.prepare('INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)');
    const insRepo = sqlite.prepare(
      'INSERT INTO task_repos (id, task_id, name, url, sort_order) VALUES (?, ?, ?, ?, ?)',
    );
    const insMember = sqlite.prepare(
      'INSERT INTO task_members (task_id, user_id, responsibility, added_by, added_at) VALUES (?, ?, ?, ?, ?)',
    );

    for (const t of tasks) {
      insTask.run(
        t.id,
        t.title,
        t.description,
        t.techSolution ?? '',
        t.status,
        t.priority,
        t.dueDate ?? null,
        t.initiatorId,
        t.ownerId ?? null,
        t.teamSizeTarget ?? null,
        t.teamNeeds ?? '',
        t.blocked ? 1 : 0,
        t.blockedReason ?? '',
        t.createdAt,
        t.updatedAt,
      );
      for (const tag of t.tags ?? []) {
        insTag.run(tag);
        linkTag.run(t.id, (getTag.get(tag) as { id: number }).id);
      }
      (t.repos ?? []).forEach((r, idx) => insRepo.run(`r-${t.id}-${idx}`, t.id, r.name, r.url, idx));
      for (const m of t.members ?? []) {
        insMember.run(t.id, m.userId, m.responsibility, t.ownerId ?? t.initiatorId, t.createdAt);
      }
    }

    const insEntry = sqlite.prepare(
      `INSERT INTO progress_entries
       (id, task_id, author_id, type, content, source, attachment_name, edited_at, deleted_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?)`,
    );

    const entries: [string, string, string | null, string, string, string, string][] = [
      ['e-101-6', 'TF-101', 'u-linxiao', 'progress', 'mcp', '已完成 `post_progress` MCP 工具的参数校验与单元测试（14/14 passed），等待鉴权中间件合入后即可联调。', iso(now - min(10))],
      ['e-101-5', 'TF-101', 'u-chenmo', 'milestone', 'web', '完成 MCP Server 协议架构图与接口联调', iso(now - hour(2))],
      ['e-101-4', 'TF-101', 'u-linxiao', 'block', 'web', '等待上游 MCP SDK v1.4 鉴权接口合并', iso(now - hour(3))],
      ['e-101-3', 'TF-101', 'u-sushan', 'progress', 'cli', '补充 Bearer Token 失效时的 401 错误码测试', yesterdayAt(18, 40)],
      ['e-101-2', 'TF-101', null, 'system', 'system', '林晓 将 陈默、苏珊 添加为协作 Member', localIso(2026, 12, 21, 15, 10)],
      ['e-101-1', 'TF-101', null, 'system', 'system', '林晓 认领了 Task 并切换状态为「进行中」', localIso(2026, 12, 21, 10, 5)],
      ['e-109-1', 'TF-109', null, 'system', 'system', '管理员 创建了 Task', iso(now - hour(4))],
      ['e-108-1', 'TF-108', null, 'system', 'system', '王浩 创建了 Task', iso(now - day(1))],
      ['e-105-2', 'TF-105', null, 'system', 'system', '陈默 将 王浩 添加为协作 Member', iso(now - hour(2))],
      ['e-105-1', 'TF-105', null, 'system', 'system', '陈默 认领了 Task 并切换状态为「组队中」', iso(now - hour(3))],
      ['e-106-1', 'TF-106', 'u-chenmo', 'progress', 'web', '已整理 Claude Code 与 Cursor 的 MCP 配置示例，待补充 Token 权限说明。', iso(now - day(1))],
      ['e-104-2', 'TF-104', 'u-sushan', 'progress', 'web', '已完成 version 字段校验，正在补充单元测试。', iso(now - hour(1))],
      ['e-104-1', 'TF-104', null, 'system', 'system', '苏珊 认领了 Task 并切换状态为「进行中」', iso(now - day(2))],
      ['e-103-2', 'TF-103', 'u-admin', 'progress', 'web', '已部署至测试环境，等待发起人验收链接有效期逻辑。', iso(now - hour(3))],
      ['e-103-1', 'TF-103', null, 'system', 'system', '管理员 提交验收，状态切换为「待验收」', iso(now - hour(4))],
      ['e-102-1', 'TF-102', 'u-admin', 'progress', 'web', '已完成搜索与筛选条件写入 URL Query，正在补充刷新恢复测试。', iso(now - day(1))],
      ['e-100-2', 'TF-100', null, 'system', 'system', '林晓 验收通过，Task 已完成', localIso(2026, 12, 21, 16, 0)],
      ['e-100-1', 'TF-100', 'u-linxiao', 'milestone', 'web', '时间线折叠交互上线，默认仅展开最新一条进展。', localIso(2026, 12, 21, 11, 30)],
      ['e-099-1', 'TF-099', 'u-wanghao', 'progress', 'web', 'PM2 进程守护与开机自启脚本已在台式机验证通过。', localIso(2026, 12, 19, 15, 0)],
    ];
    for (const [id, taskId, authorId, type, source, content, createdAt] of entries) {
      insEntry.run(id, taskId, authorId, type, content, source, createdAt);
    }

    sqlite
      .prepare(
        `INSERT INTO invites (id, code, created_by, expires_at, used_at, used_by, created_at)
         VALUES (?, ?, ?, ?, NULL, NULL, ?)`,
      )
      .run('inv-1', 'INV-2026-TF88', 'u-admin', iso(now + day(7)), iso(now - hour(2)));

    sqlite
      .prepare(
        `INSERT INTO api_tokens (id, user_id, name, token_hash, prefix, last_used_at, revoked_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`,
      )
      .run('tok-1', 'u-linxiao', 'Claude Code MCP', 'demo-hash-1', 'tf_live_8a3f...', iso(now - min(10)), iso(now - day(5)));
    sqlite
      .prepare(
        `INSERT INTO api_tokens (id, user_id, name, token_hash, prefix, last_used_at, revoked_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`,
      )
      .run('tok-2', 'u-sushan', 'CI 自动化脚本', 'demo-hash-2', 'tf_live_2c91...', yesterdayAt(18, 40), iso(now - day(7)));
  });

  run();
  return true;
}
