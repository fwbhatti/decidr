import { supabase } from "./supabase";

export type GameSession = {
  id: string;
  room_code: string;
  decision_session_id: string | null;
  selected_game: string | null;
  status: string;
  tutorial_ends_at: string | null;
  created_at: string;
};

export type GameVote = {
  id: string;
  game_session_id: string;
  player_name: string;
  game_name: string;
  created_at: string;
};

export type GameReady = {
  id: string;
  game_session_id: string;
  player_name: string;
  is_ready: boolean;
  updated_at: string;
};

export async function getOrCreateGameSession(
  roomCode: string,
  decisionSessionId: string
) {
  const { data: existing, error: fetchError } = await supabase
    .from("game_sessions")
    .select("*")
    .eq("room_code", roomCode)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (fetchError) throw fetchError;

  if (existing) return existing as GameSession;

  const { data: created, error: createError } = await supabase
    .from("game_sessions")
    .insert({
      room_code: roomCode,
      decision_session_id: decisionSessionId,
      status: "choosing_game",
    })
    .select()
    .single();

  if (createError) throw createError;

  return created as GameSession;
}

export async function getGameVotes(gameSessionId: string) {
  const { data, error } = await supabase
    .from("game_votes")
    .select("*")
    .eq("game_session_id", gameSessionId)
    .order("created_at", { ascending: true });

  if (error) throw error;

  return (data ?? []) as GameVote[];
}

export async function getGameReadyStates(gameSessionId: string) {
  const { data, error } = await supabase
    .from("game_ready")
    .select("*")
    .eq("game_session_id", gameSessionId)
    .order("updated_at", { ascending: true });

  if (error) throw error;

  return (data ?? []) as GameReady[];
}

export async function upsertGameVote(
  gameSessionId: string,
  playerName: string,
  gameName: string
) {
  const { error } = await supabase.from("game_votes").upsert(
    {
      game_session_id: gameSessionId,
      player_name: playerName,
      game_name: gameName,
    },
    {
      onConflict: "game_session_id,player_name",
    }
  );

  if (error) throw error;
}

export async function upsertReadyState(
  gameSessionId: string,
  playerName: string,
  isReady: boolean
) {
  const { error } = await supabase.from("game_ready").upsert(
    {
      game_session_id: gameSessionId,
      player_name: playerName,
      is_ready: isReady,
      updated_at: new Date().toISOString(),
    },
    {
      onConflict: "game_session_id,player_name",
    }
  );

  if (error) throw error;
}

export async function updateGameSession(
  gameSessionId: string,
  updates: Partial<Pick<GameSession, "selected_game" | "status" | "tutorial_ends_at">>
) {
  const { error } = await supabase
    .from("game_sessions")
    .update(updates)
    .eq("id", gameSessionId);

  if (error) throw error;
}

export function pickWinningGame(votes: GameVote[]) {
  if (votes.length === 0) return null;

  const counts: Record<string, number> = {};

  for (const vote of votes) {
    counts[vote.game_name] = (counts[vote.game_name] ?? 0) + 1;
  }

  const maxVotes = Math.max(...Object.values(counts));
  const tiedGames = Object.keys(counts).filter(
    (game) => counts[game] === maxVotes
  );

  const winner =
    tiedGames[Math.floor(Math.random() * tiedGames.length)] ?? null;

  return {
    winner,
    counts,
    tiedGames,
    maxVotes,
  };
}