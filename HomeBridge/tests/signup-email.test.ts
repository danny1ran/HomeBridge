import { test } from "node:test";
import assert from "node:assert/strict";
import { signupEmailIssue } from "../client/src/signup-email";
test("signup distinguishes the project mail quota from other throttling", () => {
  assert.match(signupEmailIssue({code:"over_email_send_rate_limit",status:429})!, /sending limit/);
  assert.match(signupEmailIssue({message:"email rate limit exceeded"})!, /sending limit/);
  assert.match(signupEmailIssue({status:429})!, /Too many requests/);
});
test("signup handles provider restrictions without exposing submitted addresses", () => {
  assert.doesNotMatch(signupEmailIssue({message:'Email address "test@example.com" is invalid'})!, /example.com/);
  assert.match(signupEmailIssue({code:"email_address_not_authorized"})!, /email delivery/);
  assert.equal(signupEmailIssue({code:"weak_password"}),null);
});
