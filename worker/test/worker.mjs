import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.ts";

const env = { API_KEY: "test-only" };
const resolve = (url, key = env.API_KEY) =>
  worker.fetch(
    new Request("https://worker.test/resolve", {
      method: "POST",
      headers: { authorization: "Bearer " + key },
      body: JSON.stringify({ url }),
    }),
    env,
  );

test("requires a separate secret and rejects arbitrary hosts", async () => {
  assert.equal(
    (await resolve("https://x.com/u/status/1", "wrong")).status,
    401,
  );
  assert.equal(
    (await resolve("https://x.com.evil.example/u/status/1")).status,
    400,
  );
});

test("X returns the best MP4 of the first item without credentials", async (t) => {
  const url = "https://video.twimg.com/a.mp4";
  t.mock.method(globalThis, "fetch", async (endpoint, options) => {
    assert.equal(new URL(endpoint).hostname, "cdn.syndication.twimg.com");
    assert.equal(options.redirect, "manual");
    assert.equal(new Headers(options.headers).has("authorization"), false);
    return Response.json({
      mediaDetails: [
        {
          type: "video",
          video_info: {
            variants: [
              {
                content_type: "video/mp4",
                bitrate: 1,
                url: "https://video.twimg.com/b.mp4",
              },
              { content_type: "video/mp4", bitrate: 2, url },
            ],
          },
        },
      ],
    });
  });
  for (const host of ["twitter.com", "x.com"])
    assert.deepEqual(
      await (await resolve("https://" + host + "/a/status/42?s=1")).json(),
      {
        status: "ready",
        mediaURL: url,
        filename: "x-42.mp4",
        mimeType: "video/mp4",
        jobID: null,
        errorMessage: null,
      },
    );
});

test("Instagram selects the first carousel item and never substitutes a poster for a Reel", async (t) => {
  const url = "https://scontent.cdninstagram.com/a.mp4?sig=example";
  const first = {
    is_video: true,
    video_url: url,
    display_url: "https://scontent.cdninstagram.com/a.jpg",
  };
  const post = {
    shortcode: "abc",
    edge_sidecar_to_children: { edges: [{ node: first }, { node: {} }] },
  };
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        JSON.stringify({
          contextJSON: JSON.stringify({ gql_data: { shortcode_media: post } }),
        }),
      ),
  );
  const read = async () =>
    (await resolve("https://www.instagram.com/reel/abc/?igsh=a")).json();
  assert.equal((await read()).mediaURL, url);
  delete first.video_url;
  assert.equal((await read()).status, "failed");
  first.is_video = false;
  assert.equal((await read()).mediaURL, first.display_url);
  first.display_url = "https://cdninstagram.com.evil.example/a.jpg";
  assert.equal((await read()).status, "failed");
});

test("redirects, HTTP errors and oversized requests fail closed", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.redirect("https://example.com/"),
  );
  const url = "https://x.com/u/status/1";
  assert.equal((await (await resolve(url)).json()).status, "failed");
  mock.mock.mockImplementation(
    async () => new Response("private error", { status: 403 }),
  );
  const result = await (await resolve(url)).json();
  assert.equal(result.status, "failed");
  assert.equal(result.mediaURL, null);
  assert.equal(JSON.stringify(result).includes("private error"), false);
  assert.equal((await resolve(url + "?" + "a".repeat(8192))).status, 413);
  assert.equal(mock.mock.callCount(), 3);
  assert.equal(
    (await worker.fetch(new Request("https://worker.test/health"), {})).status,
    503,
  );
  assert.equal(
    (await worker.fetch(new Request("https://worker.test/proxy"), env)).status,
    404,
  );
});

test("X photo and animated GIF preserve first media and actual container", async (t) => {
  const photo = {
    type: "photo",
    media_url_https: "https://pbs.twimg.com/media/photo.jpg",
  };
  const gif = {
    type: "animated_gif",
    video_info: {
      variants: [
        {
          content_type: "video/mp4",
          url: "https://video.twimg.com/animation.mp4",
        },
      ],
    },
  };
  const mediaDetails = [photo, gif];
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ mediaDetails }),
  );
  const read = async () =>
    (await resolve("https://x.com/u/status/2/photo/1")).json();
  assert.equal((await read()).mimeType, "image/jpeg");
  mediaDetails.reverse();
  assert.equal((await read()).mimeType, "video/mp4");
});

test("an unavailable Reel stays unavailable even if a poster exists", async (t) => {
  const post = {
    shortcode: "xyz",
    is_video: true,
    display_url: "https://scontent.cdninstagram.com/a.jpg",
  };
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        JSON.stringify({
          contextJSON: JSON.stringify({ gql_data: { shortcode_media: post } }),
        }),
      ),
  );
  const read = async () =>
    (await resolve("https://instagram.com/reel/xyz/")).json();
  assert.equal((await read()).status, "failed");
  post.video_url = "https://scontent.cdninstagram.com/a.mp4";
  assert.equal((await read()).mediaURL, post.video_url);
});

test("X 403 retries only the numeric ID with FxTwitter", async (t) => {
  const url = "https://video.twimg.com/a.mp4";
  t.mock.method(globalThis, "fetch", async (endpoint, options) => {
    if (endpoint.startsWith("https://cdn.syndication.twimg.com/"))
      return new Response(null, {status:403});
    assert.equal(endpoint, "https://api.fxtwitter.com/status/42");
    assert.equal(options.redirect,"manual");
    assert.equal(new Headers(options.headers).has("authorization"),false);
    return Response.json({tweet:{id:"42",media:{all:[{url,type:"video"}]}}});
  });
  const result = await resolve("https://twitter.com/a/status/42?ignored=1");
  assert.equal((await result.json()).mediaURL,url);
});
