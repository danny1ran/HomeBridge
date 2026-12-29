// Vercel runs the compiled Express app at the same origin as the Vite site.
import { createApp } from "../build/server/src/app.js";
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error("Missing public Supabase configuration");
const app = createApp({ url, key, origins: [] });
app.set("trust proxy", 1);
export default app;
