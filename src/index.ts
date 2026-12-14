import express, { type ErrorRequestHandler } from 'express';
import { getDatabasePool } from '../server/src/database.js';
import { HttpError, isPostgresForeignKeyViolation, isPostgresUniqueViolation } from '../server/src/errors.js';
import { adminRouter } from '../server/src/routes/admin.js';
import { publicRouter } from '../server/src/routes/public.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', process.env.VERCEL ? 1 : 'loopback');
app.use((_request, response, next) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(express.json({ limit: '32kb', type: 'application/json' }));

app.get('/api/health', async (_request, response) => {
  if (!process.env.DATABASE_URL) {
    response.json({ status: 'ok', database: 'not_configured' });
    return;
  }
  try {
    await getDatabasePool().query('SELECT 1');
    response.json({ status: 'ok', database: 'connected' });
  } catch {
    response.status(503).json({ status: 'error', database: 'unavailable' });
  }
});

app.use('/api', publicRouter);
app.use('/api/admin', adminRouter);
app.use((_request, response) => response.status(404).json({ error: { code: 'not_found', message: 'Route not found.' } }));

const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (isPostgresUniqueViolation(error)) error = new HttpError(409, 'A record with the same unique value already exists.', 'conflict');
  if (isPostgresForeignKeyViolation(error)) error = new HttpError(409, 'This record is referenced by other content.', 'record_in_use');
  if (error instanceof HttpError) {
    response.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (typeof error === 'object' && error !== null && 'type' in error && error.type === 'entity.too.large') {
    response.status(413).json({ error: { code: 'payload_too_large', message: 'Request body is too large.' } });
    return;
  }
  if (typeof error === 'object' && error !== null && 'type' in error && error.type === 'entity.parse.failed') {
    response.status(400).json({ error: { code: 'invalid_json', message: 'Request body must contain valid JSON.' } });
    return;
  }
  console.error('Unhandled API error.', error);
  response.status(500).json({ error: { code: 'internal_error', message: 'An unexpected error occurred.' } });
};
app.use(errorHandler);

export default app;
export { app };
