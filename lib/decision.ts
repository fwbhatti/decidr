import { supabase } from "./supabase";

export type DecisionSession = {
  id: string;
  room_code: string;
  topic: string;
  created_at: string;
};

export type DecisionOption = {
  id: string;
  session_id: string;
  option_text: string;
  created_by: string | null;
  created_at: string;
};

export async function getOrCreateDecisionSession(roomCode: string) {
  const { data: existing, error: fetchError } = await supabase
    .from("decision_sessions")
    .select("*")
    .eq("room_code", roomCode)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (fetchError) throw fetchError;

  if (existing) return existing as DecisionSession;

  const { data: created, error: createError } = await supabase
    .from("decision_sessions")
    .insert({
      room_code: roomCode,
      topic: "",
    })
    .select()
    .single();

  if (createError) throw createError;

  return created as DecisionSession;
}

export async function updateDecisionTopic(sessionId: string, topic: string) {
  const { error } = await supabase
    .from("decision_sessions")
    .update({ topic })
    .eq("id", sessionId);

  if (error) throw error;
}

export async function getDecisionOptions(sessionId: string) {
  const { data, error } = await supabase
    .from("decision_options")
    .select("*")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: true });

  if (error) throw error;

  return (data ?? []) as DecisionOption[];
}

export async function addDecisionOption(
  sessionId: string,
  optionText: string,
  createdBy?: string
) {
  const trimmed = optionText.trim();
  if (!trimmed) return;

  const { error } = await supabase.from("decision_options").insert({
    session_id: sessionId,
    option_text: trimmed,
    created_by: createdBy ?? null,
  });

  if (error) throw error;
}

export async function deleteDecisionOption(optionId: string) {
  const { error } = await supabase
    .from("decision_options")
    .delete()
    .eq("id", optionId);

  if (error) throw error;
}