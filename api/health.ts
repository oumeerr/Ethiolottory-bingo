import type { Request, Response } from 'express';

export default function handler(req: Request, res: Response) {
  res.status(200).json({ status: "ok", service: "Ethiolottory-bingo-serverless" });
}
