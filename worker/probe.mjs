// Report only case labels and transport evidence. Never print CDN URLs.
import worker from "./src/index.ts";
const cases = {
  "x-gif2": "https://x.com/GrimboGrim/status/1839019491835129889",
  "ig-reel4": "https://www.instagram.com/reel/CDg_6Y1pxWu/",
  "x-multiple": "https://x.com/oshtru/status/1577855540407197696",
  "x-animation": "https://x.com/BAKKOOONN/status/1696256659889565950",
  "ig-reel2": "https://www.instagram.com/reel/CWqAgUZgCku/",
  "ig-reel3": "https://www.instagram.com/reel/CDUMkliABpa/",
  "x-video": "https://x.com/BrooklynNets/status/1349794411333394432",
  "twitter-video":
    "https://twitter.com/BrooklynNets/status/1349794411333394432",
  "x-gif": "https://twitter.com/giphz/status/657991469417025536",
  "ig-reel": "https://www.instagram.com/reel/Chunk8-jurw/",
  "ig-video": "https://www.instagram.com/p/aye83DjauH/",
  "ig-carousel": "https://www.instagram.com/p/BQ0eAlwhDrw/",
};
const base = process.env.PROBE_BASE;
const key = base ? process.env.PROBE_KEY : "local-test";
if (
  base &&
  (!key ||
    (!base.startsWith("https://") && !base.startsWith("http://127.0.0.1:")))
)
  throw Error("Provide a protected endpoint and its own key");
for (const [label, url] of Object.entries(cases)) {
  const start = Date.now();
  try {
    const req = new Request((base || "https://test.invalid") + "/resolve", {
      method: "POST",
      headers: {
        authorization: "Bearer " + key,
        "content-type": "application/json",
      },
      body: JSON.stringify({ url }),
      redirect: "error",
      signal: AbortSignal.timeout(35000),
    });
    const response = base
      ? await fetch(req)
      : await worker.fetch(req, { API_KEY: key });
    const result = await response.json();
    console.log(
      label,
      response.status,
      result.status,
      Date.now() - start,
      "ms",
    );
    if (!result.mediaURL) continue;
    const media = new URL(result.mediaURL);
    if (
      media.protocol !== "https:" ||
      !/\.(?:twimg|cdninstagram|fbcdn)\.(?:com|net)$/.test(media.hostname)
    )
      continue;
    const file = await fetch(media, {
      headers: { Range: "bytes=0-63" },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    const reader = file.body.getReader();
    let value = Buffer.alloc(0);
    while (value.length < 12) {
      const chunk = await reader.read();
      if (chunk.done) break;
      value = Buffer.concat([value, chunk.value]);
    }
    await reader.cancel();
    console.log(
      label,
      file.status,
      file.headers.get("content-type"),
      file.headers.get("content-range"),
      value.toString("ascii", 4, 8) === "ftyp" ? "ISO-BMFF" : "other",
    );
  } catch {
    console.log(label, "transport or decoding failure");
  }
}
