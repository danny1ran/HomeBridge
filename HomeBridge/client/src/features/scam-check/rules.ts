// Scam check rule engine. Pure TypeScript with no browser APIs, so it runs in
// tests and on the student's device. It gives guidance, not verification:
// no result here can say a listing or landlord is safe or real.
import { demoProperties } from "../../../../shared/demo";
import type { Property } from "../../../../shared/types";

export type Weight = "high" | "medium" | "low";

export interface Source {
  label: string;
  url: string;
}

export interface FlagInfo {
  id: string;
  label: string;
  weight: Weight;
  /** Why it matters, in one or two short sentences. */
  why: string;
  /** Signs to look for, for the guide. */
  signs: string;
  /** What to do next. */
  next: string;
  source: Source;
  /** "auto" flags can be found from what the student enters; "check" flags need the student to look. */
  detect: "auto" | "check";
}

// Official sources only. Each URL was opened and checked on 25 November 2026.
/** The date every source below was opened and checked, for the "checked" line on screen. */
export const SOURCES_CHECKED = "2026-11-25";

export const SOURCES = {
  competitionBureau: {
    label: "Competition Bureau Canada: Rental scams",
    url: "https://www.canada.ca/en/competition-bureau/news/2018/08/rental-scam-no-room-for-error.html",
  },
  mcmaster: {
    label: "McMaster University: Off-campus housing guide",
    url: "https://studentsuccess.mcmaster.ca/your-guide-to-finding-off-campus-housing-at-mcmaster/",
  },
  rcmp: {
    label: "RCMP: Rental scams",
    url: "https://rcmp.ca/en/bc/safety-tips/frauds-and-scams/rental-scams",
  },
  ltbNewTenants: {
    label: "Landlord and Tenant Board: Information for new tenants",
    url: "https://tribunalsontario.ca/documents/ltb/Brochures/Information%20for%20New%20Tenants.html",
  },
  ltbRta: {
    label: "Landlord and Tenant Board: Guide to the Residential Tenancies Act",
    url: "https://tribunalsontario.ca/documents/ltb/Brochures/A%20Guide%20to%20the%20Residential%20Tenancies%20Act.html",
  },
  cleo: {
    label: "CLEO (Steps to Justice): Paying rent",
    url: "https://www.cleo.on.ca/en/publications/paying-rent/all",
  },
  cafcMerchandise: {
    label: "Canadian Anti-Fraud Centre: Merchandise and rental scams",
    url: "https://antifraudcentre-centreantifraude.ca/scams-fraudes/merchandise-marchandises-eng.htm",
  },
  utm: {
    label: "University of Toronto Mississauga: Spotting housing scams",
    url: "https://www.utm.utoronto.ca/housing/off-campus-housing/spotting-housing-scams",
  },
  waterloo: {
    label: "University of Waterloo: Frauds and scams",
    url: "https://uwaterloo.ca/special-constable-service/campus-safety/frauds-and-scams",
  },
  ircc: {
    label: "IRCC: Recognize fraud by email, phone or internet",
    url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/protect-fraud/internet-email-telephone.html",
  },
} satisfies Record<string, Source>;

