import { router, Stack } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { supabase } from "../lib/supabase";

export default function JoinRoom() {
  const [playerName, setPlayerName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [joining, setJoining] = useState(false);

  async function handleJoin() {
    if (joining) return;

    const trimmedCode = roomCode.trim().toUpperCase();
    const trimmedName = playerName.trim();

    if (!trimmedName) {
      Alert.alert("Missing name", "Please enter your name.");
      return;
    }

    if (!trimmedCode) {
      Alert.alert("Missing code", "Please enter a room code.");
      return;
    }

    try {
      setJoining(true);

      const { data: room, error: roomError } = await supabase
        .from("rooms")
        .select("name, code")
        .eq("code", trimmedCode)
        .single();

      if (roomError || !room) {
        Alert.alert("Room not found", "That room does not exist.");
        return;
      }

      const { error: playerError } = await supabase.from("players").insert({
        room_code: trimmedCode,
        name: trimmedName,
      });

      if (playerError) {
        Alert.alert("Join failed", playerError.message);
        return;
      }

      router.push(
        `../room-lobby?roomName=${encodeURIComponent(room.name)}&roomCode=${room.code}&playerName=${encodeURIComponent(trimmedName)}`
      );
    } finally {
      setJoining(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.container}>
        <Pressable style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backText}>← Back</Text>
        </Pressable>

        <Text style={styles.title}>Join Room</Text>

        <TextInput
          style={styles.input}
          placeholder="Your Name"
          placeholderTextColor="#94a3b8"
          value={playerName}
          onChangeText={setPlayerName}
          editable={!joining}
        />

        <TextInput
          style={styles.input}
          placeholder="Enter Room Code"
          placeholderTextColor="#94a3b8"
          value={roomCode}
          onChangeText={(text) => setRoomCode(text.toUpperCase())}
          editable={!joining}
        />

        <Pressable
          style={[styles.button, joining && styles.buttonDisabled]}
          onPress={handleJoin}
          disabled={joining}
        >
          <Text style={styles.buttonText}>
            {joining ? "Joining..." : "Join"}
          </Text>
        </Pressable>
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
  title: {
    fontSize: 32,
    fontWeight: "800",
    color: "white",
    marginBottom: 24,
  },
  input: {
    backgroundColor: "#1e293b",
    padding: 14,
    borderRadius: 10,
    color: "white",
    marginBottom: 16,
  },
  button: {
    backgroundColor: "#2563eb",
    padding: 14,
    borderRadius: 10,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: "white",
    fontWeight: "700",
    textAlign: "center",
  },
});