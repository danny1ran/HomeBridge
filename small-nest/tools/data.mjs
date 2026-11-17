// Writes assets/js/data.js: the sample homes, campuses, demand areas, origin countries and the
// southern-Ontario map geometry (hand-traced, approximate; lon/lat). Run: node tools/data.mjs
import fs from 'node:fs';
import path from 'node:path';
import { LISTINGS } from './listings.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);

// Approximate sample positions (never real addresses) and the kind of building each home is in.
const PLACE = {
  1: [-79.49, 43.765, 'house'], 2: [-79.362, 43.786, 'lowrise'], 3: [-79.516, 43.781, 'lowrise'],
  4: [-79.905, 43.266, 'house'], 5: [-79.873, 43.229, 'house'], 6: [-79.932, 43.254, 'house'],
  7: [-79.406, 43.671, 'victorian'], 8: [-79.368, 43.655, 'lowrise'], 9: [-79.44, 43.64, 'shopfront'],
  10: [-79.652, 43.556, 'house'], 11: [-79.638, 43.593, 'tower'], 12: [-79.676, 43.535, 'house'],
  13: [-80.553, 43.489, 'townhouse'], 14: [-80.523, 43.479, 'lowrise'], 15: [-80.537, 43.459, 'house'],
};

// Sample reviews: clearly labelled on the site as illustrative, not real Google reviews.
const REVIEWS = {
  1: { rating: 4.7, count: 3, items: [
    ['Minh A.', 5, 'The virtual viewing showed every room live, and the host answered all my questions about utilities.'],
    ['Jordan P.', 5, 'Quiet house, big desk, ten minutes to campus by bus.'],
    ['Sara K.', 4, 'Good room. The shared kitchen gets busy in the evenings.'],
  ] },
  4: { rating: 4.5, count: 2, items: [
    ['Huy T.', 5, 'Lowest price I found near McMaster and the house rules were clear from the start.'],
    ['Emma L.', 4, 'Sharing took some getting used to, but the housemates were respectful.'],
  ] },
  7: { rating: 4.8, count: 3, items: [
    ['Linh N.', 5, 'Beautiful old house. The host sent the lease to read before I paid anything.'],
    ['Arjun S.', 5, 'Walkable to campus and the library.'],
    ['Chloe W.', 4, 'Stairs are steep, but the room is bright.'],
  ] },
  11: { rating: 4.3, count: 2, items: [
    ['Bao V.', 4, 'Modern building and in-suite laundry. Parking costs extra.'],
    ['Mia R.', 5, 'Easy viewing over video and a fair lease.'],
  ] },
  13: { rating: 4.6, count: 2, items: [
    ['Khanh D.', 5, 'Friendly housemates and bike storage, which I used every day.'],
    ['Leo M.', 4, 'Room is on the small side, the desk is great.'],
  ] },
};

// Interior photos (Unsplash licence, the same ones the client's current site uses). Shown as "illustrative photos".
const PH = { bed: '1505693416388-ac5ce068fe85', studio: '1522708323590-d24dbb6b0267', l1: '1600210492486-724fe5c67fb0', l2: '1600566753086-00f18fb6b3ea', l3: '1600607687939-ce8a6c25118c', l4: '1616486338812-3dadae4b4ace' };
function photos(l) {
  if (l.type === 'Private room') return [PH.bed, PH.l4, PH.studio];
  if (l.type === 'Shared room') return [PH.bed, PH.studio, PH.l4];
  if (l.type === 'Studio') return [PH.studio, PH.bed, PH.l3];
  const cover = { 3: PH.l2, 6: PH.l1, 11: PH.l3, 15: PH.l4 }[l.id] || PH.l1;
  return [cover, PH.bed, PH.studio];
}

const CAMPUSES = [
  { name: 'York University', short: 'York', city: 'North York', at: [-79.502, 43.773] },
  { name: 'Seneca Polytechnic', short: 'Seneca', city: 'North York', at: [-79.349, 43.795] },
  { name: 'University of Toronto', short: 'U of T', city: 'Toronto', at: [-79.395, 43.663] },
  { name: 'Toronto Metropolitan University', short: 'TMU', city: 'Toronto', at: [-79.379, 43.658] },
  { name: 'University of Toronto Mississauga', short: 'UTM', city: 'Mississauga', at: [-79.663, 43.548] },
  { name: 'Sheridan College', short: 'Sheridan', city: 'Mississauga', at: [-79.646, 43.59] },
  { name: 'McMaster University', short: 'McMaster', city: 'Hamilton', at: [-79.919, 43.262] },
  { name: 'Mohawk College', short: 'Mohawk', city: 'Hamilton', at: [-79.888, 43.236] },
  { name: 'University of Waterloo', short: 'Waterloo', city: 'Waterloo', at: [-80.544, 43.472] },
  { name: 'Wilfrid Laurier University', short: 'Laurier', city: 'Waterloo', at: [-80.527, 43.474] },
];

