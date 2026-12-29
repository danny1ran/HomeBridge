import { ArrowUpRight, Layers } from "lucide-react";
import { adLink } from "../../shared/ad-links";
import type { Property } from "../../shared/types";
import { money } from "./lib";
import "./compare.css";
export function OwnerAds({ home }: { home: Property }) {
  const sample =
    home.id === "b1dccf95-1aa5-4dce-a39d-ba2d1b849b27" &&
    home.title.startsWith("TEST ONLY");
  const links = [home.kijiji_url, home.marketplace_url].flatMap((value) => {
    const ad = value && adLink(value);
    return ad ? [ad] : [];
  });
  if (!links.length && !sample) return null;
  const demo = sample && !links.length;
  const sources = demo
    ? [
        { site: "Kijiji", url: "https://www.kijiji.ca/" },
        { site: "Facebook Marketplace", url: "https://www.facebook.com/marketplace/" },
      ]
    : links;
  return (
    <section
      id="same-listing"
      className="owner-ratings compare-ads owner-ads"
      aria-labelledby="owner-ads-heading"
    >
      <div className="owner-rating-heading">
        <span className="owner-avatar">
          <Layers size={20} />
        </span>
        <div>
          <p className="eyebrow">
            {demo ? "DEMO · SIMULATED PRICES" : "LINKED BY THE LANDLORD"}
          </p>
          <h3 id="owner-ads-heading">Same listing on other sites</h3>
        </div>
      </div>
      <p>
        {demo
          ? "Prices are simulated. This test room has no external ads, so the links open each marketplace’s homepage."
          : "The landlord supplied these links. RabbitNest has not independently verified the seller."}
      </p>
      <div className="ad-row">
        <strong>RabbitNest</strong>
        <strong>{money(home.monthly_rent)} CAD / month</strong>
      </div>
      {sources.map(({ site, url }, i) => {
        const data = demo
          ? (i ? [975, 950] : [925, 995]).map((rent) => ({
              rent,
              observed_at: "",
            }))
          : (home.ad_prices ?? []).filter((x) => x.url === url);
        const current = data[0],
          prior = data.find((x) => x.rent !== current?.rent);
        return (
          <div key={site} className="ad-row">
            <a href={url} target="_blank" rel="noopener noreferrer">
              {site}
              <ArrowUpRight aria-hidden="true" size={15} />
            </a>
            {current ? (
              <strong>{money(current.rent)} / month</strong>
            ) : (
              <small>No price data yet</small>
            )}
            {current && (
              <small>
                {prior && (
                  <b>
                    {prior.rent > current.rent ? "↓ Down " : "↑ Up "}
                    {money(Math.abs(prior.rent - current.rent))} from{" "}
                    {money(prior.rent)} ·{" "}
                  </b>
                )}
                {current.rent === home.monthly_rent
                  ? "Same as RabbitNest"
                  : money(Math.abs(current.rent - home.monthly_rent)) +
                    (current.rent > home.monthly_rent
                      ? " above RabbitNest"
                      : " below RabbitNest")}
                {!demo &&
                  " · Last observed " +
                    new Date(current.observed_at).toLocaleDateString("en-CA")}
              </small>
            )}
          </div>
        );
      })}
    </section>
  );
}
