"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { DisplayProfile } from "@/types/database";

export function useProfile(userId?: string) {
  const [result, setResult] = useState<{
    userId: string;
    profile: DisplayProfile | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!userId) return;

    let active = true;
    const supabase = createClient();

    supabase
      .from("profiles")
      .select("id, name, avatar_url, bio")
      .eq("id", userId)
      .single()
      .then(({ data, error: err }) => {
        if (active) setResult({ userId, profile: err ? null : data, error: err?.message ?? null });
      });

    return () => { active = false; };
  }, [userId]);

  const current = result?.userId === userId ? result : null;
  return {
    profile: current?.profile ?? null,
    loading: Boolean(userId && !current),
    error: current?.error ?? null,
  };
}
