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
    if (supabase) {
      const { error: stakeErr } = await supabase
        .from("current_stakes")
        .delete()
        .neq('card_id', 999999);

      if (stakeErr) throw stakeErr;
    }

    res.status(200).json({ success: true });
  } catch (error: unknown) {
    console.error("Clear stakes error:", error);
    const msg = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: msg });
  }
}
