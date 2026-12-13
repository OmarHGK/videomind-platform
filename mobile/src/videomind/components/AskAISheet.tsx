import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { VideoMindApi } from "../api";

interface ChatMsg {
  id: string;
  role: "user" | "ai";
  text: string;
  jumpConceptId?: string;
  page?: string;
}

interface AskAISheetProps {
  visible: boolean;
  api: VideoMindApi;
  lessonId: string;
  lessonTitle: string;
  conceptId: string | null;
  quickPrompts: string[];
  onClose: () => void;
  onJumpToConcept: (conceptId: string) => void;
}

export const AskAISheet: React.FC<AskAISheetProps> = ({
  visible,
  api,
  lessonId,
  lessonTitle,
  conceptId,
  quickPrompts,
  onClose,
  onJumpToConcept,
}) => {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const sendQuestion = async (raw: string) => {
    const q = raw.trim();
    if (!q || loading) return;
    setInput("");
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", text: q }]);
    setLoading(true);
    try {
      const res = await api.askQuestion(lessonId, q, conceptId);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "ai",
          text: res.answer,
          jumpConceptId: res.citation?.jump_concept_id,
          page: res.citation?.page,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, role: "ai", text: `Error: ${err?.message || "Failed to ask AI"}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.sheet}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Ask Lesson AI</Text>
              <Text style={styles.sub} numberOfLines={1}>
                Grounded in {lessonTitle}
              </Text>
            </View>
            <Pressable style={styles.closeBtn} onPress={onClose}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          {quickPrompts.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.promptsRow}>
              {quickPrompts.map((p, idx) => (
                <Pressable key={idx} style={styles.promptChip} onPress={() => sendQuestion(p)}>
                  <Text style={styles.promptChipText}>{p}</Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          <ScrollView style={styles.messages} contentContainerStyle={{ gap: 10, paddingVertical: 8 }}>
            {messages.length === 0 ? (
              <Text style={styles.empty}>
                Ask any question in English or Arabic — answers cite the exact teacher clip!
              </Text>
            ) : null}
            {messages.map((m) => (
              <View key={m.id} style={[styles.bubble, m.role === "user" ? styles.userBubble : styles.aiBubble]}>
                <Text style={styles.bubbleText}>{m.text}</Text>
                {m.jumpConceptId ? (
                  <Pressable
                    style={styles.jumpBtn}
                    onPress={() => {
                      onClose();
                      onJumpToConcept(m.jumpConceptId!);
                    }}
                  >
                    <Text style={styles.jumpBtnText}>▶ Jump to {m.page || "Teacher Clip"}</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
            {loading ? <ActivityIndicator color="#38bdf8" /> : null}
          </ScrollView>

          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              placeholder="Ask in English or Arabic..."
              placeholderTextColor="#64748b"
              value={input}
              onChangeText={setInput}
              onSubmitEditing={() => sendQuestion(input)}
            />
            <Pressable style={styles.sendBtn} onPress={() => sendQuestion(input)}>
              <Text style={styles.sendText}>Ask</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "flex-end" },
  sheet: {
    height: "78%",
    backgroundColor: "#0f172a",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 16,
    gap: 10,
  },
  handle: { width: 42, height: 4, borderRadius: 99, backgroundColor: "#334155", alignSelf: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { color: "#fff", fontSize: 17, fontWeight: "800" },
  sub: { color: "#94a3b8", fontSize: 12 },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#1e293b",
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: { color: "#fff", fontWeight: "800" },
  promptsRow: { maxHeight: 40 },
  promptChip: {
    backgroundColor: "rgba(56,189,248,0.14)",
    borderColor: "rgba(56,189,248,0.4)",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginRight: 8,
  },
  promptChipText: { color: "#bae6fd", fontSize: 12, fontWeight: "700" },
  messages: { flex: 1 },
  empty: { color: "#94a3b8", fontSize: 13, textAlign: "center", marginTop: 32 },
  bubble: { borderRadius: 14, padding: 12, maxWidth: "90%" },
  userBubble: { alignSelf: "flex-end", backgroundColor: "#0284c7" },
  aiBubble: {
    alignSelf: "flex-start",
    backgroundColor: "#162036",
    borderColor: "rgba(148,163,184,0.2)",
    borderWidth: 1,
  },
  bubbleText: { color: "#f8fafc", fontSize: 14, lineHeight: 20 },
  jumpBtn: {
    marginTop: 8,
    alignSelf: "flex-start",
    backgroundColor: "rgba(34,197,94,0.2)",
    borderColor: "rgba(34,197,94,0.5)",
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  jumpBtnText: { color: "#86efac", fontSize: 12, fontWeight: "800" },
  inputRow: { flexDirection: "row", gap: 8 },
  input: {
    flex: 1,
    backgroundColor: "#162036",
    borderColor: "rgba(148,163,184,0.25)",
    borderWidth: 1,
    borderRadius: 12,
    color: "#fff",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: {
    backgroundColor: "#38bdf8",
    borderRadius: 12,
    paddingHorizontal: 18,
    justifyContent: "center",
  },
  sendText: { color: "#000", fontWeight: "900", fontSize: 14 },
});
