import { Request, Response } from "express";
import appPromise from '../server';

export default async function handler(req: Request, res: Response) {
  try {
    const app = await appPromise;
    return app(req, res);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "A server error occurred during initialization";
    console.error("Vercel Serverless Function Error:", err);
    if (!res.headersSent) {
      return res.status(500).json({ error: message });
    }
  }
}
