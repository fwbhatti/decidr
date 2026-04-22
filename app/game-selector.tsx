import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  GameReady,
  GameSession,
  GameVote,
  getGameReadyStates,
  getGameVotes,
  getOrCreateGameSession,
  pickWinningGame,
  updateGameSession,
  upsertGameVote,
  upsertReadyState,
} from "../lib/game";
import { supabase } from "../lib/supabase";

const GAME_OPTIONS = [
  "Spin the Wheel",
  "Dice",
  "Card Draw",
];

export default function GameSelector() {
  const params = useLocalSearchParams<{
    roomCode?: string;
    playerName?: string;
    sessionId?: string;
  }>();

  const roomCode = String(params.roomCode ?? "");
  const playerName = String(params.playerName ?? "");
  const decisionSessionId = String(params.sessionId ?? "");

  const [gameSession, setGameSession] = useState<GameSession | null>(null);
  const [votes, setVotes] = useState<GameVote[]>([]);
  const [readyStates, setReadyStates] = useState<GameReady[]>([]);
  const [players, setPlayers] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [submittingVote, setSubmittingVote] = useState(false);
  const [submittingReady, setSubmittingReady] = useState(false);

  const myVote = useMemo(() => {
    return votes.find((vote) => vote.player_name === playerName)?.game_name ?? "";
  }, [votes, playerName]);

  const myReady = useMemo(() => {
    return readyStates.find((item) => item.player_name === playerName)?.is_ready ?? false;
  }, [readyStates, playerName]);

  const allReady = useMemo(() => {
    if (players.length === 0) return false;

    return players.every((name) => {
      const readyRow = readyStates.find((item) => item.player_name === name);
      return readyRow?.is_ready === true;
    });
  }, [players, readyStates]);

  async function loadPlayers() {
    const { data, error } = await supabase
      .from("players")
      .select("name")
      .eq("room_code", roomCode)
      .order("joined_at", { ascending: true });

    if (error) throw error;

    setPlayers((data ?? []).map((p) => p.name));
  }

  async function refreshVotes(gameSessionId: string) {
    const latestVotes = await getGameVotes(gameSessionId);
    setVotes(latestVotes);
  }

  async function refreshReadyStates(gameSessionId: string) {
    const latestReady = await getGameReadyStates(gameSessionId);
    setReadyStates(latestReady);
  }

  useEffect(() => {
    let mounted = true;

    async function load() {
      if (!roomCode || !decisionSessionId) {
        setLoading(false);
        return;
      }

      try {
        await loadPlayers();

        const session = await getOrCreateGameSession(roomCode, decisionSessionId);
        const [latestVotes, latestReady] = await Promise.all([
          getGameVotes(session.id),
          getGameReadyStates(session.id),
        ]);

        if (!mounted) return;

        setGameSession(session);
        setVotes(latestVotes);
        setReadyStates(latestReady);

        if (playerName) {
          const alreadyHasReady = latestReady.some((item) => item.player_name === playerName);
          if (!alreadyHasReady) {
            await upsertReadyState(session.id, playerName, false);
            const refreshedReady = await getGameReadyStates(session.id);
            if (mounted) setReadyStates(refreshedReady);
          }
        }
      } catch (error) {
        console.error(error);
        Alert.alert("Error", "Could not load game selection.");
      } finally {
        if (mounted) setLoading(false);
      }
    }

    load();

    return () => {
      mounted = false;
    };
  }, [roomCode, decisionSessionId, playerName]);

  useEffect(() => {
    if (!roomCode) return;

    const playersChannel = supabase
      .channel(`players-room-${roomCode}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "players",
          filter: `room_code=eq.${roomCode}`,
        },
        async () => {
          try {
            await loadPlayers();
          } catch (error) {
            console.error(error);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(playersChannel);
    };
  }, [roomCode]);

  useEffect(() => {
    if (!gameSession?.id) return;

    const votesChannel = supabase
      .channel(`game-votes-${gameSession.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "game_votes",
          filter: `game_session_id=eq.${gameSession.id}`,
        },
        async () => {
          await refreshVotes(gameSession.id);
        }
      )
      .subscribe();

    const readyChannel = supabase
      .channel(`game-ready-${gameSession.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "game_ready",
          filter: `game_session_id=eq.${gameSession.id}`,
        },
        async () => {
          await refreshReadyStates(gameSession.id);
        }
      )
      .subscribe();

    const sessionChannel = supabase
      .channel(`game-session-${gameSession.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "game_sessions",
          filter: `id=eq.${gameSession.id}`,
        },
        (payload) => {
          const updated = payload.new as GameSession;
          setGameSession(updated);

          if (updated.status === "tutorial" && updated.selected_game) {
            router.replace({
              pathname: "/game-tutorial" as any,
              params: {
                roomCode,
                playerName,
                gameSessionId: updated.id,
                selectedGame: updated.selected_game,
              },
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(votesChannel);
      supabase.removeChannel(readyChannel);
      supabase.removeChannel(sessionChannel);
    };
  }, [gameSession?.id, roomCode, playerName]);

  useEffect(() => {
    async function maybeAdvance() {
      if (!gameSession?.id || !allReady || gameSession.status !== "choosing_game") return;
      if (!votes.length) return;

      const result = pickWinningGame(votes);
      if (!result?.winner) return;

      const tutorialEndsAt = new Date(Date.now() + 10000).toISOString();

      try {
        await updateGameSession(gameSession.id, {
          selected_game: result.winner,
          status: "tutorial",
          tutorial_ends_at: tutorialEndsAt,
        });
      } catch (error) {
        console.error(error);
      }
    }

    maybeAdvance();
  }, [allReady, votes, gameSession]);

  async function handleVote(gameName: string) {
    if (!gameSession?.id || !playerName) return;

    try {
      setSubmittingVote(true);

      if (myReady) {
        await upsertReadyState(gameSession.id, playerName, false);
      }

      await upsertGameVote(gameSession.id, playerName, gameName);
      await refreshVotes(gameSession.id);
      await refreshReadyStates(gameSession.id);
    } catch (error) {
      console.error(error);
      Alert.alert("Error", "Could not save vote.");
    } finally {
      setSubmittingVote(false);
    }
  }

  async function handleReadyToggle() {
    if (!gameSession?.id || !playerName) return;

    if (!myVote) {
      Alert.alert("Pick a game", "Vote for a game before marking ready.");
      return;
    }

    try {
      setSubmittingReady(true);
      await upsertReadyState(gameSession.id, playerName, !myReady);
      await refreshReadyStates(gameSession.id);
    } catch (error) {
      console.error(error);
      Alert.alert("Error", "Could not update ready status.");
    } finally {
      setSubmittingReady(false);
    }
  }

  function getVoteCount(gameName: string) {
    return votes.filter((vote) => vote.game_name === gameName).length;
  }

  if (loading) {
    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.container}>
            <Text style={styles.title}>Choose Game</Text>
            <Text style={styles.meta}>Loading...</Text>
          </View>
        </SafeAreaView>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.container}>
          <Text style={styles.title}>Choose Game</Text>
          <Text style={styles.meta}>Room: {roomCode}</Text>
          <Text style={styles.meta}>Player: {playerName || "Unknown"}</Text>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Vote for a game</Text>

            {GAME_OPTIONS.map((gameName) => {
              const selected = myVote === gameName;
              const voteCount = getVoteCount(gameName);

              return (
                <Pressable
                  key={gameName}
                  style={[styles.gameButton, selected && styles.gameButtonSelected]}
                  onPress={() => handleVote(gameName)}
                  disabled={submittingVote}
                >
                  <View>
                    <Text style={styles.gameButtonText}>{gameName}</Text>
                    <Text style={styles.voteCount}>{voteCount} vote(s)</Text>
                  </View>
                  {selected ? <Text style={styles.selectedText}>Your vote</Text> : null}
                </Pressable>
              );
            })}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Ready status</Text>

            {players.length === 0 ? (
              <Text style={styles.meta}>No players in room.</Text>
            ) : (
              players.map((name) => {
                const ready = readyStates.find((r) => r.player_name === name);

                return (
                  <View key={name} style={styles.readyRow}>
                    <Text style={styles.readyName}>{name}</Text>
                    <Text style={ready?.is_ready ? styles.readyYes : styles.readyNo}>
                      {ready?.is_ready ? "Ready" : "Not ready"}
                    </Text>
                  </View>
                );
              })
            )}

            <Pressable
              style={[styles.primaryButton, submittingReady && styles.disabled]}
              onPress={handleReadyToggle}
              disabled={submittingReady}
            >
              <Text style={styles.primaryButtonText}>
                {myReady ? "Unready" : "I'm Ready"}
              </Text>
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>What happens next</Text>
            <Text style={styles.meta}>
              Everyone votes for a game. When all players are ready, the most-voted
              game wins. If there is a tie, one of the tied games is chosen randomly.
            </Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    </>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#0f172a",
  },
  container: {
    padding: 24,
    paddingBottom: 40,
  },
  title: {
    color: "white",
    fontSize: 30,
    fontWeight: "800",
    marginBottom: 12,
  },
  meta: {
    color: "#cbd5e1",
    fontSize: 16,
    marginBottom: 8,
  },
  card: {
    backgroundColor: "#1e293b",
    borderRadius: 16,
    padding: 16,
    marginTop: 16,
  },
  cardTitle: {
    color: "white",
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 12,
  },
  gameButton: {
    backgroundColor: "#0f172a",
    borderWidth: 1,
    borderColor: "#334155",
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  gameButtonSelected: {
    borderColor: "#2563eb",
  },
  gameButtonText: {
    color: "white",
    fontSize: 16,
    fontWeight: "700",
  },
  voteCount: {
    color: "#94a3b8",
    fontSize: 13,
    marginTop: 4,
  },
  selectedText: {
    color: "#93c5fd",
    fontSize: 13,
    fontWeight: "700",
  },
  readyRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  readyName: {
    color: "white",
    fontSize: 16,
  },
  readyYes: {
    color: "#86efac",
    fontWeight: "700",
  },
  readyNo: {
    color: "#fca5a5",
    fontWeight: "700",
  },
  primaryButton: {
    backgroundColor: "#2563eb",
    borderRadius: 12,
    padding: 14,
    marginTop: 12,
  },
  primaryButtonText: {
    color: "white",
    textAlign: "center",
    fontWeight: "700",
    fontSize: 16,
  },
  disabled: {
    opacity: 0.6,
  },
});