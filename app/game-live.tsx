import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { supabase } from "../lib/supabase";

type WheelState = {
  id: string;
  room_code: string;
  host_name: string;
  alive_players: string[];
  eliminated_player: string | null;
  winner: string | null;
  round_number: number;
  status: string;
};

type DiceState = {
  id: string;
  room_code: string;
  host_name: string;
  active_players: string[];
  rolls: Record<string, number>;
  winner: string | null;
  final_choice: string | null;
  round_number: number;
  status: string;
};

export default function GameLive() {
  const { roomCode, playerName, gameSessionId, selectedGame } =
    useLocalSearchParams<{
      roomCode?: string;
      playerName?: string;
      gameSessionId?: string;
      selectedGame?: string;
    }>();

  const isDiceGame = selectedGame === "Dice";
  const isWheelGame = selectedGame === "Spin the Wheel";

  const [wheelState, setWheelState] = useState<WheelState | null>(null);
  const [diceState, setDiceState] = useState<DiceState | null>(null);
  const [loading, setLoading] = useState(true);
  const [rollingMine, setRollingMine] = useState(false);

  const isWheelHost = useMemo(() => {
    return wheelState?.host_name === playerName;
  }, [wheelState?.host_name, playerName]);

  const isDiceHost = useMemo(() => {
    return diceState?.host_name === playerName;
  }, [diceState?.host_name, playerName]);

  const isActiveDicePlayer = useMemo(() => {
    return diceState?.active_players.includes(String(playerName)) ?? false;
  }, [diceState?.active_players, playerName]);

  const myDiceRoll = useMemo(() => {
    if (!diceState || !playerName) return null;
    const value = diceState.rolls?.[String(playerName)];
    return typeof value === "number" ? value : null;
  }, [diceState, playerName]);

  const allDicePlayersRolled = useMemo(() => {
    if (!diceState) return false;
    if (diceState.active_players.length === 0) return false;

    return diceState.active_players.every((name) => {
      const value = diceState.rolls?.[name];
      return typeof value === "number";
    });
  }, [diceState]);

  async function fetchWheelState() {
    if (!gameSessionId) return null;

    const { data, error } = await supabase
      .from("spin_wheel_states")
      .select("*")
      .eq("game_session_id", gameSessionId)
      .maybeSingle();

    if (error) {
      console.error("Failed to fetch wheel state:", error);
      return null;
    }

    if (!data) return null;

    return {
      ...data,
      alive_players: data.alive_players || [],
    } as WheelState;
  }

  async function fetchDiceState() {
    if (!gameSessionId) return null;

    const { data, error } = await supabase
      .from("dice_game_states")
      .select("*")
      .eq("game_session_id", gameSessionId)
      .maybeSingle();

    if (error) {
      console.error("Failed to fetch dice state:", error);
      return null;
    }

    if (!data) return null;

    return {
      ...data,
      active_players: data.active_players || [],
      rolls: data.rolls || {},
    } as DiceState;
  }

  async function loadRoomHost() {
    if (!roomCode) return null;

    const { data, error } = await supabase
      .from("rooms")
      .select("host_name")
      .eq("code", roomCode)
      .single();

    if (error || !data) {
      console.error("Failed to load room host:", error);
      return null;
    }

    return data.host_name as string;
  }

  async function loadRoomPlayers() {
    if (!roomCode) return [];

    const { data, error } = await supabase
      .from("players")
      .select("name")
      .eq("room_code", roomCode)
      .order("joined_at", { ascending: true });

    if (error) {
      console.error("Failed to load players:", error);
      return [];
    }

    return data?.map((p) => p.name) || [];
  }

  async function loadOrCreateWheelState() {
    if (!roomCode || !gameSessionId) return;

    const existing = await fetchWheelState();
    if (existing) {
      setWheelState(existing);
      return;
    }

    const hostName = await loadRoomHost();
    const names = await loadRoomPlayers();

    const { data: created, error: createError } = await supabase
      .from("spin_wheel_states")
      .insert({
        game_session_id: gameSessionId,
        room_code: roomCode,
        host_name: hostName,
        alive_players: names,
      })
      .select()
      .single();

    if (createError) {
      if (createError.code === "23505") {
        const retryExisting = await fetchWheelState();
        if (retryExisting) {
          setWheelState(retryExisting);
          return;
        }
      }

      console.error("Failed to create wheel state:", createError);
      return;
    }

    if (created) {
      setWheelState({
        ...created,
        alive_players: created.alive_players || [],
      });
    }
  }

  async function loadOrCreateDiceState() {
    if (!roomCode || !gameSessionId) return;

    const existing = await fetchDiceState();
    if (existing) {
      setDiceState(existing);
      return;
    }

    const hostName = await loadRoomHost();
    const names = await loadRoomPlayers();

    const { data: created, error: createError } = await supabase
      .from("dice_game_states")
      .insert({
        game_session_id: gameSessionId,
        room_code: roomCode,
        host_name: hostName,
        active_players: names,
        rolls: {},
        round_number: 1,
        status: "waiting",
      })
      .select()
      .single();

    if (createError) {
      if (createError.code === "23505") {
        const retryExisting = await fetchDiceState();
        if (retryExisting) {
          setDiceState(retryExisting);
          return;
        }
      }

      console.error("Failed to create dice state:", createError);
      return;
    }

    if (created) {
      setDiceState({
        ...created,
        active_players: created.active_players || [],
        rolls: created.rolls || {},
      });
    }
  }

  useEffect(() => {
    let mounted = true;

    async function init() {
      if (isWheelGame) {
        await loadOrCreateWheelState();
      } else if (isDiceGame) {
        await loadOrCreateDiceState();
      }

      if (mounted) setLoading(false);
    }

    init();

    return () => {
      mounted = false;
    };
  }, [roomCode, gameSessionId, selectedGame]);

  useEffect(() => {
    if (!gameSessionId || !isWheelGame) return;

    const channel = supabase
      .channel(`wheel-${gameSessionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "spin_wheel_states",
          filter: `game_session_id=eq.${gameSessionId}`,
        },
        async () => {
          const updated = await fetchWheelState();
          if (updated) setWheelState(updated);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [gameSessionId, isWheelGame]);

  useEffect(() => {
    if (!gameSessionId || !isDiceGame) return;

    const channel = supabase
      .channel(`dice-${gameSessionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "dice_game_states",
          filter: `game_session_id=eq.${gameSessionId}`,
        },
        async () => {
          const updated = await fetchDiceState();
          if (updated) setDiceState(updated);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [gameSessionId, isDiceGame]);

  async function handleSpin() {
    if (!wheelState || !isWheelHost) return;

    const players = wheelState.alive_players;
    if (players.length <= 1) return;

    const { error: spinningError } = await supabase
      .from("spin_wheel_states")
      .update({ status: "spinning", eliminated_player: null })
      .eq("id", wheelState.id);

    if (spinningError) {
      console.error("Failed to start spinning:", spinningError);
      return;
    }

    setTimeout(async () => {
      const randomIndex = Math.floor(Math.random() * players.length);
      const eliminated = players[randomIndex];
      const remaining = players.filter((p) => p !== eliminated);
      const winner = remaining.length === 1 ? remaining[0] : null;

      const { error: resultError } = await supabase
        .from("spin_wheel_states")
        .update({
          eliminated_player: eliminated,
          alive_players: remaining,
          winner,
          round_number: wheelState.round_number + 1,
          status: winner ? "finished" : "round_result",
        })
        .eq("id", wheelState.id);

      if (resultError) {
        console.error("Failed to finish spin:", resultError);
      }
    }, 2000);
  }

  async function handleRollMyDie() {
    if (!diceState || !playerName || !isActiveDicePlayer || rollingMine) return;
    if (myDiceRoll !== null) return;

    try {
      setRollingMine(true);

      const roll = Math.floor(Math.random() * 6) + 1;
      const nextRolls = {
        ...diceState.rolls,
        [String(playerName)]: roll,
      };

      const { error: updateError } = await supabase
        .from("dice_game_states")
        .update({
          rolls: nextRolls,
          status: "rolling",
        })
        .eq("id", diceState.id);

      if (updateError) {
        console.error("Failed to save player roll:", updateError);
        return;
      }

      const latest = await fetchDiceState();
      if (!latest) return;

      const everyoneRolled = latest.active_players.every((name) => {
        const value = latest.rolls?.[name];
        return typeof value === "number";
      });

      if (!everyoneRolled) return;

      const highestRoll = Math.max(...Object.values(latest.rolls));
      const tiedPlayers = Object.keys(latest.rolls).filter(
        (name) => latest.rolls[name] === highestRoll
      );

      const winner = tiedPlayers.length === 1 ? tiedPlayers[0] : null;

      const { error: resultError } = await supabase
        .from("dice_game_states")
        .update({
          active_players: winner ? latest.active_players : tiedPlayers,
          winner,
          round_number: latest.round_number + 1,
          status: winner ? "finished" : "round_result",
          rolls: winner ? latest.rolls : {},
        })
        .eq("id", latest.id);

      if (resultError) {
        console.error("Failed to finish dice round:", resultError);
      }
    } finally {
      setRollingMine(false);
    }
  }

  async function handleStartNextDiceRound() {
    if (!diceState || !isDiceHost) return;

    const { error } = await supabase
      .from("dice_game_states")
      .update({
        status: "waiting",
        rolls: {},
      })
      .eq("id", diceState.id);

    if (error) {
      console.error("Failed to start next dice round:", error);
    }
  }

  function handleBackToHome() {
    router.replace("/");
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Text style={styles.loading}>Loading game...</Text>
      </SafeAreaView>
    );
  }

  if (isWheelGame) {
    if (!wheelState) {
      return (
        <SafeAreaView style={styles.safeArea}>
          <Text style={styles.loading}>Could not load game state.</Text>
        </SafeAreaView>
      );
    }

    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />

        <SafeAreaView style={styles.safeArea}>
          <View style={styles.container}>
            <Text style={styles.title}>Spin The Wheel</Text>
            <Text style={styles.meta}>Round: {wheelState.round_number}</Text>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Players</Text>
              {wheelState.alive_players.map((p) => (
                <Text key={p} style={styles.player}>
                  • {p}
                </Text>
              ))}
            </View>

            {wheelState.winner ? (
              <View style={styles.winnerCard}>
                <Text style={styles.winnerLabel}>Winner</Text>
                <Text style={styles.winnerName}>{wheelState.winner}</Text>

                <Pressable style={styles.homeButton} onPress={handleBackToHome}>
                  <Text style={styles.homeButtonText}>Back to Home</Text>
                </Pressable>
              </View>
            ) : (
              <>
                {wheelState.status === "spinning" ? (
                  <Text style={styles.spinning}>Spinning...</Text>
                ) : isWheelHost ? (
                  <Pressable style={styles.button} onPress={handleSpin}>
                    <Text style={styles.buttonText}>Spin</Text>
                  </Pressable>
                ) : (
                  <Text style={styles.wait}>Waiting for host...</Text>
                )}

                {wheelState.eliminated_player && (
                  <Text style={styles.eliminated}>
                    Eliminated: {wheelState.eliminated_player}
                  </Text>
                )}
              </>
            )}
          </View>
        </SafeAreaView>
      </>
    );
  }

  if (isDiceGame) {
    if (!diceState) {
      return (
        <SafeAreaView style={styles.safeArea}>
          <Text style={styles.loading}>Could not load dice game state.</Text>
        </SafeAreaView>
      );
    }

    return (
      <>
        <Stack.Screen options={{ headerShown: false }} />

        <SafeAreaView style={styles.safeArea}>
          <View style={styles.container}>
            <Text style={styles.title}>Dice</Text>
            <Text style={styles.meta}>Round: {diceState.round_number}</Text>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Players in this round</Text>
              {diceState.active_players.map((p) => (
                <Text key={p} style={styles.player}>
                  • {p}
                  {typeof diceState.rolls[p] === "number" ? ` — ${diceState.rolls[p]}` : ""}
                </Text>
              ))}
            </View>

            {diceState.winner ? (
              <View style={styles.winnerCard}>
                <Text style={styles.winnerLabel}>Winner</Text>
                <Text style={styles.winnerName}>{diceState.winner}</Text>

                <Pressable style={styles.homeButton} onPress={handleBackToHome}>
                  <Text style={styles.homeButtonText}>Back to Home</Text>
                </Pressable>
              </View>
            ) : (
              <>
                {diceState.status === "round_result" ? (
                  <>
                    <Text style={styles.tieText}>
                      Tie detected. Only tied players move to the next round.
                    </Text>

                    {isDiceHost ? (
                      <Pressable style={styles.button} onPress={handleStartNextDiceRound}>
                        <Text style={styles.buttonText}>Start Next Round</Text>
                      </Pressable>
                    ) : (
                      <Text style={styles.wait}>Waiting for host to start next round...</Text>
                    )}
                  </>
                ) : isActiveDicePlayer ? (
                  myDiceRoll !== null ? (
                    <>
                      <Text style={styles.spinning}>You rolled a {myDiceRoll}</Text>
                      {allDicePlayersRolled ? (
                        <Text style={styles.wait}>Calculating result...</Text>
                      ) : (
                        <Text style={styles.wait}>Waiting for other players to roll...</Text>
                      )}
                    </>
                  ) : (
                    <Pressable
                      style={[styles.button, rollingMine && styles.buttonDisabled]}
                      onPress={handleRollMyDie}
                      disabled={rollingMine}
                    >
                      <Text style={styles.buttonText}>
                        {rollingMine ? "Rolling..." : "Roll My Die"}
                      </Text>
                    </Pressable>
                  )
                ) : (
                  <Text style={styles.wait}>You are out of this round. Waiting for result...</Text>
                )}
              </>
            )}
          </View>
        </SafeAreaView>
      </>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <Text style={styles.loading}>Unsupported game selected.</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#0f172a",
  },
  container: {
    flex: 1,
    padding: 24,
    justifyContent: "center",
  },
  loading: {
    color: "white",
    textAlign: "center",
    marginTop: 100,
    fontSize: 18,
  },
  title: {
    color: "white",
    fontSize: 30,
    fontWeight: "800",
    marginBottom: 20,
  },
  meta: {
    color: "#cbd5e1",
    marginBottom: 10,
    fontSize: 16,
  },
  card: {
    backgroundColor: "#1e293b",
    padding: 16,
    borderRadius: 12,
    marginBottom: 20,
  },
  cardTitle: {
    color: "white",
    fontWeight: "700",
    marginBottom: 10,
    fontSize: 18,
  },
  player: {
    color: "#cbd5e1",
    marginBottom: 5,
    fontSize: 16,
  },
  button: {
    backgroundColor: "#2563eb",
    padding: 16,
    borderRadius: 12,
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: "white",
    fontWeight: "700",
    fontSize: 16,
  },
  spinning: {
    color: "#93c5fd",
    textAlign: "center",
    marginTop: 20,
    fontSize: 18,
  },
  wait: {
    color: "#94a3b8",
    textAlign: "center",
    marginTop: 20,
    fontSize: 18,
  },
  eliminated: {
    color: "#f87171",
    textAlign: "center",
    marginTop: 20,
    fontSize: 18,
    fontWeight: "700",
  },
  tieText: {
    color: "#fcd34d",
    textAlign: "center",
    marginTop: 20,
    fontSize: 16,
    fontWeight: "700",
  },
  winnerCard: {
    backgroundColor: "#1d4ed8",
    padding: 20,
    borderRadius: 16,
    alignItems: "center",
  },
  winnerLabel: {
    color: "white",
    fontSize: 16,
    marginBottom: 8,
  },
  winnerName: {
    color: "white",
    fontSize: 28,
    fontWeight: "900",
  },
  homeButton: {
    backgroundColor: "#334155",
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 10,
    marginTop: 18,
  },
  homeButtonText: {
    color: "white",
    fontWeight: "700",
    fontSize: 16,
  },
});