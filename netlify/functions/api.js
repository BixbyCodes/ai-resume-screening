// Netlify Functions entry: /api/* is redirected here (see netlify.toml).
import serverless from 'serverless-http';
import app from '../../server/app.js';
export const handler = serverless(app);
