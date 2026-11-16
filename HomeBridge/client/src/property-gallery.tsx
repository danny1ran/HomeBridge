import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Property } from "../../shared/types";
import { PropertyImage } from "./components";

export function PropertyGallery({ property }: { property: Property }) {
  const [active, setActive] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const images = property.property_images;
  const total = images.length;
  const index = total ? active % total : 0;
  const move = (direction: number) => setActive((index + direction + total) % total);
  return <section className="property-gallery" aria-label="Property photos" aria-roledescription="carousel">
    <div className="gallery-heading"><h2>Photos</h2><p>Explore the space, one photo at a time.</p></div>
    <div className="rental-cover" tabIndex={total > 1 ? 0 : undefined}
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
          <PropertyImage src={photo.image_url} alt={`${property.title} — ${property.is_demo ? "illustrative sample " : ""}photo ${i + 1}`} fetchPriority={i === 0 ? "high" : "auto"} />
        </div>) : <div className="gallery-slide"><PropertyImage alt="Property photo unavailable" /></div>}
      </div>
      {property.is_demo && <span className="rental-demo-label">Illustrative sample photos</span>}
      {total > 1 && <>
        <button type="button" className="gallery-arrow gallery-prev" aria-label="Previous photo" onClick={() => move(-1)}><ChevronLeft size={22} /></button>
        <button type="button" className="gallery-arrow gallery-next" aria-label="Next photo" onClick={() => move(1)}><ChevronRight size={22} /></button>
        <span className="gallery-counter" role="status" aria-live="polite">{index + 1} / {total}</span>
      </>}
    </div>
    {total > 1 && <div className="gallery-thumbnails" aria-label="Choose a photo">
      {images.map((photo, i) => <button type="button" key={photo.id} aria-label={`View photo ${i + 1}`} aria-pressed={i === index} onClick={() => setActive(i)}><PropertyImage src={photo.image_url} alt="" /></button>)}
    </div>}
    {property.is_demo && <p className="gallery-note">Sample interiors for demonstration; these photos do not depict one verified rental.</p>}
  </section>;
}
