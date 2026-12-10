const crypto = require('crypto');
const mongoose = require('mongoose');
const RateLimitBucket = require('../../models/rateLimitBucketModel');

/**
 * Process-local in-memory fallback used ONLY when MongoDB is not connected
 * (e.g. unit tests without DB). In production with MongoDB connected, all security
 * buckets use atomic MongoDB WiredTiger document locks so counters persist and
 * remain concurrency-safe across requests and horizontal instances.
 */
const memoryBuckets = new Map();

function isMongoReady() {
  return mongoose.connection && mongoose.connection.readyState === 1;
}

function pruneEvents(events, windowStart) {
  if (!Array.isArray(events) || events.length === 0) return [];
  return events.filter(ev => ev && typeof ev.ts === 'number' && ev.ts > windowStart);
}

function evaluateState(activeEvents, { limit, windowMs, cooldownMs = 0, nowMs }) {
  const count = activeEvents.length;
  let latestTs = 0;
  let oldestTs = Infinity;

  for (const ev of activeEvents) {
    if (ev.ts > latestTs) latestTs = ev.ts;
    if (ev.ts < oldestTs) oldestTs = ev.ts;
  }

  const resetSeconds =
    activeEvents.length > 0
      ? Math.max(1, Math.ceil((oldestTs + windowMs - nowMs) / 1000))
      : Math.max(1, Math.ceil(windowMs / 1000));

  // Cooldown gate takes precedence when an active recent event falls inside cooldownMs
  if (cooldownMs > 0 && latestTs > 0 && nowMs - latestTs < cooldownMs) {
    const retryAfterMs = cooldownMs - (nowMs - latestTs);
    return {
      allowed: false,
      reason: 'cooldown',
      count,
      limit,
      remaining: Math.max(0, limit - count),
      retryAfter: Math.max(1, Math.ceil(retryAfterMs / 1000)),
      retryAfterMs,
      resetSeconds,
    };
  }

  // Rolling window count gate
  if (count >= limit) {
    const retryAfterMs = Math.max(1, oldestTs + windowMs - nowMs);
    return {
      allowed: false,
      reason: 'limit',
      count,
      limit,
      remaining: 0,
      retryAfter: Math.max(1, Math.ceil(retryAfterMs / 1000)),
      retryAfterMs,
      resetSeconds,
    };
  }

  return {
    allowed: true,
    reason: null,
    count,
    limit,
    remaining: Math.max(0, limit - count),
    retryAfter: 0,
    retryAfterMs: 0,
    resetSeconds,
  };
}

function consumeMemory({ keyHash, scope, limit, windowMs, cooldownMs = 0, nowMs }) {
  const existing = memoryBuckets.get(keyHash);
  const windowStart = nowMs - windowMs;
  const active = pruneEvents(existing ? existing.events : [], windowStart);
  const evalBefore = evaluateState(active, { limit, windowMs, cooldownMs, nowMs });

  if (!evalBefore.allowed) {
    memoryBuckets.set(keyHash, {
      scope,
      events: active,
      expiresAt: nowMs + Math.max(windowMs, cooldownMs) + 60000,
    });
    return { ...evalBefore, eventId: null };
  }

  const eventId = crypto.randomUUID();
  const nextEvents = [...active, { id: eventId, ts: nowMs }];
  memoryBuckets.set(keyHash, {
    scope,
    events: nextEvents,
    expiresAt: nowMs + Math.max(windowMs, cooldownMs) + 60000,
  });

  const postOldest = nextEvents.reduce((min, ev) => Math.min(min, ev.ts), Infinity);
  return {
    allowed: true,
    reason: null,
    count: nextEvents.length,
    limit,
    remaining: Math.max(0, limit - nextEvents.length),
    retryAfter: 0,
    retryAfterMs: 0,
    resetSeconds: Math.max(1, Math.ceil((postOldest + windowMs - nowMs) / 1000)),
    eventId,
  };
}

/**
 * Atomically checks rolling-window + cooldown gates and records one event if permitted.
 * Safe against concurrent requests via MongoDB WiredTiger single-document write lock.
 *
 * @param {Object} params
 * @returns {Promise<Object>}
 */
