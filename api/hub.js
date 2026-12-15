/**
 * Unified Serverless API Router (keeps total Vercel functions <= 7, well within Vercel Hobby 12-function limit).
 * Routes via vercel.json rewrites:
 *  /api/admin          -> /api/hub?route=admin
 *  /api/contact        -> /api/hub?route=contact
 *  /api/donations      -> /api/hub?route=donations
 *  /api/ai-feedback    -> /api/hub?route=ai-feedback
 *  /api/ivr-hub        -> /api/hub?route=ivr-hub
 *  /api/voice-auth     -> /api/hub?route=voice-auth
 *  /api/jobs           -> /api/hub?route=jobs
 *  /api/voice-comments -> /api/hub?route=voice-comments
 */

import accountsHandler from './_handlers/accounts.js';
import adminHandler from './_handlers/admin.js';
import aiFeedbackHandler from './_handlers/ai-feedback.js';
import alonSponsorsHandler from './_handlers/alon-sponsors.js';
import contactHandler from './_handlers/contact.js';
import donationsHandler from './_handlers/donations.js';
import ivrHubHandler from './_handlers/ivr-hub.js';
import jobsHandler from './_handlers/jobs.js';
import voiceAuthHandler from './_handlers/voice-auth.js';
import voiceCommentsHandler from './_handlers/voice-comments.js';

const ROUTES = {
  accounts: accountsHandler,
  admin: adminHandler,
  'alon-sponsors': alonSponsorsHandler,
  contact: contactHandler,
  donations: donationsHandler,
  'ai-feedback': aiFeedbackHandler,
  'ivr-hub': ivrHubHandler,
  'voice-auth': voiceAuthHandler,
  jobs: jobsHandler,
  'voice-comments': voiceCommentsHandler,
};

export default async function handler(req, res) {
  const route = String(req.query?.route || '').trim().toLowerCase();
  const fn = ROUTES[route];
  if (!fn) {
    return res.status(404).json({ ok: false, error: `Unknown hub route: ${route}` });
  }
  return fn(req, res);
}
