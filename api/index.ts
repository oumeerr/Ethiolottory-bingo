import type { Request, Response } from "express";
import appPromise from "../server";

export default async function handler(req: Request, res: Response) {
  try {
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
      return res.status(500).json({ error: message });
    }
  }
}