async function consume({ keyHash, scope, limit, windowMs, cooldownMs = 0, nowMs = Date.now() }) {
  if (!isMongoReady()) {
    return consumeMemory({ keyHash, scope, limit, windowMs, cooldownMs, nowMs });
  }

  const eventId = crypto.randomUUID();
  const windowStart = nowMs - windowMs;
  const ttlMs = Math.max(windowMs, cooldownMs) + 60 * 1000;
  const expiresAt = new Date(nowMs + ttlMs);

  const pipeline = [
    {
      $set: {
        keyHash: { $ifNull: ['$keyHash', keyHash] },
        scope: { $ifNull: ['$scope', scope] },
        events: {
          $let: {
            vars: {
              active: {
                $filter: {
                  input: { $ifNull: ['$events', []] },
                  as: 'ev',
                  cond: { $gt: ['$$ev.ts', windowStart] },
                },
              },
            },
            in: {
              $let: {
                vars: {
                  count: { $size: '$$active' },
                  latestTs: {
                    $reduce: {
                      input: '$$active',
                      initialValue: 0,
                      in: {
                        $cond: [{ $gt: ['$$this.ts', '$$value'] }, '$$this.ts', '$$value'],
                      },
                    },
                  },
                },
                in: {
                  $cond: [
                    {
                      $and: [
                        { $lt: ['$$count', limit] },
                        {
                          $or: [
                            { $lte: [cooldownMs, 0] },
                            { $eq: ['$$latestTs', 0] },
                            { $gte: [{ $subtract: [nowMs, '$$latestTs'] }, cooldownMs] },
                          ],
                        },
                      ],
                    },
                    { $concatArrays: ['$$active', [{ id: eventId, ts: nowMs }]] },
                    '$$active',
                  ],
                },
              },
            },
          },
        },
        expiresAt,
      },
    },
  ];

  let updatedDoc = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      updatedDoc = await RateLimitBucket.collection.findOneAndUpdate({ keyHash }, pipeline, {
        upsert: true,
        returnDocument: 'after',
      });
      break;
    } catch (err) {
      // Concurrent first-time upserts on unique keyHash can race with E11000; retry against committed doc
      if (err && err.code === 11000 && attempt < 3) {
        continue;
      }
      throw err;
    }
  }

  const events = Array.isArray(updatedDoc?.events) ? updatedDoc.events : [];
  const accepted = events.some(ev => ev && ev.id === eventId);

  if (accepted) {
    const oldestTs = events.reduce((min, ev) => Math.min(min, ev.ts), Infinity);
    return {
      allowed: true,
      reason: null,
      count: events.length,
      limit,
      remaining: Math.max(0, limit - events.length),
      retryAfter: 0,
      retryAfterMs: 0,
      resetSeconds: Math.max(1, Math.ceil((oldestTs + windowMs - nowMs) / 1000)),
      eventId,
    };
  }

  const evalRejected = evaluateState(events, { limit, windowMs, cooldownMs, nowMs });
  return {
    ...evalRejected,
    allowed: false,
    eventId: null,
  };
}

/**
 * Checks current rolling-window status WITHOUT modifying or adding an event.
 */
async function peek({ keyHash, limit, windowMs, cooldownMs = 0, nowMs = Date.now() }) {
  if (!isMongoReady()) {
    const doc = memoryBuckets.get(keyHash);
    const active = pruneEvents(doc ? doc.events : [], nowMs - windowMs);
    return evaluateState(active, { limit, windowMs, cooldownMs, nowMs });
  }

  const doc = await RateLimitBucket.collection.findOne({ keyHash });
  const active = pruneEvents(doc ? doc.events : [], nowMs - windowMs);
  return evaluateState(active, { limit, windowMs, cooldownMs, nowMs });
}

/**
 * Atomically releases a specific previously reserved event (identified by UUID)
 * so successful operations or downstream guard rejections do not forfeit caller slots.
 */
async function release(keyHash, eventId) {
  if (!keyHash || !eventId) return;

  if (!isMongoReady()) {
    const doc = memoryBuckets.get(keyHash);
    if (doc) {
      doc.events = doc.events.filter(ev => ev.id !== eventId);
    }
    return;
  }

  await RateLimitBucket.collection.updateOne({ keyHash }, { $pull: { events: { id: eventId } } });
}

/**
 * Deletes a rate-limit bucket (used primarily for test isolation/cleanup).
 */
async function reset(keyHash) {
  memoryBuckets.delete(keyHash);
  if (isMongoReady()) {
    await RateLimitBucket.collection.deleteOne({ keyHash });
  }
}

/**
 * Computes progressive backoff delay (in milliseconds) after repeated failed attempts.
 */
function computeProgressiveDelayMs(failCount, { threshold = 3, baseMs = 200, maxMs = 1500 } = {}) {
  if (failCount < threshold) return 0;
  const exponent = failCount - threshold;
  return Math.min(maxMs, baseMs * Math.pow(2, exponent));
}

function clearMemoryBuckets() {
  memoryBuckets.clear();
}

module.exports = {
  consume,
  peek,
  release,
  reset,
  clearMemoryBuckets,
  computeProgressiveDelayMs,
};