export const FLAGS: FlagInfo[] = [
  {
    id: "below_market_rent",
    label: "Rent is far below similar places",
    weight: "high",
    why: "Fake listings often use a low price to get many replies fast. If it seems too good to be true, it probably is.",
    signs:
      "Rent much lower than similar rooms nearby. Words like “too good to be true” or “below market”.",
    next: "Compare with other listings in the same area. Do not pay until you have seen the place and signed a lease.",
    source: SOURCES.competitionBureau,
    detect: "auto",
  },
  {
    id: "pay_before_viewing",
    label: "Money asked before a viewing",
    weight: "high",
    why: "A deposit, “holding fee” or “viewing fee” before you see the place is the most common student rental scam.",
    signs:
      "“Deposit to hold the room”, “booking fee”, “pay to view”, “send the deposit and I will mail the keys”.",
    next: "Do not pay. See the place first, in person or by a live video call, and sign a written lease.",
    source: SOURCES.mcmaster,
    detect: "auto",
  },
  {
    id: "untraceable_payment",
    label: "Wire, gift card, crypto or cash payment",
    weight: "high",
    why: "These payments are hard to trace. Once the money is sent, it is rarely returned.",
    signs:
      "Western Union, MoneyGram, wire transfer, gift cards, Bitcoin or other crypto, cash only, money sent abroad.",
    next: "Never pay rent this way. Use a traceable method only after the viewing and the lease, and ask for a receipt.",
    source: SOURCES.rcmp,
    detect: "auto",
  },
  {
    id: "landlord_abroad",
    label: "Landlord is abroad and cannot meet",
    weight: "high",
    why: "Scammers often say they are away for work, mission or the military, so they cannot show the place.",
    signs:
      "“Out of the country”, “overseas”, “missionary”, “deployed”, “cannot meet in person”.",
    next: "Ask for a live viewing with someone who has the keys. If no one can show it, walk away.",
    source: SOURCES.competitionBureau,
    detect: "auto",
  },
  {
    id: "no_live_viewing",
    label: "No live viewing offered",
    weight: "high",
    why: "If you cannot see the place, it may not exist or may not belong to this person. Old photos and recorded videos are easy to copy.",
    signs:
      "“No viewings”, “photos only”, “video only”, excuses every time you ask to visit.",
    next: "Ask for an in-person visit, a trusted friend to visit, or a live video call where they show the unit number and today’s date.",
    source: SOURCES.mcmaster,
    detect: "auto",
  },
  {
    id: "keys_by_mail",
    label: "Keys sent by mail or courier after payment",
    weight: "high",
    why: "A promise to mail the keys after you pay means you never meet anyone. It is a common sign of a fake landlord.",
    signs:
      "“I will courier the keys”, “my agent will send the keys”, “keys by mail”.",
    next: "Get keys in person, at or after signing the lease. Do not pay for keys you have not received.",
    source: SOURCES.competitionBureau,
    detect: "auto",
  },
  {
    id: "pressure_urgency",
    label: "Pressure to decide or pay fast",
    weight: "medium",
    why: "Pressure stops you from checking the listing. Real landlords can wait a day for you to check.",
    signs:
      "“Many people interested”, “first come first served”, “pay today”, “within 24 hours”, “last chance”.",
    next: "Slow down. Take the time to check the address, the owner and the lease.",
    source: SOURCES.competitionBureau,
    detect: "auto",
  },
  {
    id: "personal_info_early",
    label: "Asks for SIN, passport or bank details early",
    weight: "high",
    why: "Some fake ads exist only to collect your identity or banking details.",
    signs:
      "Asks for your SIN, a passport or study permit copy, a void cheque, a bank login, or sends a link to an outside form.",
    next: "Do not share these before you have seen the place and know who the landlord is. Never share a bank login.",
    source: SOURCES.utm,
    detect: "auto",
  },
  {
    id: "photo_or_address_mismatch",
    label: "Photos or address do not match",
    weight: "high",
    why: "Fake listings copy photos from real ads or homes for sale, or hide the address until you pay.",
    signs:
      "Stock or “reference” photos, outside photos only, a realtor watermark on a private ad, “address after deposit”.",
    next: "Run a reverse image search on the photos. Check the address on a map and Street View.",
    source: SOURCES.cafcMerchandise,
    detect: "auto",
  },
  {
    id: "overpayment_refund",
    label: "Overpayment and “refund the difference”",
    weight: "high",
    why: "You are sent too much money and asked to return the extra. The first payment later bounces and you lose what you sent.",
    signs:
      "“Sent too much”, “refund the difference”, “my employer paid extra”.",
    next: "Never send money back. Wait for your bank to confirm the payment has fully cleared, and report it.",
    source: SOURCES.waterloo,
    detect: "auto",
  },
  {
    id: "no_written_lease",
    label: "No written lease",
    weight: "high",
    why: "Most Ontario tenancies must use the Standard Form of Lease. A deposit with nothing in writing is a red flag.",
    signs:
      "“No lease needed”, “verbal agreement”, “sign after you pay”, “we will do the lease later”.",
    next: "Ask for the Ontario Standard Form of Lease, signed by both of you, before paying.",
    source: SOURCES.ltbNewTenants,
    detect: "auto",
  },
  {
    id: "deposit_over_limit",
    label: "Deposit above the Ontario limit",
    weight: "high",
    why: "In Ontario a rent deposit can be no more than one month’s rent, used only for the last month. Several months up front as a rule is not allowed.",
    signs:
      "“2 months deposit”, “3 months upfront”, “international students must prepay the year”.",
    next: "You only have to pay the last month’s rent deposit and a refundable key deposit. Ask for the rules in writing.",
    source: SOURCES.ltbRta,
    detect: "auto",
  },
  {
    id: "damage_deposit",
    label: "Damage, security or pet deposit",
    weight: "medium",
    why: "In Ontario, damage and pet deposits are not allowed. Only a last month’s rent deposit and a refundable key deposit are.",
    signs:
      "“Damage deposit”, “security deposit”, “pet deposit”, “cleaning deposit”, “non-refundable deposit”.",
    next: "Ask what the money is for. You can say no to deposits the law does not allow.",
    source: SOURCES.cleo,
    detect: "auto",
  },
  {
    id: "key_deposit_high",
    label: "Key deposit is high or not refundable",
    weight: "medium",
    why: "A key deposit is allowed, but only up to the cost of a new key, and it must be returned when you give the keys back.",
    signs: "“Non-refundable key fee”, a key deposit of hundreds of dollars.",
    next: "Ask what a replacement key costs and get the refund promise in writing.",
    source: SOURCES.cleo,
    detect: "auto",
  },
  {
    id: "postdated_cheques_required",
    label: "Post-dated cheques required",
    weight: "low",
    why: "An Ontario landlord can ask for post-dated cheques or automatic payments, but cannot require them.",
    signs:
      "“Must provide 12 post-dated cheques”, “pre-authorized debit required”.",
    next: "You can offer another way to pay. This alone is not a scam sign, but watch for others.",
    source: SOURCES.ltbNewTenants,
    detect: "auto",
  },
  {
    id: "no_screening",
    label: "No interest in who you are",
    weight: "medium",
    why: "Real landlords usually ask about you. Someone who asks nothing but wants money fast is suspicious.",
    signs:
      "“No questions asked”, “no credit check needed”, “just send the deposit”.",
    next: "Ask why they do not need references. Look for other red flags.",
    source: SOURCES.rcmp,
    detect: "auto",
  },
  {
    id: "name_mismatch",
    label: "Payment goes to a different name",
    weight: "medium",
    why: "The person who takes your money should be the owner or a named manager on the lease.",
    signs:
      "Pay to a relative’s or “agent’s” account, a name that differs from the lease, refuses to show ID.",
    next: "Ask for photo ID and proof they can rent the place. The payee name must match the lease.",
    source: SOURCES.rcmp,
    detect: "auto",
  },
  {
    id: "off_platform",
    label: "Moves you to WhatsApp, Telegram or email",
    weight: "low",
    why: "Leaving the listing site removes its protections and makes the person harder to trace.",
    signs:
      "“Text me on WhatsApp”, “Telegram”, “email me directly”, listed only in social media groups.",
    next: "Keep messages on the listing site when you can, and save copies of everything.",
    source: SOURCES.mcmaster,
    detect: "auto",
  },
  {
    id: "official_impersonation",
    label: "Claims to be IRCC, police or government",
    weight: "high",
    why: "IRCC never asks for money in a personal account, never uses Gmail or Yahoo, and never threatens you.",
    signs:
      "“Your study permit is at risk”, “deportation”, “police warrant”, together with a payment request.",
    next: "Do not pay. Contact IRCC through its official website, and report the message.",
    source: SOURCES.ircc,
    detect: "auto",
  },
  {
    id: "changing_story",
    label: "Story keeps changing",
    weight: "medium",
    why: "Dodged questions and “that one is gone, but this one is free” can point to a fake or bait-and-switch listing.",
    signs:
      "No unit number, ignored questions about the address or lease, a different unit offered once you ask.",
    next: "Ask clear questions in writing. If answers keep changing, walk away.",
    source: SOURCES.waterloo,
    detect: "auto",
  },
  {
    id: "duplicate_listing",
    label: "Same place listed by someone else",
    weight: "high",
    why: "The same address or text posted by different people or at different prices points to a copied listing.",
    signs:
      "Same photos or description on other sites with another name, phone number or price.",
    next: "Search the address, phone number, email and a sentence from the ad. Report copies to the site.",
    source: SOURCES.competitionBureau,
    detect: "check",
  },
];

export const FLAG_BY_ID: Record<string, FlagInfo> = Object.fromEntries(
  FLAGS.map((f) => [f.id, f]),
);

export const PAYMENT_OPTIONS = [
  ["", "Not sure / not said"],
  ["etransfer", "Interac e-Transfer"],
  ["wire", "Wire transfer, Western Union or MoneyGram"],
  ["giftcard", "Gift cards"],
  ["crypto", "Crypto (Bitcoin, USDT…)"],
  ["cash", "Cash"],
  ["cheque", "Cheque or money order"],
  ["other", "Something else"],
] as const;
export const VIEWING_OPTIONS = [
  ["", "Not sure / not said"],
  ["in-person", "Yes, in person"],
  ["live-video", "Yes, a live video call"],
  ["recorded", "Only photos or a recorded video"],
  ["none", "No viewing offered"],
] as const;
export const LOCATION_OPTIONS = [
  ["", "Not sure / not said"],
  ["local", "In the same city"],
  ["abroad", "Outside Canada or away"],
] as const;
export const DEPOSIT_TIMING_OPTIONS = [
  ["", "Not sure / no deposit asked"],
  ["before-viewing", "Before I see the place"],
  ["before-lease", "After the viewing, before a lease"],
  ["at-lease", "When we sign the lease"],
] as const;

type OptionValue<T extends readonly (readonly [string, string])[]> =
  T[number][0];
export type PaymentMethod = OptionValue<typeof PAYMENT_OPTIONS>;
export type ViewingOffer = OptionValue<typeof VIEWING_OPTIONS>;
export type LandlordLocation = OptionValue<typeof LOCATION_OPTIONS>;
export type DepositTiming = OptionValue<typeof DEPOSIT_TIMING_OPTIONS>;

export interface ScamInput {
  /** The listing or landlord message, pasted by the student. */
  text?: string;
  rent?: number | null;
  city?: string;
  roomType?: string;
  /** The student's own comparison rent. Used instead of the sample median when given. */
  compareRent?: number | null;
  payment?: PaymentMethod;
  viewing?: ViewingOffer;
  landlordLocation?: LandlordLocation;
  depositTiming?: DepositTiming;
  /** Deposit asked on top of the first month's rent. */
  deposit?: number | null;
}

