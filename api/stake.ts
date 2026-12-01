import type { Request, Response } from 'express';
import { createClient, SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

let supabase: SupabaseClient | null = null;
if (supabaseUrl.startsWith("http") && supabaseServiceKey && supabaseServiceKey !== "your_supabase_service_role_key") {
  supabase = createClient(supabaseUrl, supabaseServiceKey);
}

export default async function handler(req: Request, res: Response) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { cardId, userId, newMain, newBonus, gamesPlayed } = req.body;

    let numericUserId = Number(userId);
    if (isNaN(numericUserId)) {
      numericUserId = Math.floor(Math.random() * 100000) + 200000;
    }

    if (supabase) {
      await supabase.from("profiles").upsert(
        {
          telegram_id: numericUserId,
          username: "WebPlayer_" + numericUserId,
          balance: newMain,
          bonus_balance: newBonus,
          games_played: gamesPlayed,
        },
        { onConflict: "telegram_id" }
      );

      const { error: stakeErr } = await supabase
        .from("current_stakes")
        .insert({ card_id: cardId, user_id: numericUserId });

      if (stakeErr) throw stakeErr;
    }

    res.status(200).json({ success: true, userId: numericUserId });
  } catch (error: unknown) {
    console.error("Stake logic error:", error);
    const msg = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: msg });
  }
}
