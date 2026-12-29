import {adLink} from "./ad-links.js";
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
// A map pin. Blank means the listing has no pin and will not appear on the map.
const coordinate = (limit: number) =>
  z
    .preprocess(
      (v) => (v === "" || v === undefined ? null : v),
      z.coerce.number().min(-limit).max(limit).nullable(),
    )
    .default(null);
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
  city: z.string().trim().min(2).max(100),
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
  latitude: coordinate(90),
  longitude: coordinate(180),
});
export const propertySchema = propertyFields.refine(
  (v) => (v.latitude === null) === (v.longitude === null),
  "A map pin needs both a latitude and a longitude",
);
// Every field is optional on an update, so a caller changing one thing does
// not have to resend the rest, and an omitted field keeps its stored value
// instead of falling back to the default meant for a brand new listing.
export const propertyPatchSchema = propertyFields.partial().refine(
  (v) =>
    (v.latitude === undefined) === (v.longitude === undefined) &&
    (v.latitude === null) === (v.longitude === null),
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
