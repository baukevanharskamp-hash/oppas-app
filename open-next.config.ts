// Cloudflare Workers (gratis plan, commercieel gebruik toegestaan). Geen R2-cache nodig: de app haalt data live op.
import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default defineCloudflareConfig();
