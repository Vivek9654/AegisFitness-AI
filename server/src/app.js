import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getDatabaseHealth } from './config/database.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import assessmentRoutes from './routes/assessmentRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import exerciseRoutes from './routes/exerciseRoutes.js';
import workoutRoutes from './routes/workoutRoutes.js';
import injuryRoutes from './routes/injuryRoutes.js';
import foodRoutes from './routes/foodRoutes.js';
import dietRoutes from './routes/dietRoutes.js';
import progressRoutes from './routes/progressRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import recommendationRoutes from './routes/recommendationRoutes.js';
import visionRoutes from './routes/visionRoutes.js';
import productRoutes from './routes/productRoutes.js';
import cartRoutes from './routes/cartRoutes.js';
import communityRoutes from './routes/communityRoutes.js';
import coachRoutes from './routes/coachRoutes.js';

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_request, response) => {
  const database = getDatabaseHealth();
  response.status(database.connected ? 200 : 503).json({
    status: database.connected ? 'ok' : 'unavailable',
    service: 'aegisfit-api',
    database: database.state,
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/assessments', assessmentRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/exercises', exerciseRoutes);
app.use('/api/workouts', workoutRoutes);
app.use('/api/injuries', injuryRoutes);
app.use('/api/foods', foodRoutes);
app.use('/api/diet', dietRoutes);
app.use('/api/progress', progressRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/recommendations', recommendationRoutes);
app.use('/api/vision', visionRoutes);
app.use('/api/products', productRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api', communityRoutes);
app.use('/api/coach', coachRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
