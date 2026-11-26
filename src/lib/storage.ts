import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const BUCKET_NAME = "print-files";

function getSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function isCloudStorageEnabled(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

/**
 * Persists a generated print file either to Supabase Storage (private `print-files` bucket)
 * when configured, or to local disk (`storage/orders/...`) in local development.
 */
export async function saveStorageFile(
  relativePath: string,
  buffer: Buffer,
  contentType: string
): Promise<void> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const objectKey = relativePath.replace(/^storage\//, "");
    const { error } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(objectKey, buffer, { contentType, upsert: true });

    if (error) {
      throw new Error(`Supabase Storage upload failed: ${error.message}`);
    }
    return;
  }

  const absPath = path.join(process.cwd(), relativePath);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, buffer);
}

/**
 * Reads a stored print file from Supabase Storage or local disk.
 */
export async function readStorageFile(relativePath: string): Promise<Buffer | null> {
  const supabase = getSupabaseClient();
  if (supabase) {
    const objectKey = relativePath.replace(/^storage\//, "");
    const { data, error } = await supabase.storage
      .from(BUCKET_NAME)
      .download(objectKey);

    if (error || !data) {
      return null;
    }
    const arr = await data.arrayBuffer();
    return Buffer.from(arr);
  }

  const absPath = path.join(process.cwd(), relativePath);
  if (!fs.existsSync(absPath)) {
    return null;
  }
  return fs.readFileSync(absPath);
}
