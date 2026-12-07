import type { Request, Response } from "express";
import appPromise from "../server";

export default async function handler(req: Request, res: Response) {
  try {
    const rawMatched =
      (req.headers["x-matched-path"] as string) ||
      (req.headers["x-vercel-matched-path"] as string) ||
      (req.headers["x-forwarded-uri"] as string) ||
      (req.headers["x-original-uri"] as string);

    if (
      rawMatched &&
      rawMatched.startsWith("/api") &&
      (!req.url || req.url === "/api" || req.url === "/api/")
    ) {
      const origUrl = req.url || "";
      const qIdx = origUrl.indexOf("?");
      const query = qIdx !== -1 ? origUrl.substring(qIdx) : "";
      const matchedPath = rawMatched.split("?")[0];
      req.url =
        matchedPath +
        (query ||
          (rawMatched.includes("?")
            ? rawMatched.substring(rawMatched.indexOf("?"))
            : ""));
    }

    const app = await appPromise;
    await new Promise<void>((resolve) => {
      const done = () => {
        res.removeListener("finish", done);
        res.removeListener("close", done);
        resolve();
      };
      res.on("finish", done);
      res.on("close", done);
      app(req, res);
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "A server error occurred during initialization";
    console.error("Vercel Serverless Function Error:", err);
    if (!res.headersSent) {
      res.setHeader("Content-Type", "application/json");
      res.statusCode = 500;
      res.end(JSON.stringify({ error: message }));
    }
  }
}
