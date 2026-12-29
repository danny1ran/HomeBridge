export type Entry = {
  url: string;
  rent: number;
  checked: string;
  previous?: number;
};

export function adLink(raw: string) {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" || u.username || u.password || u.port)
      return null;
    const fb = u.pathname.match(/^\/marketplace\/item\/(\d+)\/?$/);
    if (fb && /^(www\.|m\.)?facebook\.com$/.test(u.hostname))
      return {
        site: "Facebook Marketplace",
        url: "https://www.facebook.com/marketplace/item/" + fb[1] + "/",
      };
    if (
      /^(www\.)?kijiji\.ca$/.test(u.hostname) &&
      /^\/v-[^/]+\/(?:[^/]+\/)*\d+\/?$/.test(u.pathname)
    )
      return {
        site: "Kijiji",
        url: "https://www.kijiji.ca" + u.pathname.replace(/\/$/, ""),
      };
  } catch {
    return null;
  }
  return null;
}

export function recordRent(list: Entry[], url: string, rent: number): Entry[] {
  const old = list.find((item) => item.url === url);
  const previous = old?.rent === rent ? old.previous : old?.rent;
  return [
    { url, rent, previous, checked: new Date().toISOString() },
    ...list.filter((item) => item.url !== url),
  ];
}
