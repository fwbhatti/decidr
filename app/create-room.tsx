import { router, Stack } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { supabase } from "../lib/supabase";

export default function CreateRoom() {
  const [roomName, setRoomName] = useState("");
  const [playerName, setPlayerName] = useState("");
  const [creating, setCreating] = useState(false);

  async function handleCreateRoom() {
    if (creating) return;

    const trimmedRoomName = roomName.trim();
    const trimmedPlayerName = playerName.trim();

    if (!trimmedRoomName) {
      Alert.alert("Enter a room name");
      return;
    }

    if (!trimmedPlayerName) {
      Alert.alert("Enter your name");
      return;
    }

    try {
      setCreating(true);

      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let roomCode = "";

      for (let i = 0; i < 5; i++) {
        roomCode += chars[Math.floor(Math.random() * chars.length)];
      }

      const { error: roomError } = await supabase.from("rooms").insert({
        name: trimmedRoomName,
        code: roomCode,
        host_name: trimmedPlayerName,
        status: "lobby",
      });

      if (roomError) {
        Alert.alert("Error creating room", roomError.message);
        return;
      }

      const { error: playerError } = await supabase.from("players").insert({
        room_code: roomCode,
        name: trimmedPlayerName,
      });

      if (playerError) {
        Alert.alert("Error adding player", playerError.message);
        return;
      }

      router.push(
        `../room-lobby?roomName=${encodeURIComponent(trimmedRoomName)}&roomCode=${roomCode}&playerName=${encodeURIComponent(trimmedPlayerName)}`
      );
    } finally {
      setCreating(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.container}>
        <Pressable style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backText}>← Back</Text>
        </Pressable>

        <Text style={styles.title}>Create Room</Text>

        <TextInput
          style={styles.input}
          placeholder="Your Name"
          placeholderTextColor="#94a3b8"
          value={playerName}
          onChangeText={setPlayerName}
          editable={!creating}
        />

        <TextInput
          style={styles.input}
          placeholder="Room Name"
          placeholderTextColor="#94a3b8"
          value={roomName}
          onChangeText={setRoomName}
          editable={!creating}
        />

        <Pressable
          style={[styles.button, creating && styles.buttonDisabled]}
          onPress={handleCreateRoom}
          disabled={creating}
        >
          <Text style={styles.buttonText}>
            {creating ? "Creating..." : "Create"}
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