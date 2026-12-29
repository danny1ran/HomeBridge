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
