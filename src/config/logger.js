/**
 * pino logger.
 *
 * - Level dan format pretty diambil dari env (LOG_LEVEL / LOG_PRETTY).
 * - Field sensitif selalu diredam supaya tidak pernah masuk log.
 */
import pino from 'pino';
import env from './env.js';

const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'password',
  'passwordHash',
  'newPassword',
  'currentPassword',
  'token',
  'accessToken',
  'refreshToken',
  'tokenHash',
  'trackingToken',
  '*.password',
  '*.passwordHash',
  '*.token',
  '*.tokenHash',
];

function buildTransport() {
  const prettyRequested = env.logPretty || env.isDevelopment;
  if (!prettyRequested || env.isTest) return undefined;
  try {
    // pino-pretty adalah devDependency: bila tidak terpasang (mis. install
    // production) kami kembali ke output JSON biasa alih-alih crash.
    return {
      target: 'pino-pretty',
      options: {
        colorize: true,
        translateTime: 'SYS:HH:MM:ss.l',
        ignore: 'pid,hostname',
        destination: 1,
      },
    };
  } catch {
    return undefined;
  }
}

export const logger = pino({
  level: env.isTest ? 'silent' : env.logLevel,
  base: { service: env.appName, env: env.nodeEnv },
  redact: { paths: REDACTED_PATHS, censor: '[redacted]' },
  formatters: {
    level: (label) => ({ level: label }),
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  transport: buildTransport(),
});

/**
 * Child logger untuk satu modul/request.
 * @param {Record<string, unknown>} bindings
 */
export function childLogger(bindings) {
  return logger.child(bindings);
}

export default logger;
