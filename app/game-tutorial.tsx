import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
    SafeAreaView,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { supabase } from "../lib/supabase";

function getGameInstructions(gameName: string) {
  switch (gameName) {
    case "Spin the Wheel":
      return "Players are eliminated one round at a time. The last remaining player wins the final decision.";
    case "Dice":
      return "Each player rolls. The highest roll wins and gets the final decision.";
    case "Card Draw":
      return "Each player draws a card. The highest card wins and gets the final decision.";
    case "Random Picker":
      return "A random player is selected instantly and gets the final decision.";
    default:
      return "Get ready. The selected game will begin shortly.";
  }
}

export default function GameTutorial() {
  const params = useLocalSearchParams<{
    roomCode?: string;
    playerName?: string;
    gameSessionId?: string;
    selectedGame?: string;
  }>();

  const roomCode = String(params.roomCode ?? "");
  const playerName = String(params.playerName ?? "");
  const gameSessionId = String(params.gameSessionId ?? "");
  const selectedGame = String(params.selectedGame ?? "");

  const [tutorialEndsAt, setTutorialEndsAt] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [currentSelectedGame, setCurrentSelectedGame] = useState(selectedGame);
  const hasNavigatedRef = useRef(false);
  const hasMarkedLiveRef = useRef(false);

  const instructions = useMemo(() => {
    return getGameInstructions(currentSelectedGame);
  }, [currentSelectedGame]);

  function goToLiveGame(gameName: string) {
    if (hasNavigatedRef.current) return;
    hasNavigatedRef.current = true;

    router.replace({
      pathname: "/game-live" as any,
      params: {
        roomCode,
        playerName,
        gameSessionId,
        selectedGame: gameName,
      },
    });
  }

  useEffect(() => {
    if (!gameSessionId) return;

    let mounted = true;

    async function loadSession() {
      const { data, error } = await supabase
        .from("game_sessions")
        .select("tutorial_ends_at, selected_game, status")
        .eq("id", gameSessionId)
        .single();

      if (error || !data || !mounted) return;

      setTutorialEndsAt(data.tutorial_ends_at ?? null);
      setCurrentSelectedGame(data.selected_game ?? selectedGame);

      if (data.status === "live") {
        goToLiveGame(data.selected_game ?? selectedGame);
      }
    }

    loadSession();

    const sessionChannel = supabase
      .channel(`tutorial-session-${gameSessionId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "game_sessions",
          filter: `id=eq.${gameSessionId}`,
        },
        (payload) => {
          const updated = payload.new as {
            tutorial_ends_at?: string | null;
            selected_game?: string | null;
            status?: string;
          };

          setTutorialEndsAt(updated.tutorial_ends_at ?? null);
          setCurrentSelectedGame(updated.selected_game ?? selectedGame);

          if (updated.status === "live") {
            goToLiveGame(updated.selected_game ?? selectedGame);
          }
        }
      )
      .subscribe();

    return () => {
      mounted = false;
      supabase.removeChannel(sessionChannel);
    };
  }, [gameSessionId, roomCode, playerName, selectedGame]);

  useEffect(() => {
    if (!tutorialEndsAt || !gameSessionId) return;

    async function markLiveOnce() {
      if (hasMarkedLiveRef.current) return;
      hasMarkedLiveRef.current = true;

      const { error } = await supabase
        .from("game_sessions")
        .update({ status: "live" })
        .eq("id", gameSessionId)
        .eq("status", "tutorial");

      if (error) {
        console.error("Failed to mark game live:", error);
      }

      goToLiveGame(currentSelectedGame || selectedGame);
    }

    function updateCountdown() {
      const end = new Date(tutorialEndsAt as string).getTime();
      const now = Date.now();
      const diffMs = end - now;
      const nextSeconds = Math.max(0, Math.ceil(diffMs / 1000));

      setSecondsLeft(nextSeconds);

      if (diffMs <= 0) {
        markLiveOnce();
      }
    }

    updateCountdown();

    const interval = setInterval(updateCountdown, 250);

    return () => clearInterval(interval);
  }, [tutorialEndsAt, gameSessionId, currentSelectedGame, selectedGame]);

  return (
    <>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <Text style={styles.title}>Game Tutorial</Text>
          <Text style={styles.meta}>Room: {roomCode}</Text>
          <Text style={styles.meta}>Player: {playerName || "Unknown"}</Text>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>{currentSelectedGame || "Selected Game"}</Text>
            <Text style={styles.instructions}>{instructions}</Text>
          </View>

          <View style={styles.countdownCard}>
            <Text style={styles.countdownLabel}>Game starts in</Text>
            <Text style={styles.countdownNumber}>{secondsLeft}</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.smallText}>
              Everyone in the room is seeing the same tutorial countdown.
            </Text>
          </View>
        </View>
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
    flex: 1,
    padding: 24,
    justifyContent: "center",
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
    marginBottom: 6,
  },
  card: {
    backgroundColor: "#1e293b",
    borderRadius: 16,
    padding: 16,
    marginTop: 16,
  },
  cardTitle: {
    color: "white",
    fontSize: 22,
    fontWeight: "800",
    marginBottom: 10,
  },
  instructions: {
    color: "#cbd5e1",
    fontSize: 16,
    lineHeight: 24,
  },
  countdownCard: {
    backgroundColor: "#2563eb",
    borderRadius: 20,
    padding: 24,
    marginTop: 20,
    alignItems: "center",
  },
  countdownLabel: {
    color: "white",
    fontSize: 18,
    marginBottom: 8,
  },
  countdownNumber: {
    color: "white",
    fontSize: 48,
    fontWeight: "800",
  },
  smallText: {
    color: "#cbd5e1",
    fontSize: 15,
    lineHeight: 22,
  },
});