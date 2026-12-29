import { createClient } from "@supabase/supabase-js";
import { syncAds } from "../build/server/src/ad-feed.js";
export default async function monitor(req, res) {
  const {
    CRON_SECRET,
    OWNER_AD_FEED_URL,
    OWNER_AD_FEED_TOKEN,
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
  } = process.env;
  res.setHeader("Cache-Control", "no-store");
  if (!OWNER_AD_FEED_URL) return res.status(200).json({ status: "no_feed" });
  if (!CRON_SECRET || req.headers.authorization !== "Bearer " + CRON_SECRET)
    return res.status(401).end();
  try {
    const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const count = await syncAds(
      OWNER_AD_FEED_URL,
      OWNER_AD_FEED_TOKEN,
      async (rows) => {
        const { error, count } = await db
          .from("ad_prices")
          .upsert(rows, { ignoreDuplicates: true, count: "exact" });
        if (error) throw error;
        return count ?? 0;
      },
    );
    return res.status(200).json({ inserted: count });
  } catch {
    return res.status(502).json({ error: "Price sync failed" });
  }
}
