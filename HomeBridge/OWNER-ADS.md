# Owner-linked price checks
Apply migration 005 after 004. Only listing owners can set the two optional ad links through the landlord form. Links are self-reported, not proof of identity.

Vercel schedules GET /api/ad-monitor daily at 09:00 UTC. Without OWNER_AD_FEED_URL the handler returns no_feed and does not collect data. Configure a server-side HTTPS feed from an authorized provider and a random CRON_SECRET in Vercel production. Set OWNER_AD_FEED_TOKEN for bearer authentication, and supply SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY through the server integration. Redeploy after changes. Never use VITE_ for these secrets.

The response must be a JSON array of up to 1,000 observations. Example test fixture:

```json
[{"property_id":"00000000-0000-4000-8000-000000000001","url":"https://www.facebook.com/marketplace/item/123/","monthly_cad":950,"observed_at":"2026-12-01T09:00:00Z"}]
```

Use actual observation times. Repeated observations with identical keys are ignored. Unlinked or inactive ads cannot receive prices. Public listing details show the latest observation and previous different rent within the most recent 100 observations. Check Vercel function logs for feed errors. The York test listing displays labeled examples only when no ads are linked. Those examples are never stored.
