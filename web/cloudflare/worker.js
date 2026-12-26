// Cloudflare Worker for the site. The pages are plain files in out/, served
// by Cloudflare straight from its cache; only /api/* and /arena reach this
// script (see run_worker_first in wrangler.jsonc). It forwards each API call
// unchanged to the API on Render, whose address is the API_ORIGIN variable
// set in the Worker's settings. The browser only ever talks to the site's
// own domain, as it does locally.
//
// The Arena's page is the same file for everybody, but a link to one cup is
// given that cup's own preview when WhatsApp or another app asks for it
// (cup-card.js). Visitors never wait for that.
//
// The scheduled handler keeps the free Render server awake in the hours people
// book (the cron in wrangler.jsonc). Render stops a free server after 15 minutes
// without requests, and the next visitor then waits up to a minute for it.

import { cupAsked, cupCard, withCard } from "./cup-card.js";

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };

/** How long a preview may wait for the API (ms); after it, the Arena's own preview will do. */
const CARD_WAIT = 5000;

/**
 * @param {Request} request
 * @param {{ API_ORIGIN?: string, ASSETS: { fetch: typeof fetch } }} env
 * @param {string} id
 */
async function arenaWithCup(request, env, id) {
  const page = env.ASSETS.fetch(request);
  if (!env.API_ORIGIN) return page;
  try {
    const answer = await fetch(new URL(`/api/tournaments/${id}`, env.API_ORIGIN), {
      signal: AbortSignal.timeout(CARD_WAIT),
      cf: { cacheTtlByStatus: { "200-299": 60 }, cacheEverything: true },
    });
    if (!answer.ok) return page;
    const { tournament } = await answer.json();
    return withCard(await page, cupCard(tournament), new URL(request.url));
  } catch {
    return page;
  }
}

const worker = {
  /**
   * @param {Request} request
   * @param {{ API_ORIGIN?: string, ASSETS: { fetch: typeof fetch } }} env
   */
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      const cup = cupAsked(request);
      return cup ? arenaWithCup(request, env, cup) : env.ASSETS.fetch(request);
    }

    if (!env.API_ORIGIN) {
      return new Response(
        JSON.stringify({ error: "Bookings are offline for a moment. Please try again shortly." }),
        { status: 503, headers: JSON_HEADERS },
      );
    }
    const target = new URL(url.pathname + url.search, env.API_ORIGIN);
    try {
      return await fetch(new Request(target, request));
    } catch {
      return new Response(
        JSON.stringify({ error: "We couldn't reach the booking server. Please try again." }),
        { status: 502, headers: JSON_HEADERS },
      );
    }
  },

  /**
   * @param {unknown} controller
   * @param {{ API_ORIGIN?: string }} env
   * @param {{ waitUntil(promise: Promise<unknown>): void }} ctx
   */
  scheduled(controller, env, ctx) {
    if (!env.API_ORIGIN) return;
    const ping = fetch(new URL("/api/health", env.API_ORIGIN))
      .then((response) => response.body?.cancel())
      .catch(() => {});
    ctx.waitUntil(ping);
  },
};

export default worker;
