import { loadEnvLocal } from "./load-env-local";
import { revalidateEpisodesCache } from "./lib/revalidate-episodes";

loadEnvLocal();

async function main() {
  await revalidateEpisodesCache({ requireSecret: true });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
