import mongoose from 'mongoose';

let closingIntentionally = false;

export async function connectDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is required. Add it to the server environment.');
  }

  closingIntentionally = false;
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    appName: 'AegisFitAI',
  });

  mongoose.connection.on('error', () => {
    console.error('MongoDB connection error. Check Atlas availability and network access.');
  });
  mongoose.connection.on('disconnected', () => {
    if (!closingIntentionally) {
      console.warn('MongoDB disconnected unexpectedly. Database-backed requests will be unavailable.');
    }
  });

  return mongoose.connection;
}

export function getDatabaseHealth() {
  const state = mongoose.connection.readyState;
  return {
    connected: state === 1,
    state: ['disconnected', 'connected', 'connecting', 'disconnecting'][state] ?? 'unknown',
  };
}

export async function disconnectDatabase() {
  closingIntentionally = true;
  await mongoose.disconnect();
}
