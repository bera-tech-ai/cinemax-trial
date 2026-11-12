import type { Express, Request, Response } from "express";

const MEDIA_USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36";
const PLAYER_REFERER = "https://123movienow.cc/";
const ALLOWED_HOST = /(^|\.)hakunaymatata\.com$/i;

function setCors(res: Response): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Range, Origin, Accept, Content-Type");
  res.setHeader("Access-Control-Expose-Headers", "Accept-Ranges, Content-Length, Content-Range, Content-Type");
}

async function pipeBody(response: globalThis.Response, res: Response): Promise<void> {
  if (!response.body) {
    res.end();
    return;
  }
  const reader = response.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!res.write(Buffer.from(value))) await new Promise<void>((resolve) => res.once("drain", resolve));
    }
  } finally {
    reader.releaseLock();
    res.end();
  }
}

export function registerMediaProxy(app: Express): void {
  app.options("/api/media-proxy", (_req, res) => {
    setCors(res);
    res.status(204).end();
  });

  app.get("/api/media-proxy", async (req: Request, res: Response) => {
    setCors(res);
    const rawUrl = typeof req.query.url === "string" ? req.query.url : "";
    let target: URL;
    try {
      target = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: "Invalid media URL." });
      return;
    }
    if (!/^https?:$/.test(target.protocol) || !ALLOWED_HOST.test(target.hostname)) {
      res.status(403).json({ error: "Media host is not allowed." });
      return;
    }

    const headers: Record<string, string> = {
      Accept: "*/*",
      "Accept-Language": "en-GB,en-US;q=0.9,en;q=0.8",
      Referer: PLAYER_REFERER,
      Origin: "https://123movienow.cc",
      "User-Agent": MEDIA_USER_AGENT,
    };
    if (typeof req.headers.range === "string") headers.Range = req.headers.range;
    if (typeof req.headers["if-range"] === "string") headers["If-Range"] = req.headers["if-range"];

    try {
      const upstream = await fetch(target, { headers, redirect: "follow" });
      res.status(upstream.status);
      for (const name of ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
        const value = upstream.headers.get(name);
        if (value) res.setHeader(name, value);
      }
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      await pipeBody(upstream, res);
    } catch (error) {
      if (!res.headersSent) res.status(502).json({ error: error instanceof Error ? error.message : "Media proxy failed." });
      else res.end();
    }
  });
}
