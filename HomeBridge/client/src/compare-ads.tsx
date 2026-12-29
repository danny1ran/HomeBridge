import { useState } from "react";
import { ArrowUpRight, Link2, Plus } from "lucide-react";
import { adLink, recordRent, type Entry } from "./crossposts";
import { money } from "./lib";
import type { Property } from "../../shared/types";
import "./compare.css";

export function CompareAds({
  home,
  storageKey,
}: {
  home: Property;
  storageKey: string;
}) {
  const [list, setList] = useState<Entry[]>(() => {
    try {
      const data = JSON.parse(localStorage.getItem(storageKey) || "[]");
      return Array.isArray(data)
        ? data.filter(
            (e) =>
              e &&
              typeof e.url === "string" &&
              adLink(e.url)?.url === e.url &&
              Number.isFinite(e.rent) &&
              typeof e.checked === "string",
          )
        : [];
    } catch {
      return [];
    }
  });
  const [query, setQuery] = useState(
    [home.room_type, home.university || home.city].join(" "),
  );
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const keywords = query.trim() || home.city;
  const slug = keywords
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  function save(next: Entry[], notice: string) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      setError(
        "Could not save your changes. Check browser storage permissions.",
      );
      return;
    }
    setList(next);
    setEditing(null);
    setError("");
    setStatus(notice);
  }
  function edit(url: string | null) {
    setEditing(url);
    setStatus("");
    setError("");
  }
  return (
    <section
      className="owner-ratings compare-ads"
      aria-labelledby="compare-heading"
    >
      <div className="owner-rating-heading">
        <span className="owner-avatar">
          <Link2 size={20} />
        </span>
        <div>
          <p className="eyebrow">RENT COMPARISON</p>
          <h3 id="compare-heading">Find this home on other sites</h3>
        </div>
      </div>
      <p>
        Search for similar ads, then compare photos and addresses before saving
        a match.
      </p>
      <label>
        Search keywords
        <input
          type="search"
          value={query}
          maxLength={140}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="ad-actions">
        <a
          href={
            "https://www.kijiji.ca/b-canada/" + (slug || "rental") + "/k0l0"
          }
          target="_blank"
          rel="noopener noreferrer"
        >
          Kijiji <ArrowUpRight size={16} />
        </a>
        <a
          href={
            "https://www.facebook.com/marketplace/search/?query=" +
            encodeURIComponent(keywords)
          }
          target="_blank"
          rel="noopener noreferrer"
        >
          Facebook Marketplace <ArrowUpRight size={16} />
        </a>
      </div>
      <div className="ad-row">
        <strong>RabbitNest</strong>
        <strong>{money(home.monthly_rent)} CAD / month</strong>
      </div>
      {list.map((item) => {
        const delta = item.rent - home.monthly_rent;
        const site = adLink(item.url)!.site;
        return (
          <div className="ad-row" key={item.url}>
            <a href={item.url} target="_blank" rel="noopener noreferrer">
              {site} <ArrowUpRight size={14} />
            </a>
            <strong>
              {money(item.rent)} ·{" "}
              {delta
                ? money(Math.abs(delta)) + (delta > 0 ? " more" : " less")
                : "Same rent"}
            </strong>
            <small>
              Checked {new Date(item.checked).toLocaleDateString("en-CA")}
              {Number.isFinite(item.previous)
                ? " · Previously " + money(item.previous!)
                : ""}
            </small>
            {editing === null && (
              <div className="ad-actions">
                <button type="button" onClick={() => edit(item.url)}>
                  Update rent
                </button>
                <button
                  type="button"
                  onClick={() =>
                    save(
                      list.filter((x) => x.url !== item.url),
                      "Ad removed.",
                    )
                  }
                >
                  Remove
                </button>
              </div>
            )}
          </div>
        );
      })}
      {editing === null ? (
        <button type="button" className="button" onClick={() => edit("")}>
          <Plus size={16} /> Track an ad
        </button>
      ) : (
        <form
          key={editing}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const ad = adLink(editing || String(data.get("link")));
            if (!ad) {
              setError(
                "Paste a direct Kijiji ad or Facebook Marketplace item link. Open shared links first and copy the address from your browser.",
              );
              return;
            }
            save(
              recordRent(list, ad.url, Number(data.get("rent"))),
              ad.site + " rent saved.",
            );
          }}
        >
          {editing ? (
            <strong>Update {adLink(editing)?.site} rent</strong>
          ) : (
            <label>
              Ad link
              <input
                name="link"
                type="url"
                required
                maxLength={2048}
                placeholder="https://…"
              />
            </label>
          )}
          <label>
            Monthly rent (CAD)
            <input
              name="rent"
              type="number"
              min="1"
              max="50000"
              required
              defaultValue={list.find((x) => x.url === editing)?.rent}
            />
          </label>
          <div className="ad-actions">
            <button className="button">Save rent</button>
            <button type="button" onClick={() => edit(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {status && <small role="status">{status}</small>}
      <small>
        Saved in this browser only. Update prices manually. Matching ads do not
        verify ownership.
      </small>
    </section>
  );
}
