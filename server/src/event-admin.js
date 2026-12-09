'use strict';

const crypto = require('node:crypto');

function validDate(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return undefined;
  return new Date(value).toISOString();
}

function validateEvents(input) {
  if (!Array.isArray(input) || input.length > 100) {
    return { error: 'events_must_be_array_with_at_most_100_items' };
  }
  const seen = new Set();
  const events = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'invalid_event' };
    const { id, title } = raw;
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return { error: 'invalid_event_id' };
    if (seen.has(id)) return { error: 'duplicate_event_id' };
    seen.add(id);
    if (typeof title !== 'string' || !title.trim() || title.trim().length > 80) return { error: 'invalid_event_title' };
    if (raw.description !== undefined && (typeof raw.description !== 'string' || raw.description.length > 1000)) return { error: 'invalid_event_description' };
    const startsAt = validDate(raw.startsAt);
    const endsAt = validDate(raw.endsAt);
    if (startsAt === undefined || endsAt === undefined) return { error: 'invalid_event_date' };
    if (startsAt && endsAt && Date.parse(startsAt) >= Date.parse(endsAt)) return { error: 'event_start_must_precede_end' };
    const type = raw.type === undefined ? 'challenge' : raw.type;
    if (typeof type !== 'string' || !/^[a-z0-9_-]{1,32}$/i.test(type)) return { error: 'invalid_event_type' };
    const rewards = raw.rewards === undefined ? [] : raw.rewards;
    if (!Array.isArray(rewards) || rewards.length > 10) return { error: 'invalid_event_rewards' };
    const safeRewards = [];
    for (const reward of rewards) {
      if (!reward || typeof reward !== 'object' || Array.isArray(reward) ||
          typeof reward.type !== 'string' || reward.type.length > 32 ||
          typeof reward.label !== 'string' || !reward.label.trim() || reward.label.length > 80 ||
          (reward.amount !== undefined && (!Number.isSafeInteger(reward.amount) || reward.amount < 0))) {
        return { error: 'invalid_event_reward' };
      }
      safeRewards.push({ type: reward.type, label: reward.label.trim(), ...(reward.amount === undefined ? {} : { amount: reward.amount }) });
    }
    events.push({
      id, title: title.trim(),
      description: typeof raw.description === 'string' ? raw.description : '',
      type, startsAt, endsAt, rewards: safeRewards
    });
  }
  return { events };
}

function installEventAdminRoutes(app, { store, persist, adminToken }) {
  app.put('/api/admin/events', async (req, res) => {
    if (!adminToken || adminToken.length < 32) {
      return res.status(503).json({ error: 'event_admin_not_configured' });
    }
    const header = req.get('authorization') || '';
    const supplied = header.startsWith('Bearer ') ? header.slice(7) : '';
    const a = Buffer.from(supplied);
    const b = Buffer.from(adminToken);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).json({ error: 'admin_authentication_required' });
    }
    const result = validateEvents(req.body?.events);
    if (result.error) return res.status(400).json({ error: result.error });
    store.events = result.events;
    await persist();
    res.json({ ok: true, count: store.events.length });
  });
}

module.exports = { validateEvents, installEventAdminRoutes };
