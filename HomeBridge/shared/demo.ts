import type { Property } from "./types.js";
type RoomType = "Private room" | "Shared room" | "Studio" | "Entire apartment";
export const photos = [
  "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1000&q=85",
  "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=1000&q=85",
  "https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1000&q=85",
  "https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea?auto=format&fit=crop&w=1000&q=85",
  "https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=1000&q=85",
];
// Deliberately approximate demo points; never real listing addresses.
const samplePoints: [lat: number, lng: number][] = [
  [43.768, -79.501], [43.792, -79.349], [43.742, -79.478],
  [43.262, -79.902], [43.237, -79.887], [43.253, -79.923],
  [43.662, -79.403], [43.654, -79.371], [43.641, -79.427],
  [43.549, -79.668], [43.591, -79.641], [43.535, -79.655],
  [43.474, -80.542], [43.480, -80.525], [43.464, -80.531],
  // Appended 26 November 2026 so each launch university has at least five
  // sample homes within 6 km. Still approximate areas, never addresses.
  [43.763, -79.488], [43.757, -79.517], [43.767, -79.511],
  [43.6545, -79.4005], [43.666, -79.364], [43.655, -79.414],
  [43.2655, -79.9095], [43.256, -79.896],
  [43.4765, -80.533], [43.465, -80.5225],
];
type DemoRow = [
  title: string,
  roomType: RoomType,
  rent: number,
  bedrooms: number,
  bathrooms: number,
  university: string,
  area: string,
  city: string,
];
const demoRows: DemoRow[] = [
  ["The North York study nook", "Private room", 1100, 1, 1, "York University", "York University Heights", "North York"],
  ["A North York space of your own", "Studio", 1950, 0, 1, "Seneca Polytechnic", "Don Valley Village", "North York"],
  ["Room for your next chapter", "Entire apartment", 2600, 2, 1, "York University", "Downsview", "North York"],
  ["The Hamilton shared home", "Shared room", 750, 1, 1, "McMaster University", "Westdale", "Hamilton"],
  ["Bright mornings in Hamilton", "Private room", 950, 1, 1.5, "Mohawk College", "Hamilton Mountain", "Hamilton"],
  ["Your Hamilton study retreat", "Entire apartment", 2100, 2, 2, "McMaster University", "Ainslie Wood", "Hamilton"],
  ["The Annex study room", "Private room", 1250, 1, 1, "University of Toronto", "The Annex", "Toronto"],
  ["Moss Park studio", "Studio", 1750, 0, 1, "Toronto Metropolitan University", "Moss Park", "Toronto"],
  ["Parkdale shared flat", "Shared room", 850, 1, 1, "University of Toronto", "Parkdale", "Toronto"],
  ["Erindale garden room", "Private room", 1050, 1, 1, "University of Toronto Mississauga", "Erindale", "Mississauga"],
  ["City Centre apartment", "Entire apartment", 2300, 2, 2, "Sheridan College", "City Centre", "Mississauga"],
  ["Sheridan Homelands studio", "Studio", 1500, 0, 1, "University of Toronto Mississauga", "Sheridan Homelands", "Mississauga"],
  ["Lakeshore study room", "Private room", 980, 1, 1, "University of Waterloo", "Lakeshore", "Waterloo"],
  ["Northdale shared flat", "Shared room", 740, 1, 1, "Wilfrid Laurier University", "Northdale", "Waterloo"],
  ["Westmount campus apartment", "Entire apartment", 1890, 2, 1, "University of Waterloo", "Westmount", "Waterloo"],
  // Appended rows (ids 16-25). Keep the first 15 unchanged: tests and links use them.
  ["York University Heights garden room", "Private room", 950, 1, 1, "York University", "York University Heights", "North York"],
  ["Jane and Finch shared flat", "Shared room", 720, 1, 1, "York University", "Jane and Finch", "North York"],
  ["Village at York study room", "Private room", 1050, 1, 1, "York University", "Village at York", "North York"],
  ["Kensington Market room", "Private room", 1150, 1, 1, "University of Toronto", "Kensington Market", "Toronto"],
  ["Cabbagetown studio", "Studio", 1450, 0, 1, "Toronto Metropolitan University", "Cabbagetown", "Toronto"],
  ["Little Italy shared room", "Shared room", 890, 1, 1, "University of Toronto", "Little Italy", "Toronto"],
  ["Westdale village room", "Private room", 950, 1, 1, "McMaster University", "Westdale", "Hamilton"],
  ["Kirkendall attic studio", "Studio", 1200, 0, 1, "McMaster University", "Kirkendall", "Hamilton"],
  ["Northdale house room", "Private room", 760, 1, 1, "University of Waterloo", "Northdale", "Waterloo"],
  ["Uptown Waterloo studio", "Studio", 1350, 0, 1, "University of Waterloo", "Uptown", "Waterloo"],
];
// Move-in dates for the appended rows (index 15 on); the first 15 stay 2027-01-01.
const availableFrom: Record<number, string> = {
  15: "2027-05-01", 16: "2027-09-01", 17: "2027-01-01", 18: "2027-09-01", 19: "2027-05-01",
  20: "2027-01-01", 21: "2027-09-01", 22: "2027-05-01", 23: "2027-09-01", 24: "2027-01-01",
};
export const demoProperties: Property[] = demoRows.map(([title, roomType, rent, bedrooms, bathrooms, university, area, city], i) => ({
  id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
  landlord_id: "00000000-0000-4000-8000-000000000099",
  title,
  description: `A fictional ${roomType.toLowerCase()} in the ${area} area of ${city}. A bright, comfortable space with room for studying and unwinding. Explore the layout in a virtual viewing and ask about utilities, lease terms, and transit. This sample is for demonstrating RabbitNest only; it is not a real rental.`,
  city,
  latitude: samplePoints[i]?.[0] ?? null,
  longitude: samplePoints[i]?.[1] ?? null,
  province: "Ontario",
  university,
  address: `Fictional ${i + 1} Sample Lane · ${area} (not a real address)`,
  monthly_rent: rent,
  room_type: roomType,
  bedrooms,
  bathrooms,
  amenities: [
    "Wi-Fi",
    "Laundry",
    "Furnished",
    ...(i % 2 === 0 ? ["Utilities included"] : ["Parking"]),
  ],
  available_from: availableFrom[i] ?? "2027-01-01",
  status: "active",
  is_demo: true,
  created_at: `2026-11-${String(i + 1).padStart(2, "0")}T12:00:00Z`,
  property_images: [0, 1, 2, 3].map((offset) => ({ id: `demo-image-${i}-${offset}`, image_url: photos[(i + offset) % photos.length] ?? "" })),
}));
