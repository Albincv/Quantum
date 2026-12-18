// Cloudflare Worker for the site. The pages are plain files in out/, served
// by Cloudflare straight from its cache; only /api/* reaches this script
// (see run_worker_first in wrangler.jsonc), and it forwards each call
// unchanged to the API on Render, whose address is the API_ORIGIN variable
// set in the Worker's settings. The browser only ever talks to the site's
// own domain, as it does locally.

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };

const worker = {
  /**
   * @param {Request} request
   * @param {{ API_ORIGIN?: string, ASSETS: { fetch: typeof fetch } }} env
   */
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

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
};

export default worker;