// Illustrative demand areas (sample data, labelled as such on the site): radius in km, level 1-3.
const ZONES = [
  { id: 'uoft', name: 'Downtown Toronto', near: 'University of Toronto and TMU', at: [-79.39, 43.662], r: 3.2, level: 3 },
  { id: 'york', name: 'York University Heights', near: 'York University', at: [-79.5, 43.772], r: 2.6, level: 2 },
  { id: 'seneca', name: 'Newnham', near: 'Seneca Polytechnic', at: [-79.35, 43.795], r: 1.8, level: 1 },
  { id: 'mac', name: 'Westdale and Ainslie Wood', near: 'McMaster University', at: [-79.917, 43.261], r: 2.2, level: 3 },
  { id: 'mohawk', name: 'Hamilton Mountain', near: 'Mohawk College', at: [-79.885, 43.234], r: 1.6, level: 1 },
  { id: 'uw', name: 'Northdale', near: 'Waterloo and Laurier', at: [-80.535, 43.474], r: 2.4, level: 3 },
  { id: 'utm', name: 'Erindale', near: 'UTM and Sheridan', at: [-79.655, 43.565], r: 2.4, level: 2 },
];

const CITIES = {
  'North York': { at: [-79.43, 43.77], box: [-79.6, 43.71, -79.28, 43.84] },
  Toronto: { at: [-79.39, 43.655], box: [-79.5, 43.61, -79.3, 43.71] },
  Mississauga: { at: [-79.65, 43.565], box: [-79.76, 43.5, -79.56, 43.63] },
  Hamilton: { at: [-79.9, 43.25], box: [-80.0, 43.2, -79.8, 43.3] },
  Waterloo: { at: [-80.535, 43.47], box: [-80.62, 43.43, -80.46, 43.52] },
};

const COUNTRIES = [
  { id: 'vn', name: 'Vietnam', city: 'Hà Nội', at: [105.85, 21.03], tz: 'Asia/Ho_Chi_Minh' },
  { id: 'in', name: 'India', city: 'New Delhi', at: [77.21, 28.61], tz: 'Asia/Kolkata' },
  { id: 'cn', name: 'China', city: 'Beijing', at: [116.4, 39.9], tz: 'Asia/Shanghai' },
  { id: 'ph', name: 'Philippines', city: 'Manila', at: [120.98, 14.6], tz: 'Asia/Manila' },
  { id: 'kr', name: 'South Korea', city: 'Seoul', at: [126.98, 37.57], tz: 'Asia/Seoul' },
  { id: 'np', name: 'Nepal', city: 'Kathmandu', at: [85.32, 27.72], tz: 'Asia/Kathmandu' },
  { id: 'bd', name: 'Bangladesh', city: 'Dhaka', at: [90.41, 23.81], tz: 'Asia/Dhaka' },
  { id: 'pk', name: 'Pakistan', city: 'Karachi', at: [67.0, 24.86], tz: 'Asia/Karachi' },
  { id: 'ng', name: 'Nigeria', city: 'Lagos', at: [3.38, 6.52], tz: 'Africa/Lagos' },
  { id: 'br', name: 'Brazil', city: 'São Paulo', at: [-46.63, -23.55], tz: 'America/Sao_Paulo' },
  { id: 'mx', name: 'Mexico', city: 'Mexico City', at: [-99.13, 19.43], tz: 'America/Mexico_City' },
  { id: 'gb', name: 'United Kingdom', city: 'London', at: [-0.13, 51.51], tz: 'Europe/London' },
  { id: 'ca', name: 'Already in Canada', city: 'Toronto', at: [-79.38, 43.65], tz: 'America/Toronto' },
];

