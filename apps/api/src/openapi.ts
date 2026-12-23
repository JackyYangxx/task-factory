/**
 * Hand-written OpenAPI 3.0.3 document for the Task Factory REST API.
 * Served at GET /api/v1/openapi.json and rendered by Swagger UI at /api/v1/docs,
 * both of which require authentication.
 */

const errorResponse = {
  description: '统一错误响应',
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/Error' },
    },
  },
};

function jsonBody(schema: string | Record<string, unknown>, required = true) {
  return {
    required,
    content: {
      'application/json': {
        schema: typeof schema === 'string' ? { $ref: `#/components/schemas/${schema}` } : schema,
      },
    },
  };
}

function jsonResponse(description: string, schema?: string | Record<string, unknown>) {
  return {
    description,
    ...(schema
      ? {
          content: {
            'application/json': {
              schema:
                typeof schema === 'string' ? { $ref: `#/components/schemas/${schema}` } : schema,
            },
          },
        }
      : {}),
  };
}

const taskIdParam = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'string', example: 'TF-101' },
};

const entryIdParam = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'string' },
};

const attachmentIdParam = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'string' },
};

const errors = {
  '400': errorResponse,
  '401': errorResponse,
  '403': errorResponse,
  '404': errorResponse,
  '409': errorResponse,
};

const privateOp = { security: [{ cookieAuth: [] }, { bearerAuth: [] }] };
const publicOp = { security: [] };

