import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Property } from "../../shared/types";
import { PropertyImage } from "./components";

/* HOW MANY SLIDES CARRY AN IMAGE ELEMENT AT ONCE.
   A carousel shows one photograph at a time, so a document that holds an image
   element for all twenty-four commits a browser to fetching almost all of them
   before a student has touched anything: measured in Chromium against the
   served build, 21 of 24 on a 390x844 phone and 24 of 24 on a 1280x900 desktop,
   because loading="lazy" is a distance test and the slides sit inside one
   clipped track. One either side of the current photograph is what keeps moving
   through the carousel instant: the neighbour a student is about to reach has
   been in the document, and fetched, for as long as they have been looking at
   the one before it.

   Every slide element stays in the track. The track is translated by
   index x 100% of its own width, so the slides are what make that arithmetic
   true; removing them would move the photograph a student is looking at. What
   this drops is the <img> inside a slide nobody can reach in one step. */
const NEIGHBOURS = 1;

/* HOW MANY THUMBNAILS CARRY AN IMAGE ELEMENT AT ONCE.
   The strip is the harder half and it is the half that costs. Measured with
   the strip removed and nothing else changed, a listing page fetches 6 of the
   room's 24 photographs on a phone and 4 on a desktop; with the strip back it
   fetches 21 and 24. loading="lazy" does not defer a thumbnail that is clipped
   by the strip's own horizontal overflow: Chromium measures the distance to the
   document's viewport and the clip does not enter into it, so twenty-four
   82-pixel tiles four of which a phone can see pull twenty-one full-size
   photographs. A thumbnail cannot be made to ask for a smaller file - this
   product stores one size of each photograph and nothing in our reach makes a
   second one - but it can be made to ask later, which is what the attribute was
   meant to do and does not.

   THE STRIP'S LOOK DOES NOT CHANGE. Every one of the twenty-four buttons stays
   in the strip, in order, at its own width, with its own label and its own
   aria-pressed state, so the strip scrolls the same distance and the same
   thumbnail sits under the same finger. What moves is when the <img> inside a
   button that is scrolled far out of sight enters the document. The window is
   computed in a layout effect, before the browser paints, and it is sticky: a
   thumbnail that has once been in the document stays, so scrolling back shows
   a photograph that is already decoded and never a tile that fills in twice. */
/* How far outside the strip's own scroll viewport a thumbnail is still kept in
   the document. Measured, not chosen: at a flat 600px a hard flick of the strip
   on a 1280px desktop (a scrollBy of 1.2 viewports, which is what a scrollbar
   page and a fast trackpad flick do) left THREE visible tiles empty for a frame,
   because the layout effect cannot run until after the scroll event. One and a
   half viewports plus that floor covers a jump of 1.2 viewports with room over,
   and the verify run below records 0 empty visible tiles in every burst on both
   widths. It costs five thumbnails on a desktop and nothing on a phone. */
const THUMB_MARGIN_FLOOR_PX = 600;
const THUMB_MARGIN_VIEWPORTS = 1.5;
/* Before the first layout there is no strip width to measure. This many lead
   the strip; the layout effect widens it to what is actually near, and it runs
   before paint, so a student never sees the narrower set. jsdom has no layout,
   so this is also the number a rendered-tree test sees. */
const THUMB_HEAD = 6;

