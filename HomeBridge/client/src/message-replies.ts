import { demoProperties } from "../../shared/demo";

type Reply = { text: string; links?: { to: string; label: string }[] };

export const contacts = {
  guide: { name: "RabbitNest guide", role: "Rental assistant", initials: "RN", greeting: "Hi! I can help you find a rental or show you how to book a viewing." },
  alex: { name: "Alex Morgan", role: "Sample landlord · North York", initials: "AM", greeting: "Hi, I’m Alex. Ask me about the North York study nook or a virtual walkthrough." },
  jamie: { name: "Jamie Chen", role: "Sample student · Hamilton", initials: "JC", greeting: "Hi! I’m comparing rentals near McMaster. Ask me about sharing or viewing a place." },
};
export type ContactId = keyof typeof contacts;
export const prompts: Record<ContactId, string[]> = {
  guide: ["Find a home under $1,200", "How do I book a viewing?"],
  alex: ["Can I tour the room online?", "Are utilities included?"],
  jamie: ["What’s your budget?", "Would you share a place?"],
};
const listingLink = (index: number, label: string) => ({
  to: "/properties/" + demoProperties[index].id,
  label,
});
export function scriptedReply(contact: ContactId, message: string): Reply {
  const query = message.toLowerCase();
  if (/view|book|tour|visit/.test(query)) {
    if (contact === "alex") return { text: "Yes. Choose Virtual in the viewing panel. I can show you the room, kitchen, and laundry area.", links: [listingLink(0, "See Alex’s rental")] };
    if (contact === "jamie") return { text: "I’d start with a video walkthrough and ask to see the shared kitchen and the actual bedroom.", links: [listingLink(3, "See the Hamilton shared home")] };
    return { text: "Open a rental, choose Book a viewing, then select Virtual or In person and pick a time in your time zone.", links: [listingLink(0, "Try a viewing on this listing")] };
  }
  if (contact === "alex") {
    if (/utilit|wifi|internet|heat|water/.test(query)) return { text: "This sample listing includes utilities and Wi-Fi. Ask which services are included in the written lease before signing.", links: [listingLink(0, "Check the listing amenities")] };
    return { text: "The study nook is a furnished private room near York University, listed at $1,100 per month.", links: [listingLink(0, "See the study nook")] };
  }
  if (contact === "jamie") {
    if (/shar|roommate/.test(query)) return { text: "I’d consider sharing if there’s a quiet place to study and we agree on cleaning and guests before moving in." };
    return { text: "I’m aiming for under $1,000 per month near McMaster. I’d also check what utilities cost.", links: [listingLink(3, "View a $750 Hamilton room")] };
  }
  if (/budget|under|rent|home|room|\$/.test(query)) {
    const amount = query.match(/(?:\$|under\s+|budget\s+(?:of\s+)?)([\d,]+)/)?.[1];
    const budget = amount ? Number(amount.replaceAll(",", "")) : 1200;
    const matches = demoProperties.filter((home) => home.monthly_rent <= budget).slice(0, 3);
    if (!matches.length) return { text: "There are no sample rentals at that budget. Try a higher amount or browse all rentals.", links: [{ to: "/browse", label: "Browse rentals" }] };
    return {
      text: "Here are a few sample rentals within that monthly budget:",
      links: matches.map(home => ({ to: "/properties/" + home.id, label: home.title + " · $" + home.monthly_rent.toLocaleString("en-CA") + " CAD / mo" })),
    };
  }
  return { text: "I can help with a budget search or walk you through booking. Try one of the suggestions below." };
}