// Southern Ontario, traced by hand at about 1-3 km accuracy. Good enough for "approximate area" maps.
const MAP = {
  frame: [-80.95, 42.72, -78.75, 44.12],
  water: [
    { name: 'Lake Ontario', label: [-79.0, 43.55], pts: [[-78.3, 43.93], [-78.6, 43.9], [-78.86, 43.86], [-79.0, 43.83], [-79.09, 43.8], [-79.13, 43.785], [-79.2, 43.725], [-79.26, 43.68], [-79.33, 43.645], [-79.36, 43.632], [-79.38, 43.628], [-79.42, 43.625], [-79.47, 43.628], [-79.52, 43.598], [-79.58, 43.55], [-79.63, 43.5], [-79.67, 43.445], [-79.71, 43.39], [-79.76, 43.345], [-79.79, 43.31], [-79.78, 43.27], [-79.74, 43.235], [-79.66, 43.21], [-79.56, 43.2], [-79.46, 43.19], [-79.37, 43.185], [-79.26, 43.2], [-79.17, 43.235], [-79.07, 43.265], [-79.0, 43.28], [-78.85, 43.32], [-78.6, 43.37], [-78.3, 43.38]] },
    { name: 'Hamilton Harbour', pts: [[-79.79, 43.31], [-79.83, 43.302], [-79.87, 43.287], [-79.892, 43.276], [-79.874, 43.264], [-79.83, 43.268], [-79.786, 43.282]] },
    { name: 'Lake Erie', label: [-79.85, 42.76], pts: [[-78.88, 42.89], [-79.0, 42.872], [-79.1, 42.862], [-79.25, 42.876], [-79.4, 42.862], [-79.58, 42.858], [-79.75, 42.83], [-79.9, 42.82], [-80.06, 42.795], [-80.2, 42.785], [-80.3, 42.73], [-80.38, 42.665], [-80.5, 42.625], [-80.7, 42.64], [-80.95, 42.66], [-81.3, 42.66], [-81.3, 42.3], [-78.8, 42.3], [-78.8, 42.86]] },
  ],
  us: [[-79.063, 43.262], [-79.05, 43.15], [-79.07, 43.08], [-78.99, 43.03], [-78.93, 42.92], [-78.88, 42.89], [-78.8, 42.86], [-78.3, 42.86], [-78.3, 43.38], [-78.6, 43.37], [-78.85, 43.32], [-79.0, 43.28]],
  rivers: [
    [[-79.063, 43.262], [-79.05, 43.15], [-79.07, 43.08], [-78.99, 43.03], [-78.93, 42.92]],
    [[-80.49, 43.62], [-80.46, 43.5], [-80.4, 43.43], [-80.32, 43.36], [-80.29, 43.22], [-80.26, 43.13], [-80.12, 43.05], [-79.96, 42.98], [-79.6, 42.86]],
  ],
  roads: [
    { name: '401', pts: [[-80.95, 43.1], [-80.75, 43.14], [-80.55, 43.3], [-80.45, 43.4], [-80.3, 43.42], [-80.1, 43.46], [-79.92, 43.51], [-79.78, 43.56], [-79.68, 43.615], [-79.6, 43.67], [-79.5, 43.718], [-79.4, 43.73], [-79.3, 43.762], [-79.2, 43.792], [-79.08, 43.832], [-78.9, 43.882], [-78.75, 43.91]] },
    { name: 'QEW', pts: [[-79.48, 43.625], [-79.6, 43.565], [-79.7, 43.455], [-79.79, 43.35], [-79.775, 43.275], [-79.7, 43.222], [-79.5, 43.192], [-79.3, 43.172], [-79.15, 43.13], [-79.1, 43.06], [-79.0, 42.95], [-78.93, 42.912]] },
    { name: '403', pts: [[-80.75, 43.145], [-80.5, 43.152], [-80.26, 43.152], [-80.05, 43.2], [-79.93, 43.24], [-79.87, 43.27], [-79.81, 43.335], [-79.72, 43.45], [-79.685, 43.56], [-79.65, 43.62]] },
    { name: '400', pts: [[-79.535, 43.72], [-79.55, 43.85], [-79.6, 44.0], [-79.66, 44.12]] },
  ],
  places: [
    ['Toronto', -79.38, 43.648, 1], ['Mississauga', -79.66, 43.59, 1], ['Hamilton', -79.87, 43.25, 1], ['Waterloo', -80.52, 43.465, 1], ['North York', -79.41, 43.768, 1],
    ['Brampton', -79.76, 43.73, 0], ['Oakville', -79.69, 43.468, 0], ['Burlington', -79.8, 43.33, 0], ['Guelph', -80.25, 43.545, 0], ['Kitchener', -80.49, 43.44, 0],
    ['Cambridge', -80.31, 43.36, 0], ['Brantford', -80.26, 43.14, 0], ['St. Catharines', -79.24, 43.16, 0], ['Niagara Falls', -79.09, 43.09, 0], ['Oshawa', -78.86, 43.9, 0], ['Milton', -79.88, 43.52, 0], ['Markham', -79.34, 43.86, 0],
  ],
};

const listings = LISTINGS.map((l) => {
  const [lon, lat, building] = PLACE[l.id];
  return {
    id: l.id, title: l.title, type: l.type, city: l.city, campus: l.campus, beds: l.beds, baths: l.baths,
    price: l.price, available: l.available, area: l.area, host: l.host, about: l.about,
    amenities: l.amen, slots: l.slots, at: [lon, lat], building, reviews: REVIEWS[l.id] || null, photos: photos(l),
  };
});

const data = { listings, campuses: CAMPUSES, zones: ZONES, cities: CITIES, countries: COUNTRIES, map: MAP };
fs.writeFileSync(path.join(here, '..', 'assets', 'js', 'data.js'),
  '// RabbitNest preview data. Every home, review and demand figure is FICTIONAL sample data.\nwindow.RN_DATA=' + JSON.stringify(data) + ';\n');
console.log('listings', listings.length);
