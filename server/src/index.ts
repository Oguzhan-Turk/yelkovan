/**
 * The address of the team mode: opens rooms and passes connections on to them. All it
 * knows about the game is in room-object.ts and, behind that, in ../../src/team.
 *
 * Written against these pages of developers.cloudflare.com, read on 2026-12-29 (in
 * brackets the day each was last changed):
 *   /durable-objects/best-practices/websockets/               (2026-12-22) hibernation API, attachments of 16,384 bytes
 *   /durable-objects/concepts/durable-object-lifecycle/       (2026-12-22) hibernates after 10 s, never while a timer is set
 *   /durable-objects/api/state/                               (2026-09-30) acceptWebSocket, setWebSocketAutoResponse
 *   /durable-objects/api/namespace/                           (2026-11-05) newUniqueId, idFromString
 *   /durable-objects/api/alarms/                              (2026-12-22) read, not used: see room-object.ts
 *   /durable-objects/platform/pricing/                        (2026-12-23) free: 100,000 requests and 13,000 GB-s a day, messages in 20:1;
 *                                                                          storage: 100,000 rows written, 5 million read a day, 5 GB in all
 *   /durable-objects/platform/limits/                         (2026-12-22) 30 s of CPU after each incoming message
 *   /durable-objects/reference/durable-objects-migrations/    (2026-09-28) `exports` in wrangler.jsonc, which replaces `migrations`
 *   /workers/wrangler/configuration/                          (2026-12-28)
 *   /workers/platform/limits/                                 (2026-12-22)
 * Read and not used, because nothing says that they work on the free plan for workers.dev:
 *   /workers/runtime-apis/bindings/rate-limit/                (2026-11-12) names no plan and no price
 *   /waf/rate-limiting-rules/                                 (2026-12-18) one rule by IP on the free plan, but only for a domain of one's own
 */
import { isPlayerId } from '../../src/meta/buildings';
import { GLANCE } from '../../src/team/config';
import { Bucket } from '../../src/team/gate';
import type { Glance } from '../../src/team/glance';
import type { Env } from './room-object';
import { BUILDING, type WordEnv } from './word-room';

export { RoomObject } from './room-object';
export { WordRoomObject } from './word-room';

const WHO_PATH = /^\/rooms\/([0-9a-f]{64})\/who$/;
const ROOM_PATH = /^\/(rooms|words)\/([0-9a-f]{64})$/;

function isAllowed(origin: string | null, { ALLOWED_ORIGINS }: Env): origin is string {
  return origin !== null && ALLOWED_ORIGINS.split(',').some((allowed) => allowed.trim() === origin);
}

/**
 * How many buildings one address may open: a whole office at once, but not a program all day long.
 * Every running copy of this worker counts for itself, so this slows somebody down and stops nobody.
 */
const OPENING = { perSecond: 1 / 30, burst: 20 };
const MAX_ADDRESSES = 2000;
const openings = new Map<string, Bucket>();
const askings = new Map<string, Bucket>();
function may(buckets: Map<string, Bucket>, { perSecond, burst }: { readonly perSecond: number; readonly burst: number }, request: Request): boolean {
  const address = request.headers.get('CF-Connecting-IP') ?? '';
  if (buckets.size >= MAX_ADDRESSES) buckets.clear();
  const now = Date.now();
  const bucket = buckets.get(address) ?? new Bucket(perSecond, burst, now);
  buckets.set(address, bucket);
  return bucket.take(now);
}

/** Null for an id that this worker has not made. */
function buildingOf(env: Env, id: string): DurableObjectId | null {
  try {
    return env.ROOMS.idFromString(id);
  } catch {
    return null;
  }
}

/**
 * What was answered a moment ago, null for "no such building": a team that looks up at about the same time wakes it once. Only
 * answers are shared, never one that is still on its way: that belongs to the request which has asked for it.
 */
