import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
    Alert,
    Pressable,
    SafeAreaView,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import {
    addDecisionOption,
    DecisionOption,
    deleteDecisionOption,
    getDecisionOptions,
    getOrCreateDecisionSession,
    updateDecisionTopic,
} from "../lib/decision";
import { supabase } from "../lib/supabase";

export default function DecisionSession() {
  const params = useLocalSearchParams<{
    roomCode?: string;
    playerName?: string;
  }>();

  const roomCode = String(params.roomCode ?? "");
  const playerName = String(params.playerName ?? "");

  const [sessionId, setSessionId] = useState("");
  const [topicInput, setTopicInput] = useState("");
  const [savedTopic, setSavedTopic] = useState("");
  const [optionInput, setOptionInput] = useState("");
  const [options, setOptions] = useState<DecisionOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingTopic, setSavingTopic] = useState(false);
  const [addingOption, setAddingOption] = useState(false);
  const [deletingOptionId, setDeletingOptionId] = useState("");

  const topicChanged = useMemo(() => {
    return topicInput.trim() !== savedTopic.trim();
  }, [topicInput, savedTopic]);

  async function refreshOptions(currentSessionId: string) {
    try {
      const latestOptions = await getDecisionOptions(currentSessionId);
      setOptions(latestOptions);
    } catch (error) {
      console.error(error);
    }
  }

  useEffect(() => {
    let mounted = true;

    async function loadSession() {
      if (!roomCode) {
        setLoading(false);
        return;
      }

      try {
        const session = await getOrCreateDecisionSession(roomCode);
        const sessionOptions = await getDecisionOptions(session.id);

        if (!mounted) return;

        setSessionId(session.id);
        setTopicInput(session.topic ?? "");
        setSavedTopic(session.topic ?? "");
        setOptions(sessionOptions);
      } catch (error) {
        console.error(error);
        Alert.alert("Error", "Could not load the decision session.");
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadSession();

    return () => {
      mounted = false;
    };
  }, [roomCode]);

  useEffect(() => {
    if (!sessionId) return;

    const sessionChannel = supabase
      .channel(`decision-session-${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "decision_sessions",
          filter: `id=eq.${sessionId}`,
        },
        (payload) => {
          const newTopic = String(payload.new?.topic ?? "");
          setSavedTopic(newTopic);
          setTopicInput(newTopic);
        }
      )
      .subscribe();

    const optionsChannel = supabase
      .channel(`decision-options-${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "decision_options",
          filter: `session_id=eq.${sessionId}`,
        },
        async () => {
          await refreshOptions(sessionId);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(sessionChannel);
      supabase.removeChannel(optionsChannel);
    };
  }, [sessionId]);

  async function saveTopic() {
    if (!sessionId) return;

    const trimmed = topicInput.trim();
    if (!trimmed) {
      Alert.alert("Missing topic", "Enter a decision topic first.");
      return;
    }

    try {
      setSavingTopic(true);
      await updateDecisionTopic(sessionId, trimmed);
      setSavedTopic(trimmed);
    } catch (error) {
      console.error(error);
      Alert.alert("Error", "Could not save topic.");
    } finally {
      setSavingTopic(false);
    }
  }

  async function handleAddOption() {
    if (!sessionId) return;

    const trimmed = optionInput.trim();
    if (!trimmed) return;

    try {
      setAddingOption(true);
      await addDecisionOption(sessionId, trimmed, playerName);

      await refreshOptions(sessionId);

      setOptionInput("");
    } catch (error) {
      console.error(error);
      Alert.alert("Error", "Could not add option.");
    } finally {
      setAddingOption(false);
    }
  }

  async function handleRemoveOption(optionId: string) {
    try {
      setDeletingOptionId(optionId);
      await deleteDecisionOption(optionId);

      await refreshOptions(sessionId);
    } catch (error) {
      console.error(error);
      Alert.alert("Error", "Could not remove option.");
    } finally {
      setDeletingOptionId("");
    }
  }

  function goToGameSelector() {
    if (!savedTopic.trim() || options.length < 2) {
      Alert.alert(
        "Not ready",
        "Add a topic and at least 2 options before choosing a game."
      );
      return;
    }

    router.push({
      pathname: "/game-selector" as any,
      params: {
        roomCode,
        playerName,
        sessionId,
      },
    });
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />

      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <Pressable style={styles.backButton} onPress={() => router.back()}>
            <Text style={styles.backText}>← Back</Text>
          </Pressable>

          <Text style={styles.title}>Decision Session</Text>
          <Text style={styles.roomText}>Room: {roomCode || "Unknown"}</Text>

          <View style={styles.statusBar}>
            <Text style={styles.statusBarText}>
              {savedTopic.trim() ? "Topic saved" : "No topic saved yet"}
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Decision Topic</Text>

            <TextInput
              style={styles.input}
              placeholder="What are we deciding?"
              placeholderTextColor="#94a3b8"
              value={topicInput}
              onChangeText={setTopicInput}
            />

            <Pressable
              style={[
                styles.button,
                (!topicChanged || savingTopic) && styles.buttonDisabled,
              ]}
              onPress={saveTopic}
              disabled={!topicChanged || savingTopic}
            >
              <Text style={styles.buttonText}>
                {savingTopic
                  ? "Saving..."
                  : savedTopic.trim()
                  ? "Update Topic"
                  : "Save Topic"}
              </Text>
            </Pressable>

            <Text style={styles.helperText}>
              {savedTopic.trim()
                ? `Current topic: ${savedTopic}`
                : "Save a topic so everyone in the room can see it."}
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Options</Text>

            <Pressable
              style={[styles.button, addingOption && styles.buttonDisabled]}
              onPress={handleAddOption}
              disabled={addingOption}
            >
              <Text style={styles.buttonText}>
                {addingOption ? "Adding..." : "Add Option"}
              </Text>
            </Pressable>

            <TextInput
              style={styles.input}
              placeholder="Type an option"
              placeholderTextColor="#94a3b8"
              value={optionInput}
              onChangeText={setOptionInput}
            />

            <Text style={styles.helperText}>
              Add options for everyone. Any player can remove unwanted options
              before the game starts.
            </Text>

            <View style={styles.optionsList}>
              {loading ? (
                <Text style={styles.emptyText}>Loading...</Text>
              ) : options.length === 0 ? (
                <Text style={styles.emptyText}>No options yet</Text>
              ) : (
                options.map((item) => (
                  <View key={item.id} style={styles.optionRow}>
                    <View style={styles.optionTextWrap}>
                      <Text style={styles.optionText}>{item.option_text}</Text>
                      {item.created_by ? (
                        <Text style={styles.optionMeta}>
                          added by {item.created_by}
                        </Text>
                      ) : null}
                    </View>

                    <Pressable
                      style={[
                        styles.removeButton,
                        deletingOptionId === item.id && styles.buttonDisabled,
                      ]}
                      onPress={() => handleRemoveOption(item.id)}
                      disabled={deletingOptionId === item.id}
                    >
                      <Text style={styles.removeButtonText}>
                        {deletingOptionId === item.id ? "..." : "Remove"}
                      </Text>
                    </Pressable>
                  </View>
                ))
              )}
            </View>
          </View>

          <Pressable style={styles.primaryButton} onPress={goToGameSelector}>
            <Text style={styles.primaryButtonText}>Choose Game</Text>
          </Pressable>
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
  scrollContent: {
    padding: 24,
    paddingTop: 20,
    paddingBottom: 40,
  },
  backButton: {
    marginBottom: 20,
    alignSelf: "flex-start",
  },
  backText: {
    color: "white",
    fontSize: 18,
    fontWeight: "600",
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: "white",
    marginBottom: 6,
  },
  roomText: {
    color: "#94a3b8",
    fontSize: 14,
    marginBottom: 14,
  },
  statusBar: {
    minHeight: 44,
    justifyContent: "center",
    backgroundColor: "#1e293b",
    borderRadius: 12,
    paddingHorizontal: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#334155",
  },
  statusBarText: {
    color: "#cbd5e1",
    fontSize: 14,
    fontWeight: "600",
  },
  card: {
    backgroundColor: "#1e293b",
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
  },
  sectionTitle: {
    color: "white",
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 12,
  },
  input: {
    backgroundColor: "#0f172a",
    padding: 14,
    borderRadius: 10,
    color: "white",
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#334155",
  },
  button: {
    backgroundColor: "#2563eb",
    padding: 14,
    borderRadius: 10,
    marginBottom: 12,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: "white",
    fontWeight: "700",
    textAlign: "center",
  },
  helperText: {
    color: "#94a3b8",
    fontSize: 14,
  },
  optionsList: {
    marginTop: 16,
  },
  optionRow: {
    backgroundColor: "#0f172a",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#334155",
    padding: 12,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  optionTextWrap: {
    flex: 1,
  },
  optionText: {
    color: "white",
    fontSize: 16,
    fontWeight: "600",
  },
  optionMeta: {
    color: "#94a3b8",
    fontSize: 13,
    marginTop: 2,
  },
  removeButton: {
    backgroundColor: "#334155",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  removeButtonText: {
    color: "white",
    fontSize: 13,
    fontWeight: "700",
  },
  emptyText: {
    color: "#94a3b8",
    fontSize: 16,
  },
  primaryButton: {
    backgroundColor: "#2563eb",
    padding: 14,
    borderRadius: 10,
    marginTop: 4,
  },
  primaryButtonText: {
    color: "white",
    fontWeight: "700",
    textAlign: "center",
    fontSize: 16,
  },
});