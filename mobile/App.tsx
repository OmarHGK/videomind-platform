/**
 * Sample Host Mobile App ("EduHost") demonstrating how VideoMind plugs in as a
 * self-contained feature module (<VideoMindFeature />) inside an existing mobile app!
 *
 * Includes a built-in Server URL & User ID switcher so the built Android .apk
 * can connect to your free cloud server (Hugging Face Spaces) or local PC anytime.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { StatusBar } from "expo-status-bar";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { VideoMindApi } from "./src/videomind/api";
import { LessonSummary } from "./src/videomind/types";
import { VideoMindFeature } from "./src/videomind/VideoMindFeature";

const DEFAULT_SERVER_URL = "https://ethical-weddings-dryer-columns.trycloudflare.com"; // Live public HTTPS URL; editable anytime via ⚙ Server!
const STORAGE_URL_KEY = "videomind_server_url";
const STORAGE_USER_KEY = "videomind_user_id";

export default function App() {
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL);
  const [userId, setUserId] = useState("student-omar");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftUrl, setDraftUrl] = useState(DEFAULT_SERVER_URL);
  const [draftUser, setDraftUser] = useState("student-omar");

  const [lessons, setLessons] = useState<LessonSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // When activeLesson is set, the embedded <VideoMindFeature /> opens!
  const [activeLesson, setActiveLesson] = useState<{ id: string; mode: "all" | "weak" } | null>(null);

  useEffect(() => {
    (async () => {
      const savedUrl = (await AsyncStorage.getItem(STORAGE_URL_KEY)) || DEFAULT_SERVER_URL;
      const savedUser = (await AsyncStorage.getItem(STORAGE_USER_KEY)) || "student-omar";
      setServerUrl(savedUrl);
      setDraftUrl(savedUrl);
      setUserId(savedUser);
      setDraftUser(savedUser);
    })();
  }, []);

  const fetchLessons = useCallback(async () => {
    setError(null);
    try {
      const api = new VideoMindApi(serverUrl, userId);
      const data = await api.listLessons();
      setLessons((data.lessons || []).filter((l) => l.status === "ready"));
    } catch (e: any) {
      setError(e?.message || "Cannot reach server. Tap ⚙ Server to enter your VideoMind URL.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [serverUrl, userId]);

  useEffect(() => {
    setLoading(true);
    fetchLessons();
  }, [fetchLessons]);

  const saveSettings = async () => {
    const cleanUrl = draftUrl.trim().replace(/\/+$/, "") || DEFAULT_SERVER_URL;
    const cleanUser = draftUser.trim() || "student-omar";
    await AsyncStorage.setItem(STORAGE_URL_KEY, cleanUrl);
    await AsyncStorage.setItem(STORAGE_USER_KEY, cleanUser);
    setServerUrl(cleanUrl);
    setUserId(cleanUser);
    setSettingsOpen(false);
  };

  if (activeLesson) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar style="light" />
        <VideoMindFeature
          apiUrl={serverUrl}
          userId={userId}
          lessonId={activeLesson.id}
          initialMode={activeLesson.mode}
          onBack={() => {
            setActiveLesson(null);
            fetchLessons();
          }}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />

      {/* Sample Host App Header */}
      <View style={styles.hostHeader}>
        <View>
          <Text style={styles.hostKicker}>HOST LEARNING APP · EMBEDDED DEMO</Text>
          <Text style={styles.hostTitle}>My Courses</Text>
        </View>
        <Pressable style={styles.serverBtn} onPress={() => setSettingsOpen(true)}>
          <Text style={styles.serverBtnText}>⚙ Server</Text>
        </Pressable>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchLessons();
            }}
            tintColor="#38bdf8"
          />
        }
      >
        <View style={styles.connectedBanner}>
          <Text style={styles.connectedText} numberOfLines={1}>
            👤 {userId} · 🔗 {serverUrl}
          </Text>
        </View>

        {loading ? (
          <ActivityIndicator size="large" color="#38bdf8" style={{ marginTop: 40 }} />
        ) : error ? (
          <View style={styles.errCard}>
            <Text style={styles.errTitle}>Not connected to VideoMind Server</Text>
            <Text style={styles.errBody}>{error}</Text>
            <Pressable style={styles.primaryBtn} onPress={() => setSettingsOpen(true)}>
              <Text style={styles.primaryBtnText}>⚙ Set Server URL</Text>
            </Pressable>
          </View>
        ) : lessons.length === 0 ? (
          <View style={styles.errCard}>
            <Text style={styles.errTitle}>No Ready Lessons Yet</Text>
            <Text style={styles.errBody}>Upload a video in Creator Studio on the Web Platform and pull to refresh.</Text>
          </View>
        ) : (
          lessons.map((lesson) => {
            const pct = Math.round((lesson.average_mastery || 0) * 100);
            return (
              <View key={lesson.id} style={styles.lessonCard}>
                <Text style={styles.subjectTag}>
                  {lesson.subject} · {lesson.chapter}
                </Text>
                <Text style={styles.lessonTitle}>{lesson.title}</Text>
                <Text style={styles.lessonMeta}>
                  {lesson.instructor} · {lesson.concept_count} Smart Clips · Mastery {pct}%
                </Text>

                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${pct}%` }]} />
                </View>

                <View style={styles.btnRow}>
                  <Pressable
                    style={[styles.primaryBtn, { flex: 1 }]}
                    onPress={() => setActiveLesson({ id: lesson.id, mode: "all" })}
                  >
                    <Text style={styles.primaryBtnText}>⚡ Smart Reels</Text>
                  </Pressable>
                  {lesson.weak_count > 0 ? (
                    <Pressable
                      style={styles.weakBtn}
                      onPress={() => setActiveLesson({ id: lesson.id, mode: "weak" })}
                    >
                      <Text style={styles.weakBtnText}>🎯 Fix {lesson.weak_count}</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Server & Student Config Modal */}
      <Modal visible={settingsOpen} transparent animationType="fade" onRequestClose={() => setSettingsOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Connect to VideoMind Server</Text>
            <Text style={styles.modalHint}>
              Paste your Free Hugging Face Spaces URL (e.g. https://user-videomind.hf.space) or your PC local IP (e.g.
              http://192.168.1.5:8000).
            </Text>

            <Text style={styles.inputLabel}>Platform Server URL</Text>
            <TextInput
              style={styles.input}
              value={draftUrl}
              onChangeText={setDraftUrl}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="https://..."
              placeholderTextColor="#64748b"
            />

            <Text style={styles.inputLabel}>Student User ID</Text>
            <TextInput
              style={styles.input}
              value={draftUser}
              onChangeText={setDraftUser}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="student-omar"
              placeholderTextColor="#64748b"
            />

            <View style={styles.btnRow}>
              <Pressable style={styles.cancelBtn} onPress={() => setSettingsOpen(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.primaryBtn, { flex: 1 }]} onPress={saveSettings}>
                <Text style={styles.primaryBtnText}>Save &amp; Connect</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#080d16" },
  hostHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.16)",
    backgroundColor: "#0f172a",
  },
  hostKicker: { color: "#38bdf8", fontSize: 10, fontWeight: "800", letterSpacing: 0.7 },
  hostTitle: { color: "#fff", fontSize: 22, fontWeight: "900" },
  serverBtn: {
    backgroundColor: "#162036",
    borderColor: "rgba(56,189,248,0.4)",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  serverBtnText: { color: "#7dd3fc", fontWeight: "800", fontSize: 12 },
  listContent: { padding: 16, gap: 14 },
  connectedBanner: {
    backgroundColor: "rgba(56,189,248,0.1)",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  connectedText: { color: "#bae6fd", fontSize: 12, fontWeight: "600" },
  lessonCard: {
    backgroundColor: "#0f172a",
    borderColor: "rgba(148,163,184,0.18)",
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    gap: 8,
  },
  subjectTag: { color: "#38bdf8", fontSize: 11, fontWeight: "800" },
  lessonTitle: { color: "#fff", fontSize: 17, fontWeight: "800" },
  lessonMeta: { color: "#94a3b8", fontSize: 12 },
  track: { height: 7, backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 99, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: "#22c55e", borderRadius: 99 },
  btnRow: { flexDirection: "row", gap: 10, marginTop: 6 },
  primaryBtn: {
    backgroundColor: "#0284c7",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
  },
  primaryBtnText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  weakBtn: {
    backgroundColor: "#ea580c",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: "center",
  },
  weakBtnText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  errCard: {
    backgroundColor: "#0f172a",
    borderColor: "rgba(239,68,68,0.35)",
    borderWidth: 1,
    borderRadius: 16,
    padding: 18,
    gap: 10,
  },
  errTitle: { color: "#fff", fontSize: 16, fontWeight: "800" },
  errBody: { color: "#cbd5e1", fontSize: 13, lineHeight: 19 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    backgroundColor: "#0f172a",
    borderRadius: 20,
    padding: 18,
    gap: 10,
    borderColor: "rgba(148,163,184,0.22)",
    borderWidth: 1,
  },
  modalTitle: { color: "#fff", fontSize: 18, fontWeight: "900" },
  modalHint: { color: "#94a3b8", fontSize: 12, lineHeight: 18 },
  inputLabel: { color: "#cbd5e1", fontSize: 12, fontWeight: "700", marginTop: 4 },
  input: {
    backgroundColor: "#162036",
    borderColor: "rgba(148,163,184,0.25)",
    borderWidth: 1,
    borderRadius: 10,
    color: "#fff",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  cancelBtn: {
    backgroundColor: "#1e293b",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: "center",
  },
  cancelBtnText: { color: "#cbd5e1", fontWeight: "700" },
});
