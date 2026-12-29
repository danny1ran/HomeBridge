import { useState } from "react";
import { ArrowUpRight, Plus } from "lucide-react";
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
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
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
    <details className="owner-ratings private-ads">
      <summary>
        My private rent comparisons{list.length ? " (" + list.length + ")" : ""}
      </summary>
      <div className="compare-ads">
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
          Saved in this browser only. Update prices manually. Matching ads do
          not verify ownership.
        </small>
      </div>
    </details>
  );
}
