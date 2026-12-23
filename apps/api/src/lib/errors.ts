import type { FastifyInstance } from 'fastify';
import type { ZodType } from 'zod';

export class ApiError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function parseBody<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw new ApiError(
      400,
      'VALIDATION',
      result.error.issues[0]?.message ?? '请求参数不合法',
      result.error.flatten(),
    );
  }
  return result.data;
}

export function registerErrorHandling(app: FastifyInstance) {
  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ApiError) {
      return reply.status(err.statusCode).send({
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      });
    }

    const statusCode = (err as { statusCode?: number }).statusCode;
    if (statusCode === 413) {
      return reply.status(413).send({
        error: { code: 'PAYLOAD_TOO_LARGE', message: '上传内容过大。' },
      });
    }
    if (statusCode && statusCode >= 400 && statusCode < 500) {
      return reply.status(statusCode).send({
        error: { code: 'BAD_REQUEST', message: (err as Error).message || '请求不合法。' },
      });
    }

    app.log.error(err);
    return reply.status(500).send({
      error: { code: 'INTERNAL', message: '服务器内部错误，请稍后重试。' },
    });
  });
}
