import { LocalReportRepository } from "./local-repo";
import { SupabaseReportRepository } from "./supabase-repo";
import type { ReportRepository } from "./types";

export class RepoConfigError extends Error {
  readonly status = 503;
  constructor(message: string) {
    super(message);
    this.name = "RepoConfigError";
  }
}

let cachedRepo: ReportRepository | null = null;

export function getRepository(): ReportRepository {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "flood-photos";

  if (url && key) {
    if (!cachedRepo || cachedRepo.backend !== "supabase") {
      cachedRepo = new SupabaseReportRepository(url, key, bucket);
    }
    return cachedRepo;
  }

  if (process.env.NODE_ENV === "production") {
    throw new RepoConfigError(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured in production."
    );
  }

  if (!cachedRepo || cachedRepo.backend !== "local") {
    cachedRepo = new LocalReportRepository();
  }
  return cachedRepo;
}

export function isLocalFallbackActive(): boolean {
  return !(
    process.env.SUPABASE_URL?.trim() &&
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  );
}
