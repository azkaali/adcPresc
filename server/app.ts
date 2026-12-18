import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { api, registerEarlierPatients } from './api.ts';
import { handleErrors } from './errors.ts';
import { seed } from './seed.ts';

const DIST_DIR = path.join(import.meta.dirname, '..', 'dist');

export function createApp() {
  seed();
  registerEarlierPatients();

  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use('/api', api);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Serve the built web app (npm run build) with client-side routing.
  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.use((req, res, next) => {
      if (req.method === 'GET') res.sendFile(path.join(DIST_DIR, 'index.html'));
      else next();
    });
  }

  app.use(handleErrors);
  return app;
}