export interface Comparison {
  median: number;
  /** "own": the student's number. "sample": RabbitNest sample listings. */
  basis: "own" | "sample";
  city?: string;
  roomType?: string;
  count: number;
  /** Rent as a share of the comparison, e.g. 0.5 for half. */
  ratio?: number;
}

export interface FlagHit extends FlagInfo {
  /** What we saw in the input, in plain words. */
  evidence: string[];
}

/** A highlighted phrase in the student's own text (indices into the original). */
export interface Mark {
  start: number;
  end: number;
  /** A flag id, or "rent" for the rent we read. */
  id: string;
  /** strong: a high-weight flag. warning: a medium or low flag. check: negated, worth checking. info: rent read. */
  kind: "strong" | "warning" | "check" | "info";
}

/** "partial": mostly another language, some phrases matched. "unread": mostly another language, nothing matched. */
export type Readability = "ok" | "partial" | "unread";

export interface ScamResult {
  hits: FlagHit[];
  /** Triggers with a negation just before them ("there is no holding fee"). Not counted as red flags. */
  worthChecking: FlagHit[];
  marks: Mark[];
  comparison?: Comparison;
  /** Monthly rent read from the pasted text, when the student did not enter one. */
  rentFromText?: number;
  depositFromText?: number;
  readability: Readability;
  headline: string;
  detail: string;
}

/** Below this share of the comparison rent we flag the price. A heuristic, not an official figure. */
export const LOW_RENT_RATIO = 0.65;
/** Above this key deposit (CAD) we flag it as likely more than a replacement key. A heuristic. */
export const KEY_DEPOSIT_LIMIT = 150;

const WEIGHT_ORDER: Record<Weight, number> = { high: 0, medium: 1, low: 2 };

export function median(values: number[]): number | undefined {
  const sorted = values
    .filter((v) => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  if (!sorted.length) return undefined;
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid] ?? 0;
  return sorted.length % 2
    ? upper
    : Math.round(((sorted[mid - 1] ?? upper) + upper) / 2);
}

/** Median rent of the sample listings for a city, narrowed to the room type when there are matches. */
export function sampleComparison(
  city: string | undefined,
  roomType: string | undefined,
  listings: Pick<
    Property,
    "city" | "room_type" | "monthly_rent"
  >[] = demoProperties,
): Comparison | undefined {
  const c = city?.trim().toLowerCase();
  if (!c) return undefined;
  const inCity = listings.filter((p) => p.city.toLowerCase() === c);
  if (!inCity.length) return undefined;
  const r = roomType?.trim().toLowerCase();
  const sameRoom = r
    ? inCity.filter((p) => p.room_type.toLowerCase() === r)
    : [];
  const pool = sameRoom.length ? sameRoom : inCity;
  const value = median(pool.map((p) => p.monthly_rent));
  if (value === undefined) return undefined;
  return {
    median: value,
    basis: "sample",
    city: inCity[0]?.city ?? city,
    roomType: sameRoom[0]?.room_type,
    count: pool.length,
  };
}

interface TextRule {
  id: string;
  patterns: RegExp[];
  /** Patterns that only count when the text also asks for money. */
  moneyPatterns?: RegExp[];
}

