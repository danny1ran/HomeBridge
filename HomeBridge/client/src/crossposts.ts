export {adLink} from "../../shared/ad-links";
export type Entry = {
  url: string;
  rent: number;
  checked: string;
  previous?: number;
};

export function recordRent(list: Entry[], url: string, rent: number): Entry[] {
  const old = list.find((item) => item.url === url);
  const previous = old?.rent === rent ? old.previous : old?.rent;
  return [
    { url, rent, previous, checked: new Date().toISOString() },
    ...list.filter((item) => item.url !== url),
  ];
}
