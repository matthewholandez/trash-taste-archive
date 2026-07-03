export async function revalidateEpisodesCache(options: {
  requireSecret?: boolean;
} = {}) {
  const cronSecret = process.env.CRON_SECRET;
  const baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL ??
    process.env.VERCEL_URL ??
    "http://localhost:3000";

  if (!cronSecret) {
    if (options.requireSecret) {
      throw new Error("Missing CRON_SECRET in .env.local");
    }

    console.log("\nReminder: episode cache may be stale until cacheLife expires.");
    console.log(
      "Add CRON_SECRET to .env.local, then run: pnpm cache:revalidate",
    );
    return false;
  }

  const url = new URL(
    "/api/revalidate/episodes",
    baseUrl.startsWith("http") ? baseUrl : `https://${baseUrl}`,
  );

  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${cronSecret}` },
  });

  if (response.ok) {
    console.log(`\nEpisodes cache revalidated via ${url.origin}.`);
    return true;
  }

  const body = await response.text();

  if (options.requireSecret) {
    throw new Error(`Revalidation failed (${response.status}): ${body}`);
  }

  console.warn(`\nCache revalidation failed (${response.status}).`);
  return false;
}
