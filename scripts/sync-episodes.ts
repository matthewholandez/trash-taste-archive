import { loadEnvLocal } from "./load-env-local";

loadEnvLocal();

async function main() {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    throw new Error("Missing CRON_SECRET in .env.local");
  }

  const baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL ??
    process.env.VERCEL_URL ??
    "http://localhost:3000";

  const url = new URL(
    "/api/sync/episodes",
    baseUrl.startsWith("http") ? baseUrl : `https://${baseUrl}`,
  );

  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${cronSecret}` },
  });

  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Sync failed (${response.status}): ${body}`);
  }

  console.log(`Episodes synced via ${url.origin}.`);
  console.log(body);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
