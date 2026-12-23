import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import mongoSanitize from 'express-mongo-sanitize';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { openApiSpec } from './config/swagger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { generalApiLimiter } from './middleware/rateLimiters.js';
import { UPLOADS_DIR } from './middleware/upload.js';
import { connectDb, isDatabaseConnected } from './config/db.js';
import {
  dashboardRouter,
  geocodingRouter,
  settingsRouter,
  trackingRouter,
  userRouter
} from './routes/admin.routes.js';
import authRoutes from './routes/auth.routes.js';
import busRoutes from './routes/bus.routes.js';
import { incidentRouter, notificationRouter } from './routes/incident.routes.js';
import routeRoutes from './routes/route.routes.js';
import { parentRouter, studentRouter } from './routes/student.routes.js';
import tripRoutes from './routes/trip.routes.js';

const app = express();

app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }
  })
);
const allowedOrigins = new Set(
  env.CLIENT_URL.split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);
if (!env.isProd) {
  allowedOrigins.add('http://localhost:5173');
  allowedOrigins.add('http://127.0.0.1:5173');
}

app.use(
  cors((req, callback) => {
    const origin = req.header('Origin');
    const requestOrigin = `${req.protocol}://${req.get('host')}`;
    const allowed = !origin || allowedOrigins.has(origin) || origin === requestOrigin;
    callback(null, { origin: allowed, credentials: true });
  })
);

if (!env.isTest) {
  app.use(pinoHttp({ logger }));
}

app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));
app.use(cookieParser());
app.use(mongoSanitize());

app.use('/uploads', express.static(UPLOADS_DIR));
let databaseConnection;
app.use('/api', async (_req, _res, next) => {
  if (env.isTest) return next();
  try {
    databaseConnection ||= connectDb();
    await databaseConnection;
    return next();
  } catch (error) {
    databaseConnection = null;
    return next(error);
  }
});
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

app.use('/api/v1', generalApiLimiter);

app.get('/api/v1/health', async (_req, res) => {
  const isConnected = await isDatabaseConnected();
  const statusCode = isConnected ? 200 : 503;
  return res.status(statusCode).json({
    data: {
      status: isConnected ? 'ok' : 'degraded',
      db: isConnected ? 'connected' : 'disconnected',
      uptimeSeconds: Math.round(process.uptime())
    }
  });
});

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/dashboard', dashboardRouter);
app.use('/api/v1/tracking', trackingRouter);
app.use('/api/v1/geocoding', geocodingRouter);
app.use('/api/v1/buses', busRoutes);
app.use('/api/v1/routes', routeRoutes);
app.use('/api/v1/trips', tripRoutes);
app.use('/api/v1/students', studentRouter);
app.use('/api/v1/parent', parentRouter);
app.use('/api/v1/incidents', incidentRouter);
app.use('/api/v1/notifications', notificationRouter);
app.use('/api/v1/users', userRouter);
app.use('/api/v1/settings', settingsRouter);

app.use(notFoundHandler);
app.use(errorHandler);

export { app };
