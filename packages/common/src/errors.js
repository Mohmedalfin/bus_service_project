export class AppError extends Error {
  constructor({ code, message, status = 500, retryable = false }) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

export const notFoundError = () =>
  new AppError({ code: 'NOT_FOUND', message: 'Resource tidak ditemukan.', status: 404 });

// Lists variable names and reasons only, never values (INIT-S04).
export class ConfigError extends Error {
  constructor(problems) {
    super(`Invalid configuration: ${problems.map((p) => `${p.name} ${p.reason}`).join('; ')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}
