import './config/env.js';
import app from './app.js';
import { assertAuthConfiguration } from './config/auth.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';

const port = Number(process.env.PORT) || 5000;
const host = process.env.HOST || '0.0.0.0';

try {
  assertAuthConfiguration();
  await connectDatabase();
  const server = app.listen(port, host, () => {
    console.log(`AegisFit API listening on http://localhost:${port}`);
  });

  const shutdown = async (signal) => {
    console.log(`${signal} received; closing API and database connections.`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
} catch (error) {
  if (error?.code === 'AUTH_CONFIGURATION_ERROR') {
    console.error(error.message);
  } else {
    console.error('AegisFit API could not connect to MongoDB. Check MONGODB_URI, Atlas network access, and database user permissions.');
  }
  process.exitCode = 1;
}
