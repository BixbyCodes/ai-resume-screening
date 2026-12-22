// Local server: static frontend + API on one port.  npm start  ->  http://localhost:3000
import express from 'express';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import app from './app.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const server = express();
server.use(app);
server.use(express.static(root));
const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`AI Resume Screening running at http://localhost:${port}`));