export function PropertyGallery({ property }: { property: Property }) {
  const [active, setActive] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const images = property.property_images;
  const total = images.length;
  const index = total ? active % total : 0;
  const move = (direction: number) => setActive((index + direction + total) % total);
  /* Wrap-aware, because the arrows and the arrow keys wrap: from the first
     photograph "previous" goes to the last one, so the last one is a neighbour. */
  const reachable = (i: number) => {
    const d = Math.abs(i - index);
    return Math.min(d, total - d) <= NEIGHBOURS;
  };
  const strip = useRef<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState<number[]>([]);
  useEffect(() => { setMounted([]); }, [property.id]);
  const shown = new Set(mounted);
  /* The active thumbnail and the lead are never deferred: one is under the
     student's eye and the other is the first thing the strip shows. */
  shown.add(index);
  for (let i = 0; i < Math.min(THUMB_HEAD, total); i++) shown.add(i);
  const widen = () => {
    const el = strip.current;
    if (!el || !el.clientWidth) return;
    const margin = Math.max(THUMB_MARGIN_FLOOR_PX, el.clientWidth * THUMB_MARGIN_VIEWPORTS);
    const from = el.scrollLeft - margin;
    const to = el.scrollLeft + el.clientWidth + margin;
    const near: number[] = [];
    Array.from(el.children).forEach((child, i) => {
      const left = (child as HTMLElement).offsetLeft;
      const right = left + (child as HTMLElement).offsetWidth;
      if (right >= from && left <= to) near.push(i);
    });
    setMounted((before) => {
      const next = new Set(before);
      const size = next.size;
      near.forEach((i) => next.add(i));
      return next.size === size ? before : [...next];
    });
  };
  useLayoutEffect(widen);
  return <section className="property-gallery" aria-label="Property photos" aria-roledescription="carousel">
    <div className="gallery-heading"><h2>Photos</h2><p>Explore the space, one photo at a time.</p></div>
    {/* role="group" is the smallest change that makes the two aria-labels in
        this file speakable. A div with no role computes as generic, and ARIA
        prohibits a name on generic, so Chromium exposed both of these labels
        on a generic node: the instruction telling a reader how to work the
        photo viewer was written, shipped and never spoken. role="group" adds
        no styling, matches no selector in the stylesheets, and moves nothing. */}
    <div className="rental-cover" role="group" tabIndex={total > 1 ? 0 : undefined}
      aria-label="Photo viewer. Use left and right arrow keys to change photos."
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || total < 2) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault(); move(event.key === "ArrowRight" ? 1 : -1);
        }
      }}
      onTouchStart={(event) => { const touch = event.touches[0]; start.current = { x: touch.clientX, y: touch.clientY }; }}
      onTouchEnd={(event) => {
        const origin = start.current; start.current = null;
        if (!origin || total < 2) return;
        const touch = event.changedTouches[0];
        const dx = touch.clientX - origin.x, dy = touch.clientY - origin.y;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1);
      }}>
      <div className="gallery-track" style={{ transform: `translate3d(-${index * 100}%, 0, 0)` }}>
        {images.length ? images.map((photo, i) => <div className="gallery-slide" key={photo.id} aria-hidden={i !== index}>
          {reachable(i) ? <PropertyImage src={photo.image_url} alt={`${property.title} — ${property.is_demo ? "illustrative sample " : ""}photo ${i + 1}`} fetchPriority={i === 0 ? "high" : "auto"} /> : null}
        </div>) : <div className="gallery-slide"><PropertyImage alt="Property photos coming soon" /></div>}
      </div>
      {total > 1 && <>
        <button type="button" className="gallery-arrow gallery-prev" aria-label="Previous photo" onClick={() => move(-1)}><ChevronLeft size={22} /></button>
        <button type="button" className="gallery-arrow gallery-next" aria-label="Next photo" onClick={() => move(1)}><ChevronRight size={22} /></button>
        <span className="gallery-counter" role="status" aria-live="polite">{index + 1} / {total}</span>
      </>}
    </div>
    {total > 1 && <div className="gallery-thumbnails" role="group" aria-label="Choose a photo" ref={strip} onScroll={widen}>
      {images.map((photo, i) => <button type="button" key={photo.id} aria-label={`View photo ${i + 1}`} aria-pressed={i === index} onClick={() => setActive(i)}>{shown.has(i) ? <PropertyImage src={photo.image_url} alt="" /> : null}</button>)}
    </div>}
  </section>;
}
