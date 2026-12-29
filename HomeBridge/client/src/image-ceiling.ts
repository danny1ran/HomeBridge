// THE SENTENCE A LANDLORD READS WHEN A LISTING IS FULL OF PHOTOGRAPHS.
//
// 014 part C capped a listing's folder at 24 objects and 016 made that cap hold
// under concurrency. 016 raises with the message 'new row violates row-level
// security policy' ON PURPOSE, because telling the truth with SQLSTATE 23514
// turned the twenty-fifth upload into a 500 that read as a crash, and it puts
// the sentence that helps into DETAIL instead.
//
// an earlier change measured what reaches the browser from that, driven through the
// real form against the real stack:
//
//   POST /storage/v1/object/property-images/<folder>/<uuid>.png
//   HTTP 400
//   {"statusCode":"403","error":"Unauthorized",
//    "message":"new row violates row-level security policy","code":"AccessDenied"}
//
// DETAIL is not in it. Supabase Storage keeps `message` and discards the rest,
// so the borrowed half of 016's wording survives transport and the owner's own
// half has never been seen by anybody. What a landlord read, in lower case, in
// a pink box, was the first of those two strings.
//
// SO THE SENTENCE CANNOT TRAVEL. It has to be spoken on this side, before the
// upload, by counting the same objects 016's trigger counts. The trigger stays
// exactly as it is and stays the backstop: it is what holds when two tabs
// upload at once, and nothing here weakens it.
//
// WHY THE 403 IS NOT TRANSLATED ON SIGHT. Measured, three uploads against the
// same stack, all four responses byte-identical:
//
//   another landlord's folder      400 ... "new row violates row-level security policy"
//   a listing that is not mine     400 ... "new row violates row-level security policy"
//   the twenty-fifth into a full folder
//                                  400 ... "new row violates row-level security policy"
//
// One string, three different reasons. A client that read that string and said
// "this listing has 24 photographs" would be stating a number it had not
// checked, on a refusal that was about permission. So the string is never the
// evidence here: the count is, and the count is taken again before the ceiling
// is named.

/**
 * The number 014 part C chose and 016 enforces. A test reads both migrations
 * and asserts this is the same number, so the two cannot drift apart in
 * silence.
 */
export const LISTING_IMAGE_CEILING = 24;

/**
 * Supabase Storage's own sentence for a refused INSERT on storage.objects. It
 * is matched to decide whether to look again, never to decide what to say.
 */
export const STORAGE_REFUSAL = "new row violates row-level security policy";

/** Whether a failed upload refused the row, as against failing to arrive. */
export function isStorageRefusal(error: unknown): boolean {
  const text =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message?: unknown }).message)
      : "";
  return text.includes(STORAGE_REFUSAL);
}

/**
 * What to tell a landlord who has `already` photographs in this listing's
 * folder and chose `adding` more, or null when they fit.
 *
 * It names the limit, says what the listing holds now, and says what to do. It
 * does not promise a particular control: the count is of files in storage, and
 * a listing can hold a file that no longer has a row on the page, so "remove a
 * photograph from this listing" is as specific as this sentence can honestly be.
 *
 * It says nothing about what was or was not uploaded, because that depends on
 * where it is called from. The caller that refuses before sending anything adds
 * NOTHING_UPLOADED; the caller that meets the backstop halfway through a batch
 * must not, because by then some files may be in.
 */
export function imageCeilingRefusal(
  already: number,
  adding: number,
): string | null {
  const room = LISTING_IMAGE_CEILING - already;
  if (adding <= room) return null;
  if (room <= 0)
    return `This listing already holds ${already} photographs, which is all ${LISTING_IMAGE_CEILING} that RabbitNest keeps for one listing. Remove a photograph from this listing before adding another.`;
  return `This listing holds ${already} photographs and you chose ${adding} more, which is over the ${LISTING_IMAGE_CEILING} RabbitNest keeps for one listing. Choose ${room} ${room === 1 ? "file" : "files"} or fewer, or remove a photograph from this listing first.`;
}

/** Added by the caller that refuses before a byte leaves the browser. */
export const NOTHING_UPLOADED = " Nothing you chose has been uploaded.";

/**
 * What to tell a landlord when storage refused an upload and our own count says
 * the ceiling is not the reason. It says what is known and nothing more, and in
 * particular it does not repeat storage's sentence, which names a mechanism no
 * landlord has heard of and a rule that is not the one that refused.
 */
/**
 * What to tell a landlord when the upload failed for some other reason
 * entirely: the file was too big for the bucket, the type was refused, the
 * network dropped. Storage's own answers to those are its words, not ours, and
 * one of them is a bare 'new row violates row-level security policy' lookalike
 * in a different coat. The two real limits are named here because the form
 * already states them, so the reader can act on this sentence.
 */
export const UPLOAD_FAILED =
  "RabbitNest could not upload that photograph. Nothing on your listing was changed. A photograph must be a JPEG, PNG or WebP under 5 MB; check that, check your connection, and try again.";

export const UPLOAD_REFUSED_UNEXPLAINED =
  "RabbitNest's file storage refused that photograph, and this listing is not at its 24-photograph limit, so something else is wrong. Nothing on your listing was changed. Please try again, and tell whoever runs this site if it keeps happening.";
