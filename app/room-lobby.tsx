import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { supabase } from "../lib/supabase";

type Player = {
  id: string;
  name: string;
  room_code: string;
};

type RoomRecord = {
  name: string;
  code: string;
  host_name: string | null;
  status: string;
};

export default function RoomLobby() {
  const { roomName, roomCode, playerName } = useLocalSearchParams<{
    roomName: string;
    roomCode: string;
    playerName: string;
  }>();

  const [players, setPlayers] = useState<Player[]>([]);
  const [room, setRoom] = useState<RoomRecord | null>(null);
  const [startingDecision, setStartingDecision] = useState(false);
  const hasNavigatedRef = useRef(false);

  const isHost = useMemo(() => {
    return room?.host_name === playerName;
  }, [room?.host_name, playerName]);

  function goToDecisionSession() {
    if (hasNavigatedRef.current) return;
    hasNavigatedRef.current = true;

    router.replace({
      pathname: "/decision-session" as any,
      params: {
        roomCode,
        playerName,
      },
    });
  }

  async function loadPlayers() {
    if (!roomCode) return;

    const { data, error } = await supabase
      .from("players")
      .select("*")
      .eq("room_code", roomCode)
      .order("joined_at", { ascending: true });

    if (!error && data) {
      setPlayers(data);
    }
  }

  async function loadRoom() {
    if (!roomCode) return;

    const { data, error } = await supabase
      .from("rooms")
      .select("name, code, host_name, status")
      .eq("code", roomCode)
      .single();

    if (error) return;

    if (data) {
      const roomData = data as RoomRecord;
      setRoom(roomData);

      if (roomData.status === "decision_session") {
        goToDecisionSession();
      }
    }
  }

  useEffect(() => {
    if (!roomCode) return;

    loadPlayers();
    loadRoom();

    const interval = setInterval(() => {
      loadPlayers();
      loadRoom();
    }, 1000);

    return () => {
      clearInterval(interval);
    };
  }, [roomCode, playerName]);

  async function handleStartDecisionSession() {
    if (!roomCode || !isHost || startingDecision) return;

    try {
      setStartingDecision(true);

      const { error } = await supabase
        .from("rooms")
        .update({ status: "decision_session" })
        .eq("code", roomCode);

      if (error) {
        console.error("Failed to start decision session:", error);
        return;
      }

      await loadRoom();
      goToDecisionSession();
    } finally {
      setStartingDecision(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.container}>
        <Pressable style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backText}>← Back</Text>
        </Pressable>

        <Text style={styles.label}>Room Lobby</Text>
        <Text style={styles.roomName}>{room?.name || roomName || "Unnamed Room"}</Text>
        <Text style={styles.code}>Code: {roomCode}</Text>
        <Text style={styles.hostText}>Host: {room?.host_name || "Unknown"}</Text>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Players in room</Text>

          {players.length === 0 ? (
            <Text style={styles.player}>No players yet</Text>
          ) : (
            players.map((player) => (
              <Text key={player.id} style={styles.player}>
                • {player.name}
              </Text>
            ))
          )}
        </View>

        {isHost ? (
          <Pressable
            style={[styles.button, startingDecision && styles.buttonDisabled]}
            onPress={handleStartDecisionSession}
            disabled={startingDecision}
          >
            <Text style={styles.buttonText}>
              {startingDecision ? "Starting..." : "Start Decision Session"}
            </Text>
          </Pressable>
        ) : (
          <View style={styles.waitCard}>
            <Text style={styles.waitText}>
              Waiting for the host to start the decision session...
            </Text>
          </View>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0f172a",
    padding: 24,
    justifyContent: "center",
  },
  backButton: {
    position: "absolute",
    top: 70,
    left: 24,
  },
  backText: {
    color: "white",
    fontSize: 18,
    fontWeight: "600",
  },
  label: {
    color: "#93c5fd",
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 8,
  },
  roomName: {
    color: "white",
    fontSize: 34,
    fontWeight: "800",
    marginBottom: 10,
  },
  code: {
    color: "#93c5fd",
    fontSize: 18,
    marginBottom: 8,
  },
  hostText: {
    color: "#cbd5e1",
    fontSize: 15,
    marginBottom: 20,
  },
  card: {
    backgroundColor: "#1e293b",
    borderRadius: 14,
    padding: 18,
    marginBottom: 18,
  },
  cardTitle: {
    color: "white",
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 12,
  },
  player: {
    color: "#cbd5e1",
    fontSize: 16,
    marginBottom: 6,
  },
  button: {
    backgroundColor: "#2563eb",
    padding: 16,
    borderRadius: 12,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: "white",
    textAlign: "center",
    fontWeight: "700",
    fontSize: 16,
  },
  waitCard: {
    backgroundColor: "#1e293b",
    padding: 16,
    borderRadius: 12,
  },
  waitText: {
    color: "#cbd5e1",
    textAlign: "center",
    fontSize: 15,
  },
});