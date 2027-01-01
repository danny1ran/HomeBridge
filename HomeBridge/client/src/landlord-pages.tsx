import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Plus, CalendarDays, Pencil, Trash2, Upload } from "lucide-react";
import type { Property, Slot } from "../../shared/types";
import {
  api,
  dateTime,
  Loading,
  message,
  money,
  Notice,
  supabase,
  useAskedInPlace,
  useAuth,
  useLanding,
  useLoad,
} from "./lib";
import { DashboardNav, Empty } from "./components";
import { propertySchema } from "../../shared/validation";
import { IMAGE_EXTENSIONS, sniffImageType } from "../../shared/image-sniff";
import { hasBookableTime, hasMapPin } from "./listing-views";
import {
  imageCeilingRefusal,
  isStorageRefusal,
  LISTING_IMAGE_CEILING,
  NOTHING_UPLOADED,
  UPLOAD_FAILED,
  UPLOAD_REFUSED_UNEXPLAINED,
} from "./image-ceiling";
import { CAMPUSES } from "./uni/campuses";
import { isServedCity, SERVED_CITIES, servedCityList } from "../../shared/cities";
import { PinPicker } from "./pin-picker";
import { carriedFormError, photographRefusal } from "./photograph-refusal";
export function Listings() {
  const { data, error, loading } = useLoad(
    () => api<Property[]>("/listings"),
    [],
  );
  return (
    <div className="page">
      <DashboardNav />
      <div className="section-heading">
        <div>
          <p className="eyebrow">SPACES FOR FRESH STARTS</p>
          <h1>Your properties.</h1>
        </div>
        <Link className="button" to="/listings/new">
          <Plus size={17} />
          Create a listing
        </Link>
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <Notice error>{error}</Notice>
      ) : data?.length ? (
        <div className="listing-grid">
          {data.map((p) => (
            <article className="listing-card" key={p.id}>
              <img
                src={p.property_images[0]?.image_url || "/room.svg"}
                alt={p.title}
              />
              <div>
                <span className="tag">{p.status}</span>
                {hasMapPin(p) ? null : (
                  <span className="tag">Not on the map</span>
                )}
                {/*
                  Only on a listing that is published. An owner who archived a
                  home on purpose does not need telling that nobody can book
                  it. The map-pin tag above does not make that distinction and
                  arguably should; that is his card's own behaviour beside ours
                  and is reported rather than changed here.
                */}
                {p.status !== "active" || hasBookableTime(p) ? null : (
                  <span className="tag">No viewing times</span>
                )}
                <h2 className="card-title">{p.title}</h2>
                <p>
                  {money(p.monthly_rent)} / month · {p.city}
                </p>
                {hasMapPin(p) ? null : (
                  <p>
                    This listing has no map pin, so students browsing the map
                    cannot see it. Open it and click the map where the home is.
                  </p>
                )}
                {p.status !== "active" || hasBookableTime(p) ? null : (
                  <p>
                    This listing has no viewing time left, so a student who
                    opens it cannot book anything. Add one under Viewing times.
                  </p>
                )}
                <div className="listing-actions">
                  <Link className="text-link" to={`/listings/${p.id}/edit`}>
                    <Pencil size={15} />
                    {hasMapPin(p) ? "Edit listing" : "Add the map pin"}
                  </Link>
                  <Link
                    className="text-link"
                    to={`/listings/${p.id}/availability`}
                  >
                    <CalendarDays size={15} />
                    Viewing times
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Empty
          title="Your first listing starts here."
          link="/listings/new"
          label="Create a listing"
        >
          Give students a clear picture of the space you have to offer.
        </Empty>
      )}
    </div>
  );
}
/**
 * How many files this listing's folder already holds, or null when the bucket
 * would not say.
 *
 * It counts the same objects 016's trigger counts, in the same folder, which is
 * why it can speak for the ceiling. It does NOT count property_images rows:
 * measured on the local stack, that folder held 24 objects while the table held
 * 0 rows for the same listing, because 001's https-only check refuses the row
 * on an http install. The rows are what the page shows; the objects are what
 * the rule is about.
 *
 * Null, not 0, when the list fails. An upload then goes ahead and meets the
 * trigger, which is the backstop doing its job, and the caller says only what
 * it knows.
 */
async function countListingFolder(folder: string): Promise<number | null> {
  const listed = await supabase!.storage
    .from("property-images")
    .list(folder, { limit: 100 });
  if (listed.error || !listed.data) return null;
  // Every entry, with nothing filtered out, because 016's trigger counts every
  // row whose name is under this folder and the number here has to be the
  // number that will refuse the upload. A filter that looked more like "the
  // photographs on the page" - skipping a zero-byte .emptyFolderPlaceholder,
  // say - would count 23 where the trigger counts 24, and then the pre-flight
  // would pass and the landlord would meet the raw sentence again, which is
  // the whole defect. Agreeing with the enforcer matters more than the noun.
  return listed.data.length;
}
export function PropertyForm() {
  const { id } = useParams();
  const nav = useNavigate();
  // Carried across the navigation below, because that navigation REMOUNTS this
  // component: /listings/new and /listings/:id/edit are two different <Route>
  // elements in main.tsx, so React tears the form down and builds a new one,
  // and a sentence in useState does not survive it. Measured on the served
  // build on 30 December 2026: a landlord who attached one photograph to a new
  // listing was moved to "Edit your listing." with the photograph gone and
  // `document.querySelector(".notice.error")` null. They were told nothing at
  // all. supply-evidence/report-photograph.json holds the run.
  const carried = carriedFormError(useLocation().state);
  const { profile } = useAuth();
  const { data, loading, error, reload } = useLoad(
    () =>
      id
        ? api<Property[]>("/listings").then(
            (p) => p.find((x) => x.id === id) || null,
          )
        : Promise.resolve(null),
    [id],
  );
  const [busy, setBusy] = useState(false),
    [formError, setFormError] = useState(carried),
    [feedback, setFeedback] = useState(""),
    [files, setFiles] = useState<File[]>([]),
    [remove, setRemove] = useState(""),
    [photoGone, setPhotoGone] = useState(false),
    [sent, setSent] = useState(0),
    [city, setCity] = useState("");
  const photoQuestion = useAskedInPlace<HTMLSpanElement>(remove);
  const photoLanding = useLanding(photoGone);
  /* What the landlord typed when it is not a city the product searches by, and
     "" when it is one or when the field is empty. Nothing was told to him
     before: the column is free text validated against nothing, so one typo put
     a listing where no city chip, city card or city filter could reach it. */
  const typedCity = city || data?.city || "";
  const unservedCity =
    typedCity.trim().length >= 2 && !isServedCity(typedCity)
      ? typedCity.trim()
      : "";
  // Somewhere for the carried sentence to land, the same way a refused sign-in
  // is given somewhere to land in account-pages.tsx. The form it arrives on is
  // long: measured at 390 x 844 on the served build, the notice sits below the
  // whole listing form and a landlord dropped at the top of "Edit your
  // listing." never meets it. Focus, not a scroll call, because `Notice`
  // already takes a landing ref and already sets tabIndex on it, so this adds
  // no element, no rule and no pixel.
  const refusal = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (carried && !loading) refusal.current?.focus();
  }, [carried, loading]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setFormError("");
    setFeedback("");
    setPhotoGone(false);
    let savedId = id;
    try {
      const values = propertySchema.parse({
        ...Object.fromEntries(f),
        amenities: String(f.get("amenities"))
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean),
      });
      const p = await api<Property>(id ? `/properties/${id}` : "/properties", {
        method: id ? "PATCH" : "POST",
        body: JSON.stringify(values),
      });
      savedId = p.id;
      const folder = `${profile!.id}/${p.id}`;
      // Before a byte is sent. The trigger that holds this ceiling cannot say
      // why it refused: Supabase Storage keeps a refusal's `message` and throws
      // its `detail` away, so 016's own sentence has never reached a screen.
      // Counting here is the only place the sentence can be ours AND arrive.
      if (files.length) {
        const already = await countListingFolder(folder);
        const refusal =
          already === null ? null : imageCeilingRefusal(already, files.length);
        if (refusal) throw new Error(refusal + NOTHING_UPLOADED);
      }
      for (const file of files) {
        // What the file says it is comes from its name. What it is comes from
        // its first bytes, and the bucket is public, so read those instead.
        const sniffed = sniffImageType(
          new Uint8Array(await file.slice(0, 16).arrayBuffer()),
        );
        if (!sniffed)
          throw new Error(
            `${file.name} is not a JPEG, PNG or WebP image. Renaming a file does not change what is inside it; export it as an image and try again.`,
          );
        const path = `${profile!.id}/${p.id}/${crypto.randomUUID()}.${IMAGE_EXTENSIONS[sniffed]}`;
        const upload = await supabase!.storage
          .from("property-images")
          .upload(path, file, { contentType: sniffed, upsert: false });
        // The backstop fired, or something else refused the row. Storage says
        // the same sentence for all of them, so the sentence decides nothing:
        // count the folder again and let the number decide. The race this
        // catches is real, a second tab uploading between the count above and
        // this upload, and it is exactly the case the trigger exists for.
        if (upload.error) {
          if (!isStorageRefusal(upload.error)) throw new Error(UPLOAD_FAILED);
          const now = await countListingFolder(folder);
          throw new Error(
            now !== null && now >= LISTING_IMAGE_CEILING
              ? imageCeilingRefusal(now, 1)!
              : UPLOAD_REFUSED_UNEXPLAINED,
          );
        }
        try {
          await api(`/properties/${p.id}/images`, {
            method: "POST",
            body: JSON.stringify({ storage_path: path }),
          });
        } catch (e) {
          await supabase!.storage.from("property-images").remove([path]);
          throw e;
        }
      }
      setFiles([]);
      setSent((n) => n + 1);
      if (!id) nav(`/listings/${p.id}/availability`);
      else {
        setFeedback("Listing saved.");
        reload();
      }
    } catch (e) {
      setFormError(message(e));
      if (!id && savedId) {
        // In the navigation, not in state: see `carried` above.
        nav(`/listings/${savedId}/edit`, {
          state: { formError: photographRefusal(message(e)) },
        });
      }
    } finally {
      setBusy(false);
    }
  }
  async function deleteImage(imageId: string) {
    setBusy(true);
    setPhotoGone(false);
    try {
      await api(`/images/${imageId}`, { method: "DELETE" });
      setPhotoGone(true);
    } catch (e) {
      setFormError(message(e));
    } finally {
      // Reloaded either way, and this comment described the opposite order
      // until The route asks the bucket FIRST and changes nothing
      // until the file is given up, so on a failure the photograph is still on
      // the listing and the reload is what redraws it there. The notice above
      // says the same thing in words; a gallery that quietly dropped the photo
      // would contradict it.
      setRemove("");
      reload();
      setBusy(false);
    }
  }
  /* Only while there is no form for THIS listing yet. Removing a photograph
     reloads the listing, and replacing the form during that reload threw away
     everything the owner had typed and not saved. */
  const noFormYet = !data || data.id !== id;
  if (loading && noFormYet) return <Loading />;
  if (error && noFormYet) return <Notice error>{error}</Notice>;
  if (id && !data)
    return (
      <div className="page">
        <Empty
          title="Listing not found."
          link="/listings"
          label="Your listings"
        >
          You can only edit properties you own.
        </Empty>
      </div>
    );
  return (
    <div className="page">
      <DashboardNav />
      <div className="narrow left wide">
        <p className="eyebrow">MAKE A GOOD FIRST IMPRESSION</p>
        <h1>{id ? "Edit your listing." : "A home worth sharing."}</h1>
        <p className="subtitle">
          Add clear details, honest photos, and a little personality.
        </p>
        <form className="form-stack panel" onSubmit={submit}>
          <label>
            Listing title
            <input
              name="title"
              required
              minLength={5}
              maxLength={120}
              defaultValue={data?.title}
            />
          </label>
          <label>
            Description
            <textarea
              name="description"
              required
              minLength={20}
              maxLength={5000}
              rows={5}
              defaultValue={data?.description}
            />
          </label>
          <div className="form-grid">
            <label>
              City
              {/* NO DEFAULT. It was "North York", which was harmless while the
                  product named two cities and the other one was Hamilton, and
                  is a trap at five: a Toronto landlord who did not change it
                  published a Toronto home in North York, with the pin map
                  opened over North York, and nothing told him. An empty
                  required field asks the question instead of answering it
                  wrongly, and the list below makes typing one of the five
                  cities one keystroke rather than a guess at its spelling. The
                  field stays free text: a landlord in a city RabbitNest does
                  not search by can still publish, which is what campuses.ts
                  says the column is for. */}
              <input
                name="city"
                required
                list="served-cities"
                defaultValue={data?.city || ""}
                onChange={(e) => setCity(e.target.value)}
              />
              <datalist id="served-cities">
                {SERVED_CITIES.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <small>
                Students browse by {servedCityList()}.
              </small>
              {unservedCity && (
                <small role="status">
                  RabbitNest does not search by &ldquo;{unservedCity}&rdquo;.
                  You can still publish here, but a student browsing by city
                  will not find this home. Check the spelling, or pick the
                  nearest of {servedCityList()}.
                </small>
              )}
            </label>
            <label>
              Province
              <input
                name="province"
                required
                defaultValue={data?.province || "Ontario"}
              />
            </label>
            <label>
              Nearby university
              <select name="university" defaultValue={data?.university || ""}>
                <option value="">Not specified</option>
                {/* Every campus the product names, read from uni/campuses.ts.
                    This field used to hold its own copy of four names, so a home
                    beside U of T, TMU, Waterloo, Sheridan, Laurier or U of T
                    Mississauga could not say which campus it was near, however
                    loudly the homepage named that campus. */}
                {CAMPUSES.map((campus) => (
                  <option key={campus.name}>{campus.name}</option>
                ))}
              </select>
            </label>
            <label>
              Address
              <input
                name="address"
                required
                minLength={5}
                defaultValue={data?.address}
              />
              <small>Shown publicly in your listing.</small>
            </label>
            <label>
              Monthly rent (CAD)
              <input
                name="monthly_rent"
                type="number"
                min={1}
                max={50000}
                required
                defaultValue={data?.monthly_rent}
              />
            </label>
            <label>
              Room type
              <select
                name="room_type"
                defaultValue={data?.room_type || "Private room"}
              >
                {[
                  "Private room",
                  "Shared room",
                  "Studio",
                  "Entire apartment",
                ].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Bedrooms
              <input
                name="bedrooms"
                type="number"
                min={0}
                max={20}
                required
                defaultValue={data?.bedrooms ?? 1}
              />
            </label>
            <label>
              Bathrooms
              <input
                name="bathrooms"
                type="number"
                min={0.5}
                max={20}
                step={0.5}
                required
                defaultValue={data?.bathrooms ?? 1}
              />
            </label>
            <label>
              Available from
              <input
                name="available_from"
                type="date"
                required
                defaultValue={data?.available_from}
              />
            </label>
            <label>
              Listing status
              <select name="status" defaultValue={data?.status || "active"}>
                <option value="active">Active — visible in search</option>
                <option value="unavailable">
                  Unavailable — hidden from search
                </option>
                <option value="archived">
                  Archived — retired, past appointments kept
                </option>
              </select>
            </label>
          </div>
          <fieldset className="form-fieldset">
            <legend>Same listing on other sites</legend>
            <p>Optional. Only link your own ads for this exact home. These links will be public. Automatic prices require a connected feed.</p>
            <label>Kijiji ad URL<input type="url" name="kijiji_url" maxLength={1500} defaultValue={data?.kijiji_url || ""} placeholder="https://www.kijiji.ca/v-…" /></label>
            <label>Facebook Marketplace ad URL<input type="url" name="marketplace_url" maxLength={1500} defaultValue={data?.marketplace_url || ""} placeholder="https://www.facebook.com/marketplace/item/…" /></label>
          </fieldset>
          <fieldset className="form-fieldset">
            <legend>Map pin</legend>
            {/* Whatever the city field shows, including nothing. It used to be
                handed "North York" when the field was empty, so the map opened
                over a city the landlord had not typed. */}
            <PinPicker
              city={city || data?.city || ""}
              latitude={data?.latitude}
              longitude={data?.longitude}
            />
          </fieldset>
          <label>
            Amenities (comma separated)
            <input
              name="amenities"
              defaultValue={data?.amenities.join(", ") || "Wi-Fi, Laundry"}
              placeholder="Wi-Fi, Laundry, Furnished"
            />
          </label>
          <Notice>
            Making a listing unavailable prevents new bookings. Existing
            appointments remain on your calendar; cancel them individually if
            needed.
          </Notice>
          <label className="upload-label">
            <Upload size={22} />
            Property photos
            <input
              // A new input once the files are sent: the form now survives the
              // reload, and an old one would go on naming files already saved.
              key={sent}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(e) => {
                const selected = Array.from(e.target.files || []);
                if (
                  selected.some((f) => f.size > 5 * 1024 * 1024) ||
                  selected.length > 8
                ) {
                  setFormError("Choose at most 8 images, each under 5 MB.");
                  e.target.value = "";
                  setFiles([]);
                  return;
                }
                setFiles(selected);
                setFormError("");
              }}
            />
            <small>
              JPEG, PNG, or WebP · up to 5 MB each · {files.length} selected
            </small>
          </label>
          {data?.property_images.length ? (
            <div className="image-editor">
              {data.property_images.map((i) => (
                <div key={i.id}>
                  <img src={i.image_url} alt="Uploaded property photo" />
                  {remove === i.id ? (
                    <>
                      <span ref={photoQuestion} tabIndex={-1} className="asked-in-place">
                        Remove photo?
                      </span>
                      <button
                        type="button"
                        className="text-button"
                        disabled={busy}
                        onClick={() => deleteImage(i.id)}
                      >
                        Confirm removal
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setRemove("")}
                      >
                        Keep
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      id={`ask-${i.id}`}
                      className="text-button"
                      onClick={() => setRemove(i.id)}
                    >
                      <Trash2 size={14} />
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : null}
          {photoGone && <Notice landing={photoLanding}>That photo is removed.</Notice>}
          {error && <Notice error>{error}</Notice>}
          {formError && (
            <Notice error landing={refusal}>
              {formError}
            </Notice>
          )}
          {feedback && <Notice>{feedback}</Notice>}
          <div className="form-actions">
            <button className="button" disabled={busy}>
              {busy
                ? "Saving your listing…"
                : id
                  ? "Save changes"
                  : "Create listing & add viewings"}
            </button>
            <Link className="text-link" to="/listings">
              Back to listings
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
const localInput = (value: string) => {
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};
export function Availability() {
  const { id } = useParams();
  const { profile } = useAuth();
  const { data, error, loading, reload } = useLoad(
    () => api<Slot[]>(`/listings/${id}/slots`),
    [id],
  );
  const [editing, setEditing] = useState<Slot | null>(null),
    [pending, setPending] = useState(""),
    [busy, setBusy] = useState(false),
    [actionError, setActionError] = useState(""),
    [success, setSuccess] = useState(""),
    [timeGone, setTimeGone] = useState(false),
    [removeError, setRemoveError] = useState(""),
    [editSaved, setEditSaved] = useState(false);
  /* On a phone the form sits above the list, so Edit has to take the owner to
     it, and Cancel edit has to bring them back to the time they came from. */
  const editHeading = useAskedInPlace<HTMLHeadingElement>(editing ? `edit-${editing.id}` : "");
  const timeQuestion = useAskedInPlace<HTMLSpanElement>(pending);
  const timeLanding = useLanding(timeGone);
  const removeRefusal = useLanding(Boolean(removeError));
  const savedLanding = useLanding(editSaved);
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form);
    setBusy(true);
    setActionError("");
    setSuccess("");
    setTimeGone(false);
    setEditSaved(false);
    try {
      await api(editing ? `/slots/${editing.id}` : "/slots", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({
          property_id: id,
          start_time: new Date(String(f.get("start"))).toISOString(),
          end_time: new Date(String(f.get("end"))).toISOString(),
          viewing_type: f.get("type"),
          meeting_url: f.get("url"),
        }),
      });
      setEditSaved(Boolean(editing));
      setEditing(null);
      form.reset();
      setSuccess("Viewing availability saved.");
      reload();
    } catch (e) {
      setActionError(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    setRemoveError("");
    setSuccess("");
    setTimeGone(false);
    try {
      await api(`/slots/${pending}`, { method: "DELETE" });
      // The form must not go on editing a time that no longer exists.
      if (editing?.id === pending) setEditing(null);
      setPending("");
      setTimeGone(true);
      reload();
    } catch (e) {
      setRemoveError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page">
      <DashboardNav />
      <p className="eyebrow">OPEN YOUR CALENDAR</p>
      <h1>Make time for a viewing.</h1>
      <p className="subtitle">
        Publish times students can reserve for this property.
      </p>
      <div className="availability-grid">
        <form
          className="form-stack panel"
          key={editing?.id || "new"}
          onSubmit={submit}
        >
          <h2 ref={editHeading} tabIndex={-1} className="asked-in-place">
            {editing ? "Edit viewing time" : "Add a viewing time"}
          </h2>
          <Notice>
            Enter times in your device’s time zone:{" "}
            <strong>{browserZone}</strong>. They are saved as UTC instants and
            shown to students in their own time zones.
          </Notice>
          <label>
            Starts
            <input
              type="datetime-local"
              name="start"
              required
              defaultValue={editing ? localInput(editing.start_time) : ""}
            />
          </label>
          <label>
            Ends
            <input
              type="datetime-local"
              name="end"
              required
              defaultValue={editing ? localInput(editing.end_time) : ""}
            />
            <small>Maximum viewing length: 4 hours.</small>
          </label>
          <label>
            Viewing type
            <select
              name="type"
              defaultValue={editing?.viewing_type || "virtual"}
            >
              <option value="virtual">Virtual</option>
              <option value="in-person">In person</option>
            </select>
          </label>
          <label>
            Meeting URL (optional)
            <input
              name="url"
              type="url"
              pattern="https://.*"
              placeholder="https://…"
              defaultValue={editing?.meeting_url || ""}
            />
            <small>
              Only visible to you and the student after a reservation.
            </small>
          </label>
          {actionError && <Notice error>{actionError}</Notice>}
          {success && <Notice landing={savedLanding}>{success}</Notice>}
          <button className="button" disabled={busy}>
            {busy ? "Saving…" : editing ? "Update time" : "Add available time"}
          </button>
          {editing && (
            <button
              type="button"
              className="text-button"
              onClick={() => setEditing(null)}
            >
              Cancel edit
            </button>
          )}
        </form>
        <div>
          <h2>Your published times</h2>
          <p className="muted">
            Displayed in {profile?.preferred_timezone}. Reserved or past times
            cannot be edited.
          </p>
          {timeGone && <Notice landing={timeLanding}>That viewing time is removed.</Notice>}
          {removeError && <Notice error landing={removeRefusal}>{removeError}</Notice>}
          {loading ? (
            <Loading />
          ) : error ? (
            <Notice error>{error}</Notice>
          ) : data?.length ? (
            <div className="slot-list">
              {data.map((s) => (
                <div className="panel slot-row" key={s.id}>
                  <strong>
                    {dateTime(s.start_time, profile!.preferred_timezone)}
                  </strong>
                  <p>
                    Until {dateTime(s.end_time, profile!.preferred_timezone)} ·{" "}
                    {s.viewing_type}
                  </p>
                  {Date.parse(s.start_time) > Date.now() && (
                    <div className="form-actions">
                      <button
                        id={`ask-edit-${s.id}`}
                        className="text-button"
                        onClick={() => {
                          setEditing(s);
                          setActionError("");
                          setSuccess("");
                        }}
                      >
                        Edit
                      </button>
                      {pending === s.id ? (
                        <>
                          <span ref={timeQuestion} tabIndex={-1} className="asked-in-place">
                            Remove this time?
                          </span>
                          <button
                            className="text-button"
                            disabled={busy}
                            onClick={remove}
                          >
                            Confirm
                          </button>
                          <button
                            className="text-button"
                            onClick={() => {
                              setPending("");
                              setRemoveError("");
                            }}
                          >
                            Keep
                          </button>
                        </>
                      ) : (
                        <button
                          id={`ask-${s.id}`}
                          className="text-button"
                          onClick={() => setPending(s.id)}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <Empty title="Your calendar is ready.">
              Add your first available time using the form.
            </Empty>
          )}
        </div>
      </div>
    </div>
  );
}
