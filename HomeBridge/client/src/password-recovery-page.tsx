import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { authMessage, resetRequestIsThrottled } from "./auth-message";
import { Loading, message, Notice, supabase, useAuth } from "./lib";

/**
 * The one answer every reset request gets, whether or not the address has an
 * account and whether or not a link had just gone out. See
 * `resetRequestIsThrottled`.
 */
const RESET_LINK_SENT =
  "If an account exists for that email, you’ll receive a password reset link. Check your spam folder too, and give it a few minutes before asking again.";

export function PasswordRecoveryPage({ reset = false }: { reset?: boolean }) {
  const { session, loading, recovering } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || (reset && (!session || !recovering))) return;

    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") ?? "");
    setError("");
    if (reset && password !== data.get("confirm_password")) {
      setError("The passwords must match.");
      return;
    }

    setBusy(true);
    try {
      if (reset) {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setSuccess("Your password has been updated.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(
          String(data.get("email")),
          { redirectTo: window.location.origin + "/reset-password" },
        );
        if (error && !resetRequestIsThrottled(error)) throw error;
        setSuccess(RESET_LINK_SENT);
      }
    } catch (error) {
      setError(authMessage(error, reset ? "reset" : "forgot") ?? message(error));
    } finally {
      setBusy(false);
    }
  }

  const canReset = session && recovering;
  return (
    <section className="page narrow v7-page">
      <h1>{reset ? "Set a new password" : "Reset your password"}</h1>
      {success ? (
        <>
          <Notice>{success}</Notice>
          <Link className="button" to={reset ? "/dashboard" : "/login"}>
            {reset ? "Continue to your account" : "Back to log in"}
          </Link>
        </>
      ) : !supabase ? (
        <>
          <p>Password recovery is unavailable in this preview.</p>
          <Link className="button" to="/map">
            Browse student rentals
          </Link>
        </>
      ) : reset && !canReset ? (
        loading && !session ? (
          <Loading />
        ) : (
          <>
            <p>
              Open the link from your email to set a new password. If the link
              has expired, request a new one.
            </p>
            <Link className="button" to="/forgot-password">
              Request a new link
            </Link>
          </>
        )
      ) : (
        <form className="form-stack" onSubmit={submit}>
          {reset ? (
            <>
              <label>
                New password
                <input
                  type="password"
                  name="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                />
                <small>Use at least 8 characters.</small>
              </label>
              <label>
                Confirm password
                <input
                  type="password"
                  name="confirm_password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                />
              </label>
            </>
          ) : (
            <label>
              Email address
              <input type="email" name="email" autoComplete="email" required />
            </label>
          )}
          {error && <Notice error>{error}</Notice>}
          <button className="button" disabled={busy}>
            {busy
              ? "Please wait…"
              : reset
                ? "Save password"
                : "Send reset link"}
          </button>
          {!reset && <Link to="/login">Back to log in</Link>}
        </form>
      )}
    </section>
  );
}