// Keyword rules. Patterns are case-insensitive unless noted, and each match is
// shown back to the student as evidence so they can judge it themselves.
const TEXT_RULES: TextRule[] = [
  {
    id: "untraceable_payment",
    patterns: [
      /\bwestern[\s-]*union\b/i,
      /\bmoney\s?gram\b/i,
      /\bwire\s+(?:transfer|the\s+(?:money|deposit|rent|funds)|(?:the\s+)?payment|money|funds)\b/i,
      /\bwire\s+it\b/i,
      /\bgift\s?cards?\b/i,
      /\b(?:itunes|steam|google\s+play|amazon)\s+cards?\b/i,
      /\bbitcoin\b|\bbtc\b|\busdt\b|\bethereum\b|\bcrypto(?:currency)?\b|\btether\b/i,
      /\bcash\s+only\b/i,
      /\bfriends\s+(?:and|&)\s+family\b/i,
      /\b(?:bank\s+)?account\s+(?:in|overseas|abroad)\s+(?:the\s+)?(?:uk|usa|us|united\s+states|nigeria|china|dubai|india|overseas|abroad)\b/i,
    ],
  },
  {
    id: "pay_before_viewing",
    patterns: [
      /\bholding\s+(?:fee|deposit)\b/i,
      /\b(?:booking|reservation|viewing|application)\s+fee\b/i,
      /\bpay\s+(?:to|before\s+(?:you\s+)?)(?:view|see|visit)\w*\b/i,
      /\bdeposit\s+to\s+(?:hold|secure|reserve)\b/i,
      /\b(?:secure|reserve|hold)\s+(?:the|this|your)\s+(?:room|unit|apartment|place|spot|house|condo|studio)\b.{0,60}\b(?:deposit|pay|send|transfer)\b/i,
      /\b(?:deposit|pay|send|transfer)\w*\b.{0,60}\b(?:before|prior\s+to)\s+(?:the\s+|a\s+|any\s+|you\s+)?(?:viewing|showing|visit|see(?:ing)?\s+(?:it|the))/i,
      /\be-?transfer\b.{0,60}\b(?:before|prior\s+to)\b.{0,20}\b(?:view|see|visit|show)/i,
      // "Pay first month now, then I will show you the room."
      /\b(?:pay|send|transfer|e[\s-]?transfer)\w*\b.{0,60}\b(?:then|after(?:wards)?|and|later)\b.{0,20}\b(?:i|we)(?:'ll|’ll|\s+will|\s+can)?\s+(?:show|let\s+(?:you|u)\s+(?:see|view))/i,
    ],
    // Only counted when the message also asks for money.
    moneyPatterns: [
      // "send the deposit today to hold it", "e transfer 500 to hold room"
      /\bto\s+(?:hold|secure|reserve|keep)\s+(?:it|(?:the\s+|this\s+|your\s+)?(?:room|unit|place|spot|apartment|house|condo|studio))\b/i,
      // "i show u after", "I will show you the room once you pay"
      /\b(?:i|we)(?:'ll|’ll|\s+will|\s+can)?\s+show\s+(?:you|u)\s+(?:(?:the|it|this)\s+(?:\w+\s+)?)?(?:after|afterwards|later|once\s+(?:you|u)\s+(?:pay|send))\b/i,
    ],
  },
  {
    id: "landlord_abroad",
    patterns: [
      /\bout\s+of\s+(?:the\s+)?country\b/i,
      /\b(?:i\s+am|i'm|i’m|we\s+are|we're|we’re|currently|living|working|travel+ing|staying|moved)\s+(?:\w+\s+){0,2}(?:overseas|abroad)\b/i,
      /\bmissionary\b|\bon\s+(?:a\s+)?mission\s+trip\b/i,
      /\b(?:in\s+the\s+(?:military|army|navy|air\s+force)|deployed|on\s+deployment|offshore\s+rig|oil\s+rig)\b/i,
      /\b(?:cannot|can't|can\s+not|unable\s+to)\s+meet\b/i,
      /\bwork(?:ing)?\s+in\s+(?:the\s+)?(?:uk|usa|us|united\s+states|dubai|europe|another\s+country)\b/i,
    ],
  },
  {
    id: "no_live_viewing",
    patterns: [
      /\bno\s+(?:viewings?|showings?|visits?|tours?)\b/i,
      /\b(?:cannot|can't|can\s+not|unable\s+to|won't|will\s+not)\s+(?:show|do\s+(?:a\s+)?(?:viewing|showing|video\s+call))\b/i,
      /\b(?:viewing|showing|visit)s?\s+(?:is|are)\s+not\s+(?:possible|available)\b/i,
      /\b(?:photos|pictures|video)\s+only\b/i,
    ],
  },
  {
    id: "keys_by_mail",
    patterns: [
      /\b(?:mail|courier|post|ship|fedex|ups|dhl|send)\w*\s+(?:you\s+)?the\s+keys?\b/i,
      /\bkeys?\s+(?:will\s+be\s+|are\s+)?(?:sent|mailed|couriered|shipped|delivered)\b/i,
      /\bkeys?\s+by\s+(?:mail|post|courier)\b/i,
      /\bkeys?\s+(?:by\s+)?(?:mail|post|courier)(?:ed)?\s+to\b/i,
    ],
  },
  {
    id: "pressure_urgency",
    patterns: [
      /\b(?:many|lots\s+of|several|other)\s+(?:people|students|applicants|tenants)\s+(?:are\s+)?(?:interested|asking|waiting|want)\b/i,
      /\bfirst\s+come,?\s+first\s+serve/i,
      /\b(?:pay|send|decide|transfer|e[\s-]?transfer)\w*\s+(?:\S+\s+){0,3}(?:today|tonight|now|immediately|asap|right\s+away)\b/i,
      /\btoday\s+only\b|\blast\s+chance\b|\bact\s+fast\b|\bwon't\s+last\b|\bwill\s+not\s+last\b/i,
      /\bwithin\s+(?:the\s+next\s+)?(?:\d+|one|two|few|24|48)\s+hours?\b/i,
    ],
  },
  {
    id: "personal_info_early",
    patterns: [
      /\bSIN\b/, // case-sensitive: the word "sin" alone is not a match
      /\bsocial\s+insurance\b/i,
      /\bpassport\b/i,
      /\bstudy\s+permit\s+(?:copy|scan|photo)\b|\b(?:copy|scan|photo)\s+of\s+(?:your\s+)?(?:study\s+permit|visa|id)\b/i,
      /\b(?:bank|banking|online\s+banking)\s+(?:login|log-in|password|username|details)\b/i,
      /\bvoid\s+cheque\b/i,
      /\bcredit\s+card\s+(?:number|details)\b/i,
    ],
  },
  {
    id: "photo_or_address_mismatch",
    patterns: [
      /\bstock\s+(?:photos?|images?|pictures?)\b/i,
      /\b(?:photos?|pictures?|images?)\s+(?:are\s+)?(?:for\s+reference|of\s+a\s+similar|from\s+(?:a\s+)?(?:similar|another|different))\b/i,
      /\bsimilar\s+unit\b/i,
      /\baddress\s+(?:will\s+be\s+)?(?:sent|given|shared|provided)\s+(?:after|once|when)\b/i,
      /\b(?:exact\s+)?address\s+after\s+(?:the\s+)?(?:deposit|payment)\b/i,
    ],
  },
  {
    id: "overpayment_refund",
    patterns: [
      /\b(?:sent|paid|sent\s+you|overpaid)\s+(?:too\s+much|extra|more\s+than)\b/i,
      /\brefund\s+(?:the\s+)?(?:difference|extra|balance|rest)\b/i,
      /\bsend\s+(?:back|me\s+back)\s+(?:the\s+)?(?:difference|extra|rest|balance)\b/i,
      /\bemployer\s+(?:paid|sent|will\s+pay)\b/i,
    ],
  },
  {
    id: "no_written_lease",
    patterns: [
      /\bno\s+(?:lease|contract)\s+(?:is\s+)?(?:needed|necessary|required)\b/i,
      /\b(?:don't|do\s+not|won't)\s+need\s+(?:a\s+)?(?:lease|contract)\b/i,
      /\bverbal\s+(?:agreement|lease|contract)\b/i,
      /\b(?:sign|lease)\s+(?:the\s+lease\s+)?(?:after|once)\s+(?:you\s+)?(?:pay|send|transfer)/i,
      /\blease\s+(?:later|after\s+you\s+arrive|when\s+you\s+arrive)\b/i,
      /\b(?:there\s+is|there's|there’s)\s+no\s+(?:written\s+)?(?:lease|contract)\b/i,
      /\b(?:don't|don’t|do\s+not)\s+do\s+(?:leases|contracts|a\s+lease|a\s+contract)\b/i,
    ],
  },
  {
    id: "deposit_over_limit",
    patterns: [
      /\b(?:2|3|4|5|6|12|two|three|four|six|twelve)\s+months?['’]?\s+(?:of\s+)?(?:rent\s+)?(?:deposit|upfront|up\s+front|in\s+advance|prepaid|advance)\b/i,
      /\bprepay\s+(?:the\s+)?(?:whole|full|entire)\s+(?:year|term|lease)\b/i,
      /\b(?:whole|full|entire)\s+year\s+(?:upfront|up\s+front|in\s+advance)\b/i,
      /\binternational\s+students?\s+(?:must|need\s+to|have\s+to)\s+(?:pre-?pay|pay)\b/i,
    ],
  },
  {
    id: "damage_deposit",
    patterns: [
      /\b(?:damage|security|pet|cleaning)\s+deposit\b/i,
      /\bnon-?refundable\s+deposit\b/i,
    ],
  },
  {
    id: "key_deposit_high",
    patterns: [/\bnon-?refundable\s+key\b/i],
  },
  {
    id: "postdated_cheques_required",
    patterns: [
      /\b(?:must|need\s+to|required\s+to|have\s+to)\s+(?:provide|give|send)\s+(?:\d+\s+|twelve\s+)?post-?dated\s+cheques\b/i,
      /\bpost-?dated\s+cheques\s+(?:are\s+)?(?:required|mandatory|a\s+must)\b/i,
      /\bpre-?authori[sz]ed\s+(?:debit|payment)s?\s+(?:is\s+|are\s+)?(?:required|mandatory)\b/i,
    ],
  },
  {
    id: "no_screening",
    patterns: [
      /\bno\s+questions\s+asked\b/i,
      /\bno\s+(?:credit\s+check|references?|background\s+check)s?\s+(?:needed|required|necessary)?\b/i,
      /\bjust\s+send\s+(?:the\s+)?(?:deposit|money|payment)\b/i,
    ],
  },
  {
    id: "name_mismatch",
    patterns: [
      /\b(?:send|pay|transfer)\w*\s+(?:it\s+)?to\s+my\s+(?:wife|husband|brother|sister|son|daughter|cousin|friend|agent|assistant|lawyer|partner)\b/i,
      /\baccount\s+(?:is\s+)?(?:under|in)\s+(?:a\s+different|another|my\s+\w+'s)\s+name\b/i,
      /\b(?:won't|will\s+not|cannot|can't)\s+(?:show|share)\s+(?:my\s+)?(?:id|identification)\b/i,
    ],
  },
  {
    id: "off_platform",
    patterns: [
      /\bwhats\s?app\b/i,
      /\btelegram\b/i,
      /\bwechat\b/i,
      /\bsignal\s+app\b/i,
      /\b(?:text|email|contact)\s+me\s+(?:directly|privately|at\s+my)\b/i,
    ],
  },
  {
    id: "changing_story",
    patterns: [
      /\b(?:that|this)\s+(?:one|unit|room|place)\s+(?:is|was|has\s+been)\s+(?:already\s+)?(?:gone|taken|rented)\b.{0,80}\b(?:another|other|different)\b/i,
      /\b(?:another|a\s+different)\s+(?:unit|room|place)\s+(?:is\s+)?(?:available|free)\b/i,
    ],
  },
];

// Vietnamese phrase sets, matched on the folded text (accents removed, đ → d),
// so "đặt cọc" and "dat coc" both count. Each maps to an existing rule id.
// `needsMark` patterns only count when the original had Vietnamese accents
// (so the English word "gap" never reads as "gấp", urgent).
interface PhraseRule {
  id: string;
  re: RegExp;
  needsMark?: boolean;
  /** Only counted when the message also asks for money. */
  money?: boolean;
}
const VI_RULES: PhraseRule[] = [
  // Deposit first, hold the room, transfer before the viewing.
  { id: "pay_before_viewing", re: /\bcoc\s+truoc\b/i },
  { id: "pay_before_viewing", re: /\b(?:chuyen|gui)\s+coc\b/i, money: true },
  {
    id: "pay_before_viewing",
    re: /\b(?:chuyen\s+khoan|interac|e-?transfer|etransfer)\s+truoc\b/i,
  },
  {
    id: "pay_before_viewing",
    re: /\bgiu\s+(?:phong|cho|nha|can\s+ho)\b/i,
    money: true,
  },
  {
    id: "pay_before_viewing",
    re: /\btruoc\s+khi\s+(?:xem|den\s+xem|gap|nhan\s+phong)\b/i,
    money: true,
  },
  // No viewing possible.
  {
    id: "no_live_viewing",
    re: /\bkhong\s+(?:the\s+)?xem\s+(?:duoc\s+)?(?:phong|nha|can\s+ho)\b/i,
  },
  { id: "no_live_viewing", re: /\bkhong\s+(?:the\s+)?xem\s+duoc\b/i },
  { id: "no_live_viewing", re: /\bkhong\s+can\s+xem\b/i },
  // Abroad, cannot meet.
  {
    id: "landlord_abroad",
    re: /\b(?:dang|toi|minh|anh|chi|chu\s+nha)\s+(?:\w+\s+)?o\s+nuoc\s+ngoai\b/i,
  },
  {
    id: "landlord_abroad",
    re: /\bkhong\s+(?:the\s+)?gap\s+(?:truc\s+tiep|duoc)\b/i,
  },
  // Keys sent.
  { id: "keys_by_mail", re: /\bgui\s+(?:\w+\s+){0,2}chia\s+khoa\b/i },
  {
    id: "keys_by_mail",
    re: /\bchia\s+khoa\b.{0,30}\b(?:gui\s+qua|buu\s+dien|ship)\b/i,
  },
  // Documents.
  { id: "personal_info_early", re: /\bho\s+chieu\b/i },
  {
    id: "personal_info_early",
    re: /\bgiay\s+phep\s+(?:du\s+hoc|hoc\s+tap)\b/i,
  },
  { id: "personal_info_early", re: /\bmat\s+khau\b/i },
  // Pressure.
  { id: "pressure_urgency", re: /\bgap\b/i, needsMark: true },
  {
    id: "pressure_urgency",
    re: /\bnhieu\s+nguoi\s+(?:hoi|quan\s+tam|muon|dang\s+hoi|dang\s+xem)\b/i,
  },
  {
    id: "pressure_urgency",
    re: /\b(?:ngay|trong)\s+hom\s+nay\b/i,
    money: true,
  },
  // Untraceable payment.
  { id: "untraceable_payment", re: /\bchi\s+(?:nhan\s+)?tien\s+mat\b/i },
  { id: "untraceable_payment", re: /\bthe\s+qua\s+tang\b/i },
  { id: "untraceable_payment", re: /\btien\s+(?:dien\s+tu|ao)\b/i },
  // No lease.
  { id: "no_written_lease", re: /\bkhong\s+can\s+hop\s+dong\b/i },
  { id: "no_written_lease", re: /\bhop\s+dong\s+sau\b/i },
];

const OFFICIAL =
  /\b(?:IRCC|immigration\s+(?:officer|canada|department)|study\s+permit\s+(?:is\s+)?(?:at\s+risk|cancel\w*|revoked|suspended)|deport\w*|police\s+warrant|arrest\s+warrant|CRA|CBSA)\b/i;
const MONEY_WORD =
  /\b(?:pay|payment|fee|fine|send|transfer|e-?transfer|etransfer|interac|deposit|gift\s?card|bitcoin|money|coc|chuyen\s+khoan|tien)\b/i;

// ---------- Reading disguised spellings ----------

/** The text the rules read, with every character mapped back to the student's original text. */
export interface Normalized {
  text: string;
  /** Original start index for each character of `text`. */
  starts: number[];
  /** Original end index (exclusive) for each character of `text`. */
  ends: number[];
}

function identity(raw: string): Normalized {
  const starts: number[] = [];
  const ends: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    starts.push(i);
    ends.push(i + 1);
  }
  return { text: raw, starts, ends };
}

/** Replaces matches of a global regex, keeping the map back to the original text. */
function rewrite(
  n: Normalized,
  re: RegExp,
  fn: (match: RegExpExecArray, src: string) => string | null,
): Normalized {
  let text = "";
  const starts: number[] = [];
  const ends: number[] = [];
  const copy = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      text += n.text[i];
      starts.push(n.starts[i]!);
      ends.push(n.ends[i]!);
    }
  };
  let last = 0;
  re.lastIndex = 0;
  for (let m = re.exec(n.text); m; m = re.exec(n.text)) {
    if (m[0].length === 0) {
      re.lastIndex++;
      continue;
    }
    const rep = fn(m, n.text);
    if (rep === null || rep === m[0]) continue;
    copy(last, m.index);
    if (rep.length === m[0].length) {
      for (let k = 0; k < rep.length; k++) {
        text += rep[k];
        starts.push(n.starts[m.index + k]!);
        ends.push(n.ends[m.index + k]!);
      }
    } else {
      const s = n.starts[m.index]!;
      const e = n.ends[m.index + m[0].length - 1]!;
      for (let k = 0; k < rep.length; k++) {
        text += rep[k];
        starts.push(s);
        ends.push(e);
      }
    }
    last = m.index + m[0].length;
  }
  copy(last, n.text.length);
  return { text, starts, ends };
}

const fold = (c: string) =>
  c.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");

const UNIT_SUFFIX =
  /^[013]+(?:st|nd|rd|th|am|pm|k|h|hr|hrs|min|mins|mo|br|bd|bdr|bed|beds|ba|x|ft|sqft|m|km)$/i;

function deLeet(run: string): string | null {
  if (!/[013@$]/.test(run)) return null;
  if ((run.match(/[A-Za-z]/g) ?? []).length < 2) return null;
  if (UNIT_SUFFIX.test(run)) return null;
  let out = "";
  for (let i = 0; i < run.length; i++) {
    const c = run[i]!;
    if (c === "0") out += "o";
    else if (c === "3") out += "e";
    else if (c === "@") out += "a";
    else if (c === "$") out += "s";
    else if (c === "1") {
      const prev = run[i - 1] ?? "";
      const next = run[i + 1] ?? "";
      out += (!prev || /[A-Z]/.test(prev)) && /[A-Z]/.test(next) ? "I" : "l";
    } else out += c;
  }
  return out;
}

/**
 * Undoes common disguises before the rules read the text: accents (so Vietnamese
 * typed with or without them reads the same), hidden characters, W.U., b4, thru,
 * s.p.a.c.e.d letters, dots or stars inside words, and 0/1/3/@/$ used as letters.
 */
export function normalizeText(raw: string): Normalized {
  let n = identity(raw);
  n = rewrite(n, /[\u00AD\u200B-\u200D\u2060\uFEFF]/g, () => "");
  n = rewrite(n, /[\u0080-\uFFFF]/g, (m) => fold(m[0]));
  n = rewrite(n, /\bW\s?\.\s?U\b\.?|\bWU\b/g, () => "western union");
  n = rewrite(n, /\bb4\b/gi, () => "before");
  n = rewrite(n, /\bthru\b/gi, () => "through");
  n = rewrite(n, /\b[A-Za-z](?:[ .*_-][A-Za-z]){3,}\b/g, (m) =>
    /^(?:[A-Za-z][ .*_-])+[A-Za-z]$/.test(m[0])
      ? m[0].replace(/[ .*_-]/g, "")
      : null,
  );
  n = rewrite(
    n,
    /(?<=[A-Za-z])[*_]+(?=[A-Za-z])|(?<=[a-z])\.(?=[a-z])/g,
    () => "",
  );
  n = rewrite(n, /(?:[A-Za-z013@]|\$(?!\d))+/g, (m) => deLeet(m[0]));
  return n;
}

// ---------- Matching ----------

const money = (n: number) => `$${Math.round(n).toLocaleString("en-CA")}`;
const positive = (n: number | null | undefined): n is number =>
  typeof n === "number" && Number.isFinite(n) && n > 0;

function snippet(text: string, index: number, length: number): string {
  const start = Math.max(0, index - 24);
  const end = Math.min(text.length, index + length + 24);
  const piece = text.slice(start, end).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${piece}${end < text.length ? "…" : ""}`;
}

const NEGATOR =
  /^(?:no|not|never|don't|don’t|dont|doesn't|doesn’t|didn't|didn’t|won't|won’t|without|zero|none|khong)$/i;
const SCOPE_BREAK =
  /^(?:but|however|so|then|and|or|because|although|though|nhung|ma|nen)$/i;

/** A negation within the 4 tokens before a trigger, in the same clause ("There is no holding fee"). */
function negated(text: string, index: number): boolean {
  const before = (
    text
      .slice(Math.max(0, index - 80), index)
      .split("\n")
      .pop() ?? ""
  ).trimEnd();
  const tokens = before.split(/\s+/).filter(Boolean);
  for (let i = tokens.length - 1, seen = 0; i >= 0 && seen < 4; i--, seen++) {
    const t = tokens[i]!;
    if (/[.!?;,:)]$/.test(t)) return false;
    const w = t.replace(/^[^\w'’]+|[^\w'’]+$/g, "");
    if (SCOPE_BREAK.test(w)) return false;
    if (NEGATOR.test(w)) return true;
  }
  return false;
}

const GLOBAL = new Map<RegExp, RegExp>();
function globalOf(pattern: RegExp): RegExp {
  let re = GLOBAL.get(pattern);
  if (!re) {
    re = new RegExp(
      pattern.source,
      pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`,
    );
    GLOBAL.set(pattern, re);
  }
  return re;
}

/**
 * The first match that is not negated, and the first negated one. "No holding fee
 * now ... holding fee of $200 required" still counts the second.
 */
function scan(
  pattern: RegExp,
  text: string,
  accept: (m: RegExpExecArray) => boolean = () => true,
) {
  const re = globalOf(pattern);
  re.lastIndex = 0;
  let soft: RegExpExecArray | null = null;
  for (let match = re.exec(text); match; match = re.exec(text)) {
    if (match[0].length === 0) {
      re.lastIndex++;
      continue;
    }
    if (!accept(match)) continue;
    if (!negated(text, match.index)) return { real: match, soft };
    soft ??= match;
  }
  return { real: null, soft };
}

// A deposit, fee or e-Transfer within about 12 words of hold, reserve or secure
// plus viewing, slot or showing: "send a $200 deposit to reserve your viewing slot".
const PROX_MONEY =
  /^(?:deposits?|fees?|e-?transfer(?:s|red)?|etransfer|transfer|interac)$/i;
const PROX_HOLD =
  /^(?:hold|holding|holds|reserve|reserved|reserving|reservation|secure|secured|securing)$/i;
const PROX_VIEW = /^(?:viewings?|slots?|showings?|view)$/i;
const PROX_WINDOW = 12;

interface Near {
  start: number;
  end: number;
  parts: [number, number][];
  neg: boolean;
}
function proximity(text: string): Near | null {
  const words: { w: string; at: number; end: number }[] = [];
  for (const m of text.matchAll(/[A-Za-z][A-Za-z'’-]*/g))
    words.push({ w: m[0], at: m.index!, end: m.index! + m[0].length });
  const idx = (re: RegExp) =>
    words.flatMap((w, i) => (re.test(w.w) ? [i] : []));
  const money = idx(PROX_MONEY);
  const hold = idx(PROX_HOLD);
  const view = idx(PROX_VIEW);
  let best: Near | null = null;
  for (const m of money)
    for (const h of hold) {
      if (Math.abs(m - h) > PROX_WINDOW) continue;
      for (const v of view) {
        const lo = Math.min(m, h, v);
        const hi = Math.max(m, h, v);
        if (hi - lo > PROX_WINDOW || v === m || v === h) continue;
        const neg = negated(text, words[lo]!.at) || negated(text, words[m]!.at);
        const hit: Near = {
          start: words[lo]!.at,
          end: words[hi]!.end,
          parts: [m, h, v].map(
            (i) => [words[i]!.at, words[i]!.end] as [number, number],
          ),
          neg,
        };
        if (!best || (best.neg && !neg)) best = hit;
        if (!neg) return hit;
      }
    }
  return best;
}

// ---------- Rent and deposit read from the text ----------

const AMT = String.raw`(\d{1,2}[,.]\d{3}|\d{3,5})`;
const MONTH = String.raw`(?:\/\s?(?:month|mo|thang)\b|per\s+month|a\s+month|each\s+month|monthly|mot\s+thang|moi\s+thang)`;
const RENT_MONTH = new RegExp(
  String.raw`(?:\$\s?${AMT}|\b${AMT}\s?(?:\$|cad\b|dollars?\b|do\b|dola\b)?)\s*(?:cad\s*)?${MONTH}`,
  "i",
);
const RENT_WORD = new RegExp(
  String.raw`\b(?:rent|tien\s+(?:thue|nha|phong)|gia\s+(?:thue|phong))\b\s*(?:is|of|:|=|la|only|just|\s)*(?:\$\s?${AMT}|\b${AMT}\s?(?:\$|cad\b))`,
  "i",
);
const DEPOSIT_AFTER = new RegExp(
  String.raw`\b(?:deposit|tien\s+coc|dat\s+coc|coc)\b[^$\d.]{0,25}?(?:\$\s?${AMT}|\b${AMT}\s?(?:\$|cad\b))`,
  "i",
);
const DEPOSIT_BEFORE = new RegExp(
  String.raw`(?:\$\s?${AMT}|\b${AMT}\s?(?:\$|cad\b))\s*(?:cad\s+)?(?:security\s+|rent\s+|damage\s+)?(?:deposit|tien\s+coc|coc)\b`,
  "i",
);

const toAmount = (s: string | undefined) => {
  const n = Number((s ?? "").replace(/[,.]/g, ""));
  return Number.isFinite(n) && n >= 200 && n <= 20000 ? n : undefined;
};

interface Amount {
  value: number;
  index: number;
  length: number;
}

function amountOf(m: RegExpExecArray | null): Amount | undefined {
  if (!m) return undefined;
  const value = toAmount(m[1] ?? m[2] ?? m[3]);
  return value === undefined
    ? undefined
    : { value, index: m.index, length: m[0].length };
}

/** The monthly rent written in the message ("$950/month", "rent is 900$", "450$/tháng"), if any. */
export function rentFromText(text: string): Amount | undefined {
  const rent =
    amountOf(RENT_MONTH.exec(text)) ?? amountOf(RENT_WORD.exec(text));
  return rent && rent.value <= 10000 ? rent : undefined;
}

/** A deposit amount written in the message, not counting a key deposit. */
export function depositFromText(text: string): Amount | undefined {
  for (const re of [DEPOSIT_AFTER, DEPOSIT_BEFORE]) {
    const g = globalOf(re);
    g.lastIndex = 0;
    for (let m = g.exec(text); m; m = g.exec(text)) {
      if (/\bkeys?\s*$/i.test(text.slice(Math.max(0, m.index - 6), m.index)))
        continue;
      if (/\bkeys?\s+(?:deposit|coc)/i.test(m[0])) continue;
      const amount = amountOf(m);
      if (amount) return amount;
    }
  }
  return undefined;
}

// ---------- Can we read this message? ----------

const EN_COMMON = new Set(
  (
    "a an the and or but so if to of in on at for from with by as is are was were be been am i you we they he she it " +
    "me my your our their this that these those there here not no yes can will would should could may must do does did " +
    "have has had get got please pls hi hello thanks thank just only also very more much any some all one two first " +
    "room rooms rent rental lease deposit month monthly week weeks day days today now soon available still near campus " +
    "house home apartment unit condo studio place bedroom bathroom kitchen shared private furnished utilities included " +
    "viewing view visit see show meet send pay paid payment fee transfer cash money keys key landlord tenant student " +
    "students people interested contact message call text email after before when then until about what who how why " +
    "new good great nice clean quiet bus subway walk minutes min close live living move moving start"
  ).split(" "),
);

// Common short words of Vietnamese (accents removed) and a few other languages
// students paste in. Words that are also English ("can", "the", "an") are left out.
const FOREIGN_COMMON = new Set(
  (
    "toi ban em anh chi minh la cua va co khong duoc cho mot nhung se da dang nay thi voi nhe oi roi lam phong nha gan " +
    "truong tien thang xem gui chuyen coc hoi nguoi rat cung con trong ngay nhieu sau truoc nhan " +
    "le les des est une pour avec dans que qui el los las por para una del muy"
  ).split(" "),
);

/** "ok" when the message reads mostly as English, "mostly-other" when most of it is in another language. */
export function readability(raw: string): "ok" | "mostly-other" {
  const letters = raw.match(/\p{L}/gu) ?? [];
  if (letters.length < 12) return "ok";
  const otherScript = letters.filter((c) => !/[A-Za-zÀ-ɏḀ-ỿ]/.test(c)).length;
  if (otherScript / letters.length > 0.4) return "mostly-other";
  // Vietnamese carries a mark on a large share of its letters; French or English rarely does.
  const marked = letters.filter((c) => /[À-ɏḀ-ỿ]/.test(c)).length;
  if (marked / letters.length > 0.12) return "mostly-other";
  const words =
    normalizeText(raw)
      .text.toLowerCase()
      .match(/[a-z']+/g) ?? [];
  const english = words.filter((w) => EN_COMMON.has(w)).length;
  const foreign = words.filter((w) => FOREIGN_COMMON.has(w)).length;
  return foreign >= 2 && foreign > english ? "mostly-other" : "ok";
}

// ---------- The check ----------

export function checkListing(
  input: ScamInput,
  listings?: Pick<Property, "city" | "room_type" | "monthly_rent">[],
): ScamResult {
  const raw = (input.text ?? "").slice(0, 20000);
  const norm = normalizeText(raw);
  const text = norm.text;
  const found = new Map<string, string[]>();
  const soft = new Map<string, string[]>();
  const marks: Mark[] = [];
  const add = (map: Map<string, string[]>, id: string, evidence: string) => {
    const list = map.get(id) ?? [];
    if (!list.includes(evidence) && list.length < 4) list.push(evidence);
    map.set(id, list);
  };
  const orig = (index: number, length: number) => {
    const start = norm.starts[index] ?? raw.length;
    const end = norm.ends[index + Math.max(1, length) - 1] ?? start;
    return { start, end };
  };
  const quote = (index: number, length: number) => {
    const o = orig(index, length);
    return snippet(raw, o.start, o.end - o.start);
  };
  const mark = (
    index: number,
    length: number,
    id: string,
    kind: Mark["kind"],
  ) => {
    const o = orig(index, length);
    if (o.end > o.start) marks.push({ ...o, id, kind });
  };
  const weightOf = (id: string) => FLAG_BY_ID[id]?.weight ?? "low";
  const flagKind = (id: string): Mark["kind"] =>
    weightOf(id) === "high" ? "strong" : "warning";

  // 1. Keywords in the pasted text (English, then Vietnamese phrases).
  const asksForMoney = MONEY_WORD.test(text);
  const seen = new Map<string, number[]>();
  const record = (
    id: string,
    match: RegExpExecArray | null,
    softMatch: RegExpExecArray | null,
  ) => {
    const at = seen.get(id) ?? [];
    if (match) {
      if (at.some((i) => Math.abs(i - match.index) < 40)) return;
      at.push(match.index);
      seen.set(id, at);
      add(found, id, `Text: “${quote(match.index, match[0].length)}”`);
      mark(match.index, match[0].length, id, flagKind(id));
    } else if (softMatch) {
      add(
        soft,
        id,
        `Text: “${quote(softMatch.index, softMatch[0].length)}”, with a “no” or “not” just before it`,
      );
      mark(softMatch.index, softMatch[0].length, id, "check");
    }
  };
  for (const rule of TEXT_RULES) {
    const patterns =
      asksForMoney && rule.moneyPatterns
        ? [...rule.patterns, ...rule.moneyPatterns]
        : rule.patterns;
    for (const pattern of patterns) {
      const { real, soft: s } = scan(pattern, text);
      record(rule.id, real, s);
    }
  }
  const hasMark = (m: RegExpExecArray) => {
    const o = orig(m.index, m[0].length);
    return /[\u0080-\uFFFF]/.test(raw.slice(o.start, o.end));
  };
  for (const rule of VI_RULES) {
    if (rule.money && !asksForMoney) continue;
    const { real, soft: s } = scan(
      rule.re,
      text,
      rule.needsMark ? hasMark : undefined,
    );
    record(rule.id, real, s);
  }
  const near = proximity(text);
  if (near) {
    const negatedHit = near.neg;
    const start = near.start;
    const evidence = `Text: “${quote(start, near.end - start)}”`;
    if (negatedHit)
      add(
        soft,
        "pay_before_viewing",
        `${evidence}, with a “no” or “not” just before it`,
      );
    else if (
      !(seen.get("pay_before_viewing") ?? []).some(
        (i) => Math.abs(i - start) < 40,
      )
    )
      add(found, "pay_before_viewing", evidence);
    for (const [s, e] of near.parts)
      mark(s, e - s, "pay_before_viewing", negatedHit ? "check" : "strong");
  }
  const official = OFFICIAL.exec(text);
  if (official && asksForMoney) {
    add(
      found,
      "official_impersonation",
      `Text: “${quote(official.index, official[0].length)}” with a payment request`,
    );
    mark(
      official.index,
      official[0].length,
      "official_impersonation",
      "strong",
    );
  }

  // Key deposit amounts, e.g. "key deposit of $400".
  const keyDeposit = /\bkey\s+(?:deposit|fee)\D{0,20}\$?\s?(\d[\d,]*)/i.exec(
    text,
  );
  if (keyDeposit) {
    const amount = Number((keyDeposit[1] ?? "").replace(/,/g, ""));
    if (amount > KEY_DEPOSIT_LIMIT) {
      add(found, "key_deposit_high", `Text: key deposit of ${money(amount)}`);
      mark(
        keyDeposit.index,
        keyDeposit[0].length,
        "key_deposit_high",
        "warning",
      );
    }
  }

  // 2. Structured answers.
  const payment = input.payment ?? "";
  const viewing = input.viewing ?? "";
  const timing = input.depositTiming ?? "";
  if (payment === "wire" || payment === "giftcard" || payment === "crypto")
    add(
      found,
      "untraceable_payment",
      `Payment: ${PAYMENT_OPTIONS.find(([v]) => v === payment)?.[1]}`,
    );
  if (payment === "cash")
    add(found, "untraceable_payment", "Payment: cash, which leaves no record");
  if (timing === "before-viewing")
    add(found, "pay_before_viewing", "Deposit: asked before you see the place");
  const noViewing = viewing === "none" || viewing === "recorded";
  if (payment === "etransfer" && (timing === "before-viewing" || noViewing))
    add(
      found,
      "pay_before_viewing",
      "Payment: e-Transfer asked without a live viewing first",
    );
  if (noViewing && timing && timing !== "at-lease")
    add(
      found,
      "pay_before_viewing",
      "Deposit asked, but no live viewing offered",
    );
  if (viewing === "none")
    add(found, "no_live_viewing", "Viewing: none offered");
  if (viewing === "recorded")
    add(found, "no_live_viewing", "Viewing: only photos or a recorded video");
  if (input.landlordLocation === "abroad")
    add(
      found,
      "landlord_abroad",
      "Landlord: says they are outside Canada or away",
    );
  if (timing === "before-lease")
    add(found, "no_written_lease", "Deposit: asked before a lease is signed");

  // Rent and deposit: what the student entered wins over what we read in the message.
  const textRent = rentFromText(text);
  const textDeposit = depositFromText(text);
  if (textRent) mark(textRent.index, textRent.length, "rent", "info");
  const rentFrom: "entered" | "text" | undefined = positive(input.rent)
    ? "entered"
    : textRent
      ? "text"
      : undefined;
  const rent = positive(input.rent) ? input.rent : textRent?.value;
  const deposit = positive(input.deposit) ? input.deposit : textDeposit?.value;
  if (rent && deposit && deposit > rent) {
    const where = positive(input.deposit) ? "Deposit" : "Text";
    add(
      found,
      "deposit_over_limit",
      `${where}: ${money(deposit)} is more than one month’s rent (${money(rent)}). Ontario allows last month’s rent only, plus a refundable key deposit.`,
    );
    if (!positive(input.deposit) && textDeposit)
      mark(
        textDeposit.index,
        textDeposit.length,
        "deposit_over_limit",
        "strong",
      );
  }

  // 3. Rent compared with the student's number or the sample listings.
  let comparison: Comparison | undefined = positive(input.compareRent)
    ? { median: input.compareRent, basis: "own", count: 1 }
    : sampleComparison(input.city, input.roomType, listings);
  if (comparison && rent) {
    comparison = { ...comparison, ratio: rent / comparison.median };
    if (rent < comparison.median * LOW_RENT_RATIO) {
      const pct = Math.round((1 - rent / comparison.median) * 100);
      const basis =
        comparison.basis === "own"
          ? `the ${money(comparison.median)} you entered`
          : `the ${money(comparison.median)} median of RabbitNest sample listings for ${comparison.city}${comparison.roomType ? ` (${comparison.roomType.toLowerCase()})` : ""}`;
      add(
        found,
        "below_market_rent",
        `Rent: ${money(rent)}${rentFrom === "text" ? " (read from the message)" : ""} is ${pct}% below ${basis}`,
      );
    }
  }

  const toHits = (map: Map<string, string[]>) =>
    FLAGS.filter((f) => map.has(f.id))
      .map((f) => ({ ...f, evidence: map.get(f.id)! }))
      .sort((a, b) => WEIGHT_ORDER[a.weight] - WEIGHT_ORDER[b.weight]);
  for (const id of found.keys()) soft.delete(id);
  const hits: FlagHit[] = toHits(found);
  const worthChecking: FlagHit[] = toHits(soft);

  // Highlights in the student's own text, earliest first, no overlaps (a flag beats a note).
  const rank: Record<Mark["kind"], number> = {
    strong: 0,
    warning: 1,
    check: 2,
    info: 3,
  };
  const sorted = marks
    .filter((m) => !(m.kind === "check" && found.has(m.id)))
    .sort(
      (a, b) =>
        a.start - b.start || rank[a.kind] - rank[b.kind] || b.end - a.end,
    );
  const clean: Mark[] = [];
  for (const m of sorted) {
    const prev = clean[clean.length - 1];
    if (prev && m.start < prev.end) {
      if (rank[m.kind] < rank[prev.kind] && m.start === prev.start)
        clean[clean.length - 1] = m;
      continue;
    }
    clean.push(m);
  }

  const lang = raw.trim() ? readability(raw) : "ok";
  const read: Readability =
    lang === "ok" ? "ok" : hits.length ? "partial" : "unread";
  return {
    hits,
    worthChecking,
    marks: clean,
    comparison,
    rentFromText: textRent?.value,
    depositFromText: textDeposit?.value,
    readability: read,
    ...reading(hits, read),
  };
}

/** How many things the summary band asks the student to do. */
export const UNREAD_CHECKS = 6;

export function reading(
  hits: Pick<FlagHit, "weight">[],
  read: Readability = "ok",
): { headline: string; detail: string } {
  const n = hits.length;
  if (!n && read === "unread")
    return {
      headline: `We could not read most of this message. Check these ${UNREAD_CHECKS} things yourself.`,
      detail:
        "Scam check reads English and some Vietnamese phrases. Nothing matched, but that tells you nothing about this message.",
    };
  if (!n)
    return {
      headline:
        "No red flags found in what you entered. This does not mean the listing is safe.",
      detail:
        "This check only reads what you typed. Still see the place live, check who owns it and sign a written lease before you pay.",
    };
  const high = hits.some((h) => h.weight === "high");
  return {
    headline: `${n} red flag${n === 1 ? "" : "s"} found. Slow down.`,
    detail: high
      ? "Do not send money or documents until you have checked each one."
      : "Check each one before you send money or documents.",
  };
}