export function buildOpenApiSpec(publicUrl?: string) {
  const serverUrl = publicUrl ? publicUrl.replace(/\/+$/, '') : '/';
  return {
    openapi: '3.0.3',
    info: {
      title: 'Task Factory API',
      version: '0.1.0',
      description:
        'Task Factory 内部协作工具的 REST API。Web 使用签名 Cookie 会话（tf_session），CLI/MCP 使用 Bearer API Token（tf_live_...）。',
    },
    servers: [{ url: serverUrl, description: '当前服务' }],
    tags: [
      { name: 'auth', description: '登录、注册、会话与个人资料' },
      { name: 'invites', description: '邀请链接' },
      { name: 'users', description: '用户管理' },
      { name: 'tokens', description: 'API 访问令牌' },
      { name: 'admin', description: 'Admin 审计' },
      { name: 'tasks', description: 'Task 生命周期、团队与状态流转' },
      { name: 'entries', description: '时间线条目' },
      { name: 'attachments', description: '附件上传与下载' },
    ],
    components: {
      securitySchemes: {
        cookieAuth: {
          type: 'apiKey',
          in: 'cookie',
          name: 'tf_session',
          description: '登录后下发的 HttpOnly 签名会话 Cookie。',
        },
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'tf_live_...',
          description: '个人设置中创建的 API Token，形如 tf_live_...。',
        },
      },
      schemas: {
        Error: {
          type: 'object',
          properties: {
            error: {
              type: 'object',
              properties: {
                code: { type: 'string' },
                message: { type: 'string' },
                details: {},
              },
              required: ['code', 'message'],
            },
          },
          required: ['error'],
        },
        User: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            username: { type: 'string' },
            name: { type: 'string' },
            email: { type: 'string' },
            systemRole: { type: 'string', enum: ['admin', 'member'] },
            isActive: { type: 'boolean' },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        TaskMember: {
          type: 'object',
          properties: {
            userId: { type: 'string' },
            responsibility: { type: 'string' },
          },
        },
        Repo: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            url: { type: 'string', format: 'uri' },
          },
        },
        Task: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            description: { type: 'string' },
            techSolution: { type: 'string' },
            status: {
              type: 'string',
              enum: ['open', 'forming', 'in_progress', 'in_review', 'done', 'cancelled'],
            },
            priority: { type: 'string', enum: ['high', 'medium', 'low'] },
            dueDate: { type: 'string', nullable: true },
            initiatorId: { type: 'string' },
            ownerId: { type: 'string', nullable: true },
            teamSizeTarget: { type: 'integer', nullable: true },
            teamNeeds: { type: 'string' },
            blocked: { type: 'boolean' },
            blockedReason: { type: 'string' },
            archivedAt: { type: 'string', nullable: true },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
            tags: { type: 'array', items: { type: 'string' } },
            repos: { type: 'array', items: { $ref: '#/components/schemas/Repo' } },
            members: { type: 'array', items: { $ref: '#/components/schemas/TaskMember' } },
          },
        },
        Attachment: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            taskId: { type: 'string' },
            originalName: { type: 'string' },
            mimeType: { type: 'string' },
            size: { type: 'integer' },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        ProgressEntry: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            taskId: { type: 'string' },
            authorId: { type: 'string', nullable: true },
            type: { type: 'string', enum: ['progress', 'block', 'milestone', 'system'] },
            content: { type: 'string' },
            source: { type: 'string', enum: ['web', 'cli', 'mcp', 'api', 'system'] },
            attachmentName: { type: 'string', nullable: true },
            attachments: { type: 'array', items: { $ref: '#/components/schemas/Attachment' } },
            editedAt: { type: 'string', nullable: true },
            deletedAt: { type: 'string', nullable: true },
            createdAt: { type: 'string', format: 'date-time' },
          },
        },
        Invite: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            code: { type: 'string' },
            createdBy: { type: 'string' },
            expiresAt: { type: 'string' },
            usedAt: { type: 'string', nullable: true },
            usedBy: { type: 'string', nullable: true },
            createdAt: { type: 'string' },
          },
        },
        ApiToken: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            userId: { type: 'string' },
            name: { type: 'string' },
            prefix: { type: 'string' },
            lastUsedAt: { type: 'string', nullable: true },
            revokedAt: { type: 'string', nullable: true },
            createdAt: { type: 'string' },
          },
        },
        LoginInput: {
          type: 'object',
          required: ['username', 'password'],
          properties: {
            username: { type: 'string' },
            password: { type: 'string' },
          },
        },
        SetupInput: {
          type: 'object',
          required: ['name', 'username', 'password'],
          properties: {
            name: { type: 'string' },
            username: { type: 'string' },
            password: { type: 'string', minLength: 8 },
          },
        },
        RegisterInput: {
          type: 'object',
          required: ['code', 'name', 'username', 'password'],
          properties: {
            code: { type: 'string' },
            name: { type: 'string' },
            username: { type: 'string' },
            password: { type: 'string', minLength: 8 },
          },
        },
        CreateTaskInput: {
          type: 'object',
          required: ['title'],
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            techSolution: { type: 'string' },
            priority: { type: 'string', enum: ['high', 'medium', 'low'] },
            dueDate: { type: 'string', nullable: true, example: '2026-12-31' },
            tags: { type: 'array', items: { type: 'string' } },
            repos: {
              type: 'array',
              items: {
                type: 'object',
                properties: { name: { type: 'string' }, url: { type: 'string' } },
              },
            },
          },
        },
        UpdateTaskInput: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            description: { type: 'string' },
            techSolution: { type: 'string' },
            priority: { type: 'string', enum: ['high', 'medium', 'low'] },
            dueDate: { type: 'string', nullable: true },
            tags: { type: 'array', items: { type: 'string' } },
            repos: { type: 'array', items: { type: 'object' } },
          },
        },
        AddEntryInput: {
          type: 'object',
          required: ['type', 'content'],
          properties: {
            type: { type: 'string', enum: ['progress', 'block', 'milestone'] },
            content: { type: 'string' },
            source: {
              type: 'string',
              enum: ['cli', 'mcp', 'api'],
              description: '仅 Bearer 请求可指定；Cookie 请求由服务端强制为 web。',
            },
            attachmentName: { type: 'string', nullable: true },
            attachmentIds: {
              type: 'array',
              maxItems: 10,
              items: { type: 'string' },
              description: '同一 Task 下尚未绑定的附件 ID。',
            },
          },
        },
      },
    },
    security: [{ cookieAuth: [] }, { bearerAuth: [] }],
    paths: {
      '/api/v1/auth/status': {
        get: {
          tags: ['auth'],
          summary: '是否已完成首次初始化',
          ...publicOp,
          responses: {
            '200': jsonResponse('初始化状态', {
              type: 'object',
              properties: { initialized: { type: 'boolean' } },
            }),
          },
        },
      },
      '/api/v1/auth/setup': {
        post: {
          tags: ['auth'],
          summary: '首次启动创建 Admin 账号',
          ...publicOp,
          requestBody: jsonBody('SetupInput'),
          responses: {
            '201': jsonResponse('创建成功并登录', { $ref: '#/components/schemas/User' }),
            ...errors,
          },
        },
      },
      '/api/v1/auth/login': {
        post: {
          tags: ['auth'],
          summary: '账号密码登录（下发 tf_session Cookie）',
          ...publicOp,
          requestBody: jsonBody('LoginInput'),
          responses: {
            '200': jsonResponse('登录成功', { $ref: '#/components/schemas/User' }),
            ...errors,
          },
        },
      },
      '/api/v1/auth/logout': {
        post: {
          tags: ['auth'],
          summary: '退出登录',
          ...privateOp,
          responses: { '204': { description: '已退出' }, ...errors },
        },
      },
      '/api/v1/auth/me': {
        get: {
          tags: ['auth'],
          summary: '当前登录用户',
          ...privateOp,
          responses: {
            '200': jsonResponse('当前用户', {
              type: 'object',
              properties: { user: { $ref: '#/components/schemas/User' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/auth/register': {
        post: {
          tags: ['auth'],
          summary: '凭邀请码注册 Member',
          ...publicOp,
          requestBody: jsonBody('RegisterInput'),
          responses: {
            '201': jsonResponse('注册成功并登录', { $ref: '#/components/schemas/User' }),
            ...errors,
          },
        },
      },
      '/api/v1/auth/profile': {
        patch: {
          tags: ['auth'],
          summary: '更新个人资料（姓名）',
          ...privateOp,
          requestBody: jsonBody({
            type: 'object',
            required: ['name'],
            properties: { name: { type: 'string' } },
          }),
          responses: {
            '200': jsonResponse('更新成功', {
              type: 'object',
              properties: { user: { $ref: '#/components/schemas/User' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/auth/change-password': {
        post: {
          tags: ['auth'],
          summary: '修改密码',
          ...privateOp,
          requestBody: jsonBody({
            type: 'object',
            required: ['currentPassword', 'newPassword'],
            properties: {
              currentPassword: { type: 'string' },
              newPassword: { type: 'string', minLength: 8 },
            },
          }),
          responses: { '204': { description: '修改成功' }, ...errors },
        },
      },
      '/api/v1/invites': {
        get: {
          tags: ['invites'],
          summary: '邀请列表（Admin）',
          ...privateOp,
          responses: {
            '200': jsonResponse('邀请列表', {
              type: 'object',
              properties: {
                invites: { type: 'array', items: { $ref: '#/components/schemas/Invite' } },
              },
            }),
            ...errors,
          },
        },
        post: {
          tags: ['invites'],
          summary: '生成邀请链接（Admin）',
          ...privateOp,
          requestBody: jsonBody(
            {
              type: 'object',
              properties: { expiresInDays: { type: 'integer', minimum: 1, maximum: 90 } },
            },
            false,
          ),
          responses: {
            '201': jsonResponse('创建成功', {
              type: 'object',
              properties: {
                invite: { $ref: '#/components/schemas/Invite' },
                url: { type: 'string', example: 'https://example.com/invite?code=INV-2026-ABCD' },
              },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/invites/{code}': {
        get: {
          tags: ['invites'],
          summary: '校验邀请码（公开）',
          ...publicOp,
          parameters: [{ name: 'code', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': jsonResponse('邀请有效', {
              type: 'object',
              properties: { invite: { $ref: '#/components/schemas/Invite' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/users': {
        get: {
          tags: ['users'],
          summary: '成员列表',
          ...privateOp,
          responses: {
            '200': jsonResponse('成员列表', {
              type: 'object',
              properties: { users: { type: 'array', items: { $ref: '#/components/schemas/User' } } },
            }),
            ...errors,
          },
        },
        post: {
          tags: ['users'],
          summary: '创建 Member 账号（Admin）',
          ...privateOp,
          requestBody: jsonBody('SetupInput'),
          responses: {
            '201': jsonResponse('创建成功', {
              type: 'object',
              properties: { user: { $ref: '#/components/schemas/User' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/users/{id}': {
        patch: {
          tags: ['users'],
          summary: '更新成员状态/姓名（Admin）',
          ...privateOp,
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: jsonBody(
            {
              type: 'object',
              properties: { isActive: { type: 'boolean' }, name: { type: 'string' } },
            },
            false,
          ),
          responses: {
            '200': jsonResponse('更新成功', {
              type: 'object',
              properties: { user: { $ref: '#/components/schemas/User' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/users/{id}/reset-password': {
        post: {
          tags: ['users'],
          summary: '重置成员密码（Admin）',
          ...privateOp,
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': jsonResponse('临时密码', {
              type: 'object',
              properties: { tempPassword: { type: 'string' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/tokens': {
        get: {
          tags: ['tokens'],
          summary: '我的 API Token 列表',
          ...privateOp,
          responses: {
            '200': jsonResponse('Token 列表', {
              type: 'object',
              properties: {
                tokens: { type: 'array', items: { $ref: '#/components/schemas/ApiToken' } },
              },
            }),
            ...errors,
          },
        },
        post: {
          tags: ['tokens'],
          summary: '创建 API Token（明文仅返回一次）',
          ...privateOp,
          requestBody: jsonBody({
            type: 'object',
            required: ['name'],
            properties: { name: { type: 'string' } },
          }),
          responses: {
            '201': jsonResponse('创建成功', {
              type: 'object',
              properties: {
                token: { $ref: '#/components/schemas/ApiToken' },
                plainText: { type: 'string', example: 'tf_live_xxxxxxxx' },
              },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/tokens/{id}': {
        delete: {
          tags: ['tokens'],
          summary: '吊销 API Token',
          ...privateOp,
          parameters: entryIdParam,
          responses: { '204': { description: '已吊销' }, ...errors },
        },
      },
      '/api/v1/admin/tokens': {
        get: {
          tags: ['admin'],
          summary: '全部 API Token 审计（Admin）',
          ...privateOp,
          responses: {
            '200': jsonResponse('Token 列表', {
              type: 'object',
              properties: {
                tokens: { type: 'array', items: { $ref: '#/components/schemas/ApiToken' } },
              },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/tasks': {
        get: {
          tags: ['tasks'],
          summary: 'Task 列表（筛选/搜索）',
          ...privateOp,
          parameters: [
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'status', in: 'query', schema: { type: 'string' } },
            { name: 'priority', in: 'query', schema: { type: 'string' } },
            { name: 'tag', in: 'query', schema: { type: 'string' } },
            { name: 'ownerId', in: 'query', schema: { type: 'string' } },
            {
              name: 'includeArchived',
              in: 'query',
              schema: { type: 'string', enum: ['0', '1', 'true', 'false'] },
            },
          ],
          responses: {
            '200': jsonResponse('Task 列表', {
              type: 'object',
              properties: { tasks: { type: 'array', items: { $ref: '#/components/schemas/Task' } } },
            }),
            ...errors,
          },
        },
        post: {
          tags: ['tasks'],
          summary: '创建 Task',
          ...privateOp,
          requestBody: jsonBody('CreateTaskInput'),
          responses: {
            '201': jsonResponse('创建成功', {
              type: 'object',
              properties: { task: { $ref: '#/components/schemas/Task' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/tasks/{id}': {
        get: {
          tags: ['tasks'],
          summary: 'Task 详情',
          ...privateOp,
          parameters: [taskIdParam],
          responses: {
            '200': jsonResponse('Task 详情', {
              type: 'object',
              properties: { task: { $ref: '#/components/schemas/Task' } },
            }),
            ...errors,
          },
        },
        patch: {
          tags: ['tasks'],
          summary: '更新 Task 信息',
          ...privateOp,
          parameters: [taskIdParam],
          requestBody: jsonBody('UpdateTaskInput'),
          responses: {
            '200': jsonResponse('更新成功', {
              type: 'object',
              properties: { task: { $ref: '#/components/schemas/Task' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/tasks/{id}/claim': {
        post: {
          tags: ['tasks'],
          summary: '认领 Task（open → forming）',
          ...privateOp,
          parameters: [taskIdParam],
          requestBody: jsonBody(
            {
              type: 'object',
              properties: {
                teamSizeTarget: { type: 'integer', minimum: 1, maximum: 50, nullable: true },
                teamNeeds: { type: 'string' },
              },
            },
            false,
          ),
          responses: {
            '200': jsonResponse('认领成功', {
              type: 'object',
              properties: { task: { $ref: '#/components/schemas/Task' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/tasks/{id}/status': {
        post: {
          tags: ['tasks'],
          summary: '状态流转',
          ...privateOp,
          parameters: [taskIdParam],
          requestBody: jsonBody({
            type: 'object',
            required: ['status'],
            properties: {
              status: {
                type: 'string',
                enum: ['open', 'forming', 'in_progress', 'in_review', 'done', 'cancelled'],
              },
            },
          }),
          responses: {
            '200': jsonResponse('流转成功', {
              type: 'object',
              properties: { task: { $ref: '#/components/schemas/Task' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/tasks/{id}/cancel': {
        post: {
          tags: ['tasks'],
          summary: '取消 Task',
          ...privateOp,
          parameters: [taskIdParam],
          responses: {
            '200': jsonResponse('取消成功', {
              type: 'object',
              properties: { task: { $ref: '#/components/schemas/Task' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/tasks/{id}/archive': {
        post: {
          tags: ['tasks'],
          summary: '归档 Task（仅 done/cancelled）',
          ...privateOp,
          parameters: [taskIdParam],
          responses: {
            '200': jsonResponse('归档成功', {
              type: 'object',
              properties: { task: { $ref: '#/components/schemas/Task' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/tasks/{id}/unblock': {
        post: {
          tags: ['tasks'],
          summary: '解除阻塞',
          ...privateOp,
          parameters: [taskIdParam],
          responses: {
            '200': jsonResponse('解除成功', {
              type: 'object',
              properties: { task: { $ref: '#/components/schemas/Task' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/tasks/{id}/owner': {
        post: {
          tags: ['tasks'],
          summary: '指派/更换 Owner（Admin）',
          ...privateOp,
          parameters: [taskIdParam],
          requestBody: jsonBody({
            type: 'object',
            required: ['ownerId'],
            properties: { ownerId: { type: 'string', nullable: true } },
          }),
          responses: {
            '200': jsonResponse('指派成功', {
              type: 'object',
              properties: { task: { $ref: '#/components/schemas/Task' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/tasks/{id}/members': {
        post: {
          tags: ['tasks'],
          summary: '添加协作 Member',
          ...privateOp,
          parameters: [taskIdParam],
          requestBody: jsonBody({
            type: 'object',
            required: ['userId'],
            properties: {
              userId: { type: 'string' },
              responsibility: { type: 'string' },
            },
          }),
          responses: {
            '200': jsonResponse('添加成功', {
              type: 'object',
              properties: { task: { $ref: '#/components/schemas/Task' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/tasks/{id}/members/{userId}': {
        patch: {
          tags: ['tasks'],
          summary: '更新成员分工说明',
          ...privateOp,
          parameters: [
            taskIdParam,
            { name: 'userId', in: 'path', required: true, schema: { type: 'string' } },
          ],
          requestBody: jsonBody({
            type: 'object',
            required: ['responsibility'],
            properties: { responsibility: { type: 'string' } },
          }),
          responses: {
            '200': jsonResponse('更新成功', {
              type: 'object',
              properties: { task: { $ref: '#/components/schemas/Task' } },
            }),
            ...errors,
          },
        },
        delete: {
          tags: ['tasks'],
          summary: '移除协作 Member',
          ...privateOp,
          parameters: [
            taskIdParam,
            { name: 'userId', in: 'path', required: true, schema: { type: 'string' } },
          ],
          responses: {
            '200': jsonResponse('移除成功', {
              type: 'object',
              properties: { task: { $ref: '#/components/schemas/Task' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/tasks/{id}/leave': {
        post: {
          tags: ['tasks'],
          summary: '当前 Member 退出协作（Owner 不可退出）',
          ...privateOp,
          parameters: [taskIdParam],
          responses: {
            '200': jsonResponse('退出成功', {
              type: 'object',
              properties: { task: { $ref: '#/components/schemas/Task' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/tasks/{id}/entries': {
        get: {
          tags: ['entries'],
          summary: '时间线列表（默认 20 条，最大 500）',
          ...privateOp,
          parameters: [
            taskIdParam,
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 20, maximum: 500 } },
            { name: 'offset', in: 'query', schema: { type: 'integer', default: 0 } },
          ],
          responses: {
            '200': jsonResponse('时间线', {
              type: 'object',
              properties: {
                entries: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/ProgressEntry' },
                },
              },
            }),
            ...errors,
          },
        },
        post: {
          tags: ['entries'],
          summary: '提交进展条目（可绑定附件）',
          ...privateOp,
          parameters: [taskIdParam],
          requestBody: jsonBody('AddEntryInput'),
          responses: {
            '201': jsonResponse('创建成功', {
              type: 'object',
              properties: { entry: { $ref: '#/components/schemas/ProgressEntry' } },
            }),
            ...errors,
          },
        },
      },
      '/api/v1/entries/{id}': {
        patch: {
          tags: ['entries'],
          summary: '编辑自己的条目',
          ...privateOp,
          parameters: [entryIdParam],
          requestBody: jsonBody({
            type: 'object',
            required: ['content'],
            properties: { content: { type: 'string' } },
          }),
          responses: {
            '200': jsonResponse('更新成功', {
              type: 'object',
              properties: { entry: { $ref: '#/components/schemas/ProgressEntry' } },
            }),
            ...errors,
          },
        },
        delete: {
          tags: ['entries'],
          summary: '软删自己的条目（同时软删关联附件）',
          ...privateOp,
          parameters: [entryIdParam],
          responses: { '204': { description: '已删除' }, ...errors },
        },
      },
      '/api/v1/tasks/{id}/attachments': {
        post: {
          tags: ['attachments'],
          summary: '上传附件（multipart，字段名 file，上限 20MB）',
          ...privateOp,
          parameters: [taskIdParam],
          requestBody: {
            required: true,
            content: {
              'multipart/form-data': {
                schema: {
                  type: 'object',
                  required: ['file'],
                  properties: {
                    file: { type: 'string', format: 'binary' },
                  },
                },
              },
            },
          },
          responses: {
            '201': jsonResponse('上传成功', {
              type: 'object',
              properties: { attachment: { $ref: '#/components/schemas/Attachment' } },
            }),
            ...errors,
            '413': errorResponse,
          },
        },
      },
      '/api/v1/attachments/{id}': {
        get: {
          tags: ['attachments'],
          summary: '下载附件（需登录；已删除返回 404）',
          ...privateOp,
          parameters: [attachmentIdParam],
          responses: {
            '200': {
              description: '文件内容',
              content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } },
            },
            ...errors,
          },
        },
      },
    },
  };
}
