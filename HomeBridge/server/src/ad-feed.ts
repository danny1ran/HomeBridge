import { z } from "zod";
import { adLink } from "../../shared/ad-links.js";
const feed = z
  .array(
    z.object({
      property_id: z.string().uuid(),
      url: z.string().max(1500),
      monthly_cad: z.number().int().min(1).max(50000),
      observed_at: z.string().datetime({ offset: true }),
    }),
  )
  .max(1000);
export async function syncAds(
  source: string,
  token: string | undefined,
  write: (
    rows: {
      property_id: string;
      url: string;
      rent: number;
      observed_at: string;
    }[],
  ) => Promise<number>,
  request = fetch,
) {
  const url = new URL(source);
  if (url.protocol !== "https:" || url.username || url.password)
    throw new Error("Expected HTTPS feed");
  const res = await request(url, {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: token ? { Authorization: "Bearer " + token } : {},
  });
  if (!res.ok) throw new Error("Feed unavailable");
  const items = feed.parse(await res.json());
  const rows = items.flatMap((x) => {
    const ad = adLink(x.url);
    return ad
      ? [
          {
            property_id: x.property_id,
            url: ad.url,
            rent: x.monthly_cad,
            observed_at: x.observed_at,
          },
        ]
      : [];
  });
  return rows.length ? write(rows) : 0;
}
