export function signupEmailIssue(e: unknown) {
  if (!e || typeof e !== "object") return null;
  const { code, status, message } = e as { code?: string; status?: number; message?: string };
  if (code === "over_email_send_rate_limit" || /email rate limit exceeded/i.test(message ?? "")) {
    return "RabbitNest has reached its email sending limit. Check your inbox and spam folder before trying again in an hour.";
  }
  if (status === 429 || code === "over_request_rate_limit") {
    return "Too many requests. Wait a few minutes before trying again.";
  }
  if (code === "email_address_not_authorized" || code === "email_address_invalid" || /email address .* is invalid/i.test(message ?? "")) {
    return "We couldn't send a confirmation to this address. Check the spelling. If it's correct, contact the site administrator about email delivery.";
  }
  return null;
}
