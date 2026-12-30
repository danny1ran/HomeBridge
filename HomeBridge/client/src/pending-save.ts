/* THE ROOM A STUDENT PRESSED SAVE ON BEFORE THEY HAD AN ACCOUNT.
 *
 * Measured in Chromium at 390 x 844 against the served production build, on
 * both of the two visible ways from the sign-in form to a sign-up form:
 *
 *   the in-page switch, "New to RabbitNest? Join us"
 *     /browse -> press the heart -> /login?next=%2Fbrowse
 *     -> /register?next=%2Fbrowse -> create account -> /browse
 *     /map?tab=saved: 0 cards.  /saved: 0 cards.
 *   the footer, "Join as a student"
 *     /browse -> press the heart -> /login?next=%2Fbrowse
 *     -> /register?role=student  (no next at all)  -> create account
 *     -> /dashboard
 *     /map?tab=saved: 0 cards.  /saved: 0 cards.
 *
 * The student did the thing the product asked them to do and ended with an
 * empty list, by both routes.
 *
 * WHY THIS IS NOT IN THE URL, which is where the product's other remembered
 * intent lives. The chosen viewing time is a token on the owner's own `next=`
 * redirect, `?slot=`, because every step of that journey carries `next`. This
 * one does not: the footer link goes to `/register?role=student` and the
 * redirect is gone, so a token on it is remembered on one route and forgotten
 * on the other. A fix that only survives the switch is half a fix.
 *
 * So the intent lives in `sessionStorage`, which is the smallest store that
 * holds for exactly as long as the thing it is about:
 *   - it survives a client-side navigation, which is what both routes are;
 *   - it survives a document load, which is what the email-confirmation link
 *     is, so a student who confirms by mail in the same tab still gets it;
 *   - it does not reach a second tab, and it does not outlive the tab, so an
 *     abandoned press is not waiting for whoever opens the browser next week.
 * One id, not a list: the heart that sends a student away is one heart, and a
 * queue would be a claim about a journey nobody has measured.
 *
 * It is read ONCE and cleared in the same breath. A student who pressed
 * nothing has nothing stored and nothing is saved for them.
 */
const key = "rabbitnest-pending-save";

/** Remember the room whose heart just sent this student to the sign-in form. */
export function rememberPendingSave(id: string): void {
  try {
    sessionStorage.setItem(key, id);
  } catch {
    /* Private mode and blocked storage: the press is simply not remembered,
       which is what the product did on every route before this. */
  }
}

/** Is a room waiting? Read by the sign-in page to say so, without consuming it. */
export function peekPendingSave(): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Read the room and forget it, so it can only ever be claimed once. */
export function takePendingSave(): string | null {
  const id = peekPendingSave();
  if (id !== null) {
    try {
      sessionStorage.removeItem(key);
    } catch {
      /* A store that answered a read will answer a remove; if it somehow
         does not, the claim is still made only while the student has no
         saved row for this room, so nothing is saved twice. */
    }
  }
  return id;
}
