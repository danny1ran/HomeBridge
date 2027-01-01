import {adLink} from "./ad-links.js";
import { storedCity } from "./cities.js";
import { z } from "zod";
export const uuid = z.string().uuid();
export const timezone = z.string().refine((v) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: v });
    return true;
  } catch {
    return false;
  }
}, "Choose a valid IANA time zone");
// A map pin. A listing with no pin is filtered out of the map before it is
// drawn, so the pin is not optional: a landlord who cannot place it would be
// publishing a home that students can only find by scrolling a list. There is
// no geocoder in this product, so nothing can derive the pin from the address.
const coordinate = (limit: number, axis: string) => {
  const missing = `Place the pin on the map so students can find this home. The ${axis} is empty.`;
  return z.preprocess(
    (v) =>
      v === "" || v === null || v === undefined ? undefined : Number(v),
    z
      .number({ required_error: missing, invalid_type_error: missing })
      .finite(missing)
      .min(-limit)
      .max(limit),
  );
};
const externalAd = (site: string) => z.string().trim().max(1500).nullish().transform((raw,ctx)=>{
 if(raw===undefined)return undefined;
 if(!raw)return null;
 const ad=adLink(raw);
 if(ad?.site===site)return ad.url;
 ctx.addIssue({code:"custom",message:"Use a direct "+site+" listing URL."});
 return z.NEVER;
});
const propertyFields = z.object({
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().min(20).max(5000),
  // Normalised on the way in, not compared loosely on the way out. A served
  // city typed in any of its spellings ("toronto", "Toronto, ON", "Toronto,
  // Ontario") is stored as the product's own "Toronto", so the exact match the
  // API and the map both now make finds it. Anything else is kept as the
  // landlord wrote it, tidied of whitespace: this does not constrain the column
  // to the five cities, because a landlord outside them may still publish.
  city: z.string().trim().min(2).max(100).transform(storedCity),
  province: z.string().trim().min(2).max(100).default("Ontario"),
  university: z.string().max(100).default(""),
  address: z.string().trim().min(5).max(250),
  monthly_rent: z.coerce.number().int().min(1).max(50000),
  room_type: z.enum([
    "Private room",
    "Shared room",
    "Studio",
    "Entire apartment",
  ]),
  bedrooms: z.coerce.number().int().min(0).max(20),
  bathrooms: z.coerce.number().min(0.5).max(20),
  amenities: z.array(z.string().trim().min(1).max(60)).max(30),
  available_from: z.string().date(),
  status: z.enum(["active", "unavailable", "archived"]).default("active"),
  kijiji_url: externalAd("Kijiji"),
  marketplace_url: externalAd("Facebook Marketplace"),
  latitude: coordinate(90, "latitude"),
  longitude: coordinate(180, "longitude"),
});
export const propertySchema = propertyFields;
// Every field is optional on an update, so a caller changing one thing does
// not have to resend the rest, and an omitted field keeps its stored value
// instead of falling back to the default meant for a brand new listing.
export const propertyPatchSchema = propertyFields.partial().refine(
  (v) => (v.latitude === undefined) === (v.longitude === undefined),
  "A map pin needs both a latitude and a longitude",
);
export const filtersSchema = z
  .object({
    city: z.string().trim().max(100).optional(),
    university: z.string().max(100).optional(),
    min: z.coerce.number().min(0).optional(),
    max: z.coerce.number().min(0).optional(),
    room_type: propertyFields.shape.room_type.optional(),
    bedrooms: z.coerce.number().int().min(0).max(20).optional(),
    available: z.string().date().optional(),
    sort: z.enum(["newest", "price-low", "price-high"]).default("newest"),
  })
  .refine(
    (v) => v.min === undefined || v.max === undefined || v.min <= v.max,
    "Minimum budget cannot exceed maximum",
  );
export const slotSchema = z
  .object({
    property_id: uuid,
    start_time: z.string().datetime({ offset: true }),
    end_time: z.string().datetime({ offset: true }),
    viewing_type: z.enum(["virtual", "in-person"]),
    meeting_url: z
      .union([
        z.string().url().startsWith("https://").max(2000),
        z.literal(""),
        z.null(),
      ])
      .optional(),
  })
  .refine(
    (v) => Date.parse(v.end_time) > Date.parse(v.start_time),
    "End time must follow start time",
  )
  // The database enforces this too. Checking it here means the landlord is
  // told the rule instead of being handed a check-constraint failure.
  .refine(
    (v) =>
      Date.parse(v.end_time) - Date.parse(v.start_time) <= 4 * 60 * 60 * 1000,
    "A viewing can last at most four hours",
  );
export const profileSchema = z.object({
  full_name: z.string().trim().min(1).max(100),
  preferred_timezone: timezone,
});
// A note somebody wrote about what happened at a viewing. The kinds are
// 012_safety_reports.sql's CHECK constraint, copied here so a bad value is
// refused before it reaches the database rather than coming back as a
// constraint name nobody can read. The body is bounded to the same 4000 the
// constraint allows; the database still checks both, because this schema runs
// in a server a request can be made without.
export const reportSchema = z.object({
  kind: z.enum([
    "not_as_described",
    "asked_for_money",
    "frightened_or_pressured",
    "did_not_turn_up",
    "other",
  ]),
  body: z.string().trim().min(1).max(4000),
  // Which viewing or listing it is about, when the person came from one. Both
  // optional: something can go wrong at a viewing that was cancelled, and a
  // listing can be a fraud with nothing booked at all.
  booking_id: uuid.nullish(),
  property_id: uuid.nullish(),
});
// One message about one viewing. Bounded to the same 1000 characters as
// 014_booking_messages.sql's CHECK constraint and its own guard, because this
// schema runs in a server a request can be made without. Nothing here inspects
// what the text says: the product does not filter message bodies, by decision,
// and the page says so above the box.
export const bookingMessageSchema = z.object({
  body: z.string().trim().min(1).max(1000),
});