const told = new Map<string, { readonly until: number; readonly glance: Glance | null }>();
const MAX_TOLD = 1000;
async function glanceAt(env: Env, id: string): Promise<Glance | null> {
  const known = told.get(id);
  if (known && Date.now() < known.until) return known.glance;
  const building = buildingOf(env, id);
  if (!building) return null;
  const glance = await env.ROOMS.get(building).glance() as Glance | null;
  if (told.size >= MAX_TOLD) told.clear();
  told.set(id, { until: Date.now() + GLANCE.sharedMs, glance });
  return glance;
}

/** Whoever opens a building owns it. The body is text, so that browsers need not ask first. */
async function openerOf(request: Request): Promise<string | null> {
  if (Number(request.headers.get('Content-Length') ?? 0) > 200) return null;
  try {
    const { who } = JSON.parse(await request.text()) as { who?: unknown };
    return isPlayerId(who) ? who : null;
  } catch {
    return null;
  }
}

/** Whose studio it is only this worker says, whatever the request had there before. */
function forStudio(request: Request, building: string): Request {
  const headers = new Headers(request.headers);
  headers.set(BUILDING, building);
  return new Request(request, { headers });
}
function wordRoom(env: WordEnv, id: string): DurableObjectId | null {
  try {
    return env.WORDS.idFromString(id);
  } catch {
    return null;
  }
}

/**
 *   POST /rooms       opens a building: { "who": "<id of the profile>" } gives { "room": "<id>" }
 *   GET  /rooms/<id>  the WebSocket of that building
 *   GET  /rooms/<id>/who  who is in there now, for whoever knows the link: a `Glance` (src/team/glance.ts)
 *   GET  /words/<id>  the WebSocket of the studio of that building, where the word game is played (word-room.ts)
 *   POST /words       a room for the word game without a building: gives { "room": "<id>" }, also for GET /words/<id>
 */
export default {
  async fetch(request: Request, env: WordEnv): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/' && request.method === 'GET') return new Response('Yelkovan burada.', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

    // Keeps other websites from using this one. Not a lock: a program can claim any origin.
    const origin = request.headers.get('Origin');
    if (!isAllowed(origin, env)) return new Response('Origin not allowed', { status: 403 });
    const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };

    if (pathname === '/rooms' || pathname === '/words') {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'POST' } });
      if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: cors });
      if (!may(openings, OPENING, request)) return new Response('Too many', { status: 429, headers: cors });
      if (pathname === '/words') return Response.json({ room: env.WORDS.newUniqueId().toString() }, { headers: cors });
      const id = env.ROOMS.newUniqueId();
      await env.ROOMS.get(id).create(await openerOf(request));
      return Response.json({ room: id.toString() }, { headers: cors });
    }

    const [, asked] = WHO_PATH.exec(pathname) ?? [];
    if (asked) {
      if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors });
      if (!may(askings, GLANCE.asks, request)) return new Response('Too many', { status: 429, headers: cors });
      try {
        const glance = await glanceAt(env, asked);
        return glance ? Response.json(glance, { headers: { ...cors, 'Cache-Control': 'no-store' } }) : new Response('Not found', { status: 404, headers: cors });
      } catch {
        // Not the same as "there is none": whoever asks may ask again
        return new Response('Not now', { status: 503, headers: cors });
      }
    }

    const [, kind, id] = ROOM_PATH.exec(pathname) ?? [];
    if (!id) return new Response('Not found', { status: 404, headers: cors });
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket expected', { status: 426, headers: cors });
    try {
      // Throws for an id that was not made by newUniqueId, so nobody can invent rooms.
      const own = kind === 'words' ? wordRoom(env, id) : null;
      if (own) return await env.WORDS.get(own).fetch(forStudio(request, ''));
      const building = env.ROOMS.get(env.ROOMS.idFromString(id));
      if (kind === 'rooms') return await building.fetch(request);
      if (!(await building.exists())) return new Response('Not found', { status: 404, headers: cors });
      return await env.WORDS.get(env.WORDS.idFromName(id)).fetch(forStudio(request, id));
    } catch {
      return new Response('Not found', { status: 404, headers: cors });
    }
  },
} satisfies ExportedHandler<WordEnv>;
