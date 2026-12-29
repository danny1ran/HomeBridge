export interface Property {
  id: string;
  landlord_id: string;
  title: string;
  description: string;
  city: string;
  kijiji_url?: string | null;
  marketplace_url?: string | null;
  ad_prices?: {url:string;rent:number;observed_at:string}[];
  latitude?: number | null;
  longitude?: number | null;
  province: string;
  university: string;
  address: string;
  monthly_rent: number;
  room_type: string;
  bedrooms: number;
  bathrooms: number;
  amenities: string[];
  available_from: string;
  status: "active" | "unavailable" | "archived";
  is_demo: boolean;
  created_at: string;
  property_images: { id: string; image_url: string; storage_path?: string }[];
}
export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: "student" | "landlord";
  preferred_timezone: string;
}
export interface Slot {
  id: string;
  start_time: string;
  end_time: string;
  viewing_type: "virtual" | "in-person";
  meeting_url?: string;
  removed?: boolean;
}
export interface Appointment extends Slot {
  status: "confirmed" | "cancelled" | "completed";
  property_id: string;
  // What the listing said when the viewing was booked. The agreement, kept.
  title: string;
  address: string;
  // What the listing says now, so a change can be pointed out rather than
  // quietly swapped in. Absent on a server that has not run 004.
  current_title?: string;
  current_address?: string;
  student_name: string;
  student_email: string;
  cancelled_by?: string | null;
  cancelled_at?: string | null;
}
