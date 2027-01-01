/* WHAT A LANDLORD IS TOLD WHEN A PHOTOGRAPH IS REFUSED ON A BRAND-NEW LISTING.
 *
 * These two pieces live outside landlord-pages.tsx for one reason: nothing in
 * the test harness can import landlord-pages.tsx. It pulls in pin-picker.tsx
 * and the module graph behind it, and a `tsx --test` run that imports it never
 * exits; measured on 30 December 2026 on the file EXACTLY AS IT WAS BEFORE
 * this round touched it, so the limit is the harness's and is not new. That is
 * why tests/disclose-consequences.test.ts:332 falls back to reading the file
 * as text. Here the words and the rule can be rendered and asserted.
 */

/** The author's own sentence, byte for byte, kept because it carries the one
 *  fact a landlord most needs: the listing itself was saved. */
export const CREATED_WITHOUT_PHOTOGRAPH =
  "Listing created, but an image upload failed. Please upload your images again.";

/** What to show when the photograph failed and the listing did not.
 *
 *  Both halves, in this order. The author's sentence alone is not enough on an
 *  install where the refusal is permanent: measured on 30 December 2026 the
 *  route answered "This database only accepts photograph addresses that begin
 *  with https, and this site is serving its files over http", and a landlord
 *  told only to "upload your images again" would do the one thing that cannot
 *  work, for as long as they kept trying.
 */
export function photographRefusal(cause: string): string {
  return cause ? `${CREATED_WITHOUT_PHOTOGRAPH} ${cause}` : CREATED_WITHOUT_PHOTOGRAPH;
}

/** A sentence handed to a page through the router's own navigation state.
 *
 *  It is carried there, and not left in useState, because /listings/new and
 *  /listings/:id/edit are two different <Route> elements in main.tsx: moving
 *  between them remounts the form and takes its state with it. Anything that
 *  is not a non-empty string is nothing, so a page that was navigated to by
 *  any other route shows no refusal.
 */
export function carriedFormError(state: unknown): string {
  const carried = (state as { formError?: unknown } | null | undefined)
    ?.formError;
  return typeof carried === "string" && carried ? carried : "";
}
