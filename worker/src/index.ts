import * as instagram from "./instagram.ts";
import * as twitter from "./twitter.ts";
const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

async function readLimited(body: Request | Response, limit: number) {
  const reader = body.body?.getReader();
  if (!reader) throw Error();
  const decoder = new TextDecoder();
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    limit -= value.length;
    if (limit < 0) {
      void reader.cancel();
      throw new RangeError();
    }
    text += decoder.decode(value, { stream: true });
  }
}

export default {
  async fetch(request: Request, env: { API_KEY?: string }) {
    const path = new URL(request.url).pathname;
    if (request.method === "GET" && path === "/health")
      return env.API_KEY
        ? json({ status: "ok" })
        : json({ status: "starting" }, 503);
    if (request.method !== "POST" || path !== "/resolve")
      return json({ error: "Not found" }, 404);
    if (
      !env.API_KEY ||
      request.headers.get("authorization") !== "Bearer " + env.API_KEY
    )
      return json({ error: "Unauthorized" }, 401);

    let url: URL;
    try {
      url = new URL(JSON.parse(await readLimited(request, 8192)).url);
      if (url.protocol !== "https:" || url.port || url.username || url.password)
        throw Error();
    } catch (error) {
      return json(
        { error: "Invalid request" },
        error instanceof RangeError ? 413 : 400,
      );
    }
    const host = url.hostname.replace(/^(www|mobile)\./, "");
    const x =
      ["x.com", "twitter.com"].includes(host) &&
      url.pathname.match(
        /^\/(?:\w+|i\/web)\/status\/(\d{1,20})(?:\/(?:photo|video)\/\d+)?\/?$/,
      )?.[1];
    const ig =
      host === "instagram.com" &&
      url.pathname.match(/^\/(?:p|reels?|tv)\/([\w-]{1,32})\/?$/)?.[1];
    if (!x && !ig) return json({ error: "Unsupported link" }, 400);
    try {
      const id = x || ig || "";
      let upstream = await fetch(
        x ? twitter.endpoint(id) : instagram.endpoint(id),
        {
          headers: {
            "User-Agent": "GifDL/0.1",
            Accept: x ? "application/json" : "text/html",
          },
          redirect: "manual",
          signal: AbortSignal.timeout(6000),
        },
      );
      const useFx = x && upstream.status === 403;
      if (useFx) {
        await upstream.body?.cancel();
        upstream = await fetch("https://api.fxtwitter.com/status/" + id, {
          headers: { "User-Agent": "GifDL/0.1", Accept: "application/json" },
          redirect: "manual",
          signal: AbortSignal.timeout(6000),
        });
      }
      if (!upstream.ok) throw Error();
      const text = await readLimited(upstream, 1024 * 1024);
      const media = new URL(
        (useFx ? twitter.extractFx(text,id) : x ? twitter.extract(text) : instagram.extract(text, id)) ?? "",
      );
      if (
        media.protocol !== "https:" ||
        media.username ||
        media.password ||
        media.port ||
        (x
          ? !["pbs.twimg.com", "video.twimg.com"].includes(media.hostname)
          : !media.hostname.endsWith(".cdninstagram.com"))
      )
        throw Error();
      const ext = media.pathname
        .match(/\.(mp4|jpg|jpeg|png|gif)$/i)?.[1]
        .toLowerCase();
      if (!ext) throw Error();
      return json({
        status: "ready",
        mediaURL: media.href,
        filename: (x ? "x-" : "instagram-") + id + "." + ext,
        mimeType:
          ext === "mp4"
            ? "video/mp4"
            : "image/" + (ext === "jpg" ? "jpeg" : ext),
        jobID: null,
        errorMessage: null,
      });
    } catch {
      // Upstream errors can contain signed URLs. Never echo or log them.
      return json({
        status: "failed",
        mediaURL: null,
        filename: null,
        mimeType: null,
        jobID: null,
        errorMessage: "Public media unavailable",
      });
    }
  },
};
