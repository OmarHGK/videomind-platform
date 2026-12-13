import React, { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { AVPlaybackStatus, ResizeMode, Video } from "expo-av";
import { FeedItem } from "../types";

interface VideoCardProps {
  item: FeedItem;
  videoUrl: string;
  isActive: boolean;
  muted: boolean;
  playbackRate: number;
  height: number;
  onOpenAsk: (conceptId: string) => void;
  onOpenTree: () => void;
  onRetryQuiz?: () => void;
}

export const VideoCard: React.FC<VideoCardProps> = ({
  item,
  videoUrl,
  isActive,
  muted,
  playbackRate,
  height,
  onOpenAsk,
  onOpenTree,
  onRetryQuiz,
}) => {
  const reel = item.reel!;
  const isRecap = reel.variant === "recap";
  const videoRef = useRef<Video>(null);
  const [pausedByTap, setPausedByTap] = useState(false);
  const [captionText, setCaptionText] = useState("Tap video to pause/play · Synced captions");

  useEffect(() => {
    setPausedByTap(false);
  }, [isActive]);

  const handleStatus = (status: AVPlaybackStatus) => {
    if (!status.isLoaded || isRecap) return;
    const sec = (status.positionMillis || 0) / 1000;
    const cues = reel.captions || [];
    const active = cues.find((c) => sec >= c.start && sec <= c.end + 0.35);
    if (active && active.text !== captionText) {
      setCaptionText(active.text);
    }
  };

  if (isRecap) {
    if (videoUrl) {
      return (
        <View style={[styles.recapContainer, { height }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPausedByTap((p) => !p)}>
            <Video
              ref={videoRef}
              source={{ uri: videoUrl }}
              style={StyleSheet.absoluteFill}
              resizeMode={ResizeMode.COVER}
              shouldPlay={isActive && !pausedByTap}
              isLooping
              isMuted={muted}
              rate={playbackRate}
            />
          </Pressable>

          <View style={styles.recapTopOverlay} pointerEvents="none">
            <View style={styles.recapPill}>
              <Text style={styles.recapPillText}>{reel.badge}</Text>
            </View>
          </View>

          <View style={styles.recapBottomBar}>
            <Pressable style={[styles.actionBtn, styles.askBtn]} onPress={() => onOpenAsk(reel.concept_id)}>
              <Text style={styles.askBtnText}>💬 Ask AI</Text>
            </Pressable>
            {onRetryQuiz ? (
              <Pressable style={styles.actionBtn} onPress={onRetryQuiz}>
                <Text style={styles.actionBtnText}>↻ Retry Quiz ↑</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      );
    }

    // Interactive Chalkboard Fallback if Remotion MP4 wasn't rendered
    const rd = reel.recap_data || {};
    const cards = rd.cards || [];
    return (
      <View style={[styles.recapFallback, { height }]}>
        <ScrollView contentContainerStyle={styles.recapFallbackContent}>
          <View style={styles.recapPill}>
            <Text style={styles.recapPillText}>{reel.badge}</Text>
          </View>
          <Text style={styles.chalkHeadline}>{rd.headline || reel.title}</Text>
          {cards.map((c, idx) => (
            <View key={idx} style={styles.chalkCard}>
              <Text style={styles.chalkCardTitle}>
                {c.icon || "⚡"} {c.label}
              </Text>
              <Text style={styles.chalkCardBody}>{c.detail}</Text>
            </View>
          ))}
          {rd.exam_rule ? (
            <View style={styles.chalkRuleBox}>
              <Text style={styles.chalkRuleText}>★ {rd.exam_rule}</Text>
            </View>
          ) : null}
        </ScrollView>
        <View style={styles.recapBottomBar}>
          <Pressable style={[styles.actionBtn, styles.askBtn]} onPress={() => onOpenAsk(reel.concept_id)}>
            <Text style={styles.askBtnText}>💬 Ask AI</Text>
          </Pressable>
          {onRetryQuiz ? (
            <Pressable style={styles.actionBtn} onPress={onRetryQuiz}>
              <Text style={styles.actionBtnText}>↻ Retry Quiz ↑</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.teacherCard, { height }]}>
      <View style={styles.topBadge}>
        <Text style={styles.topBadgeText}>{reel.badge}</Text>
      </View>

      {/* Uncropped 16:9 Teacher Stage */}
      <Pressable style={styles.teacherVideoWrap} onPress={() => setPausedByTap((p) => !p)}>
        {videoUrl ? (
          <Video
            ref={videoRef}
            source={{ uri: videoUrl }}
            style={styles.teacherVideo}
            resizeMode={ResizeMode.CONTAIN}
            shouldPlay={isActive && !pausedByTap}
            isLooping
            isMuted={muted}
            rate={playbackRate}
            progressUpdateIntervalMillis={300}
            onPlaybackStatusUpdate={handleStatus}
          />
        ) : (
          <View style={styles.videoPlaceholder}>
            <Text style={styles.placeholderText}>Video clip unavailable</Text>
          </View>
        )}
        {pausedByTap ? (
          <View style={styles.pausedBadge}>
            <Text style={styles.pausedBadgeText}>▶ Tap to resume</Text>
          </View>
        ) : null}
      </Pressable>

      {/* Synced Live Captions */}
      <View style={styles.captionBox}>
        <Text style={styles.captionText} numberOfLines={3}>
          {captionText}
        </Text>
      </View>

      {/* Key Takeaways */}
      <ScrollView style={styles.takeawaysBox} contentContainerStyle={{ gap: 6 }}>
        <Text style={styles.conceptTitle}>{reel.title}</Text>
        {(reel.key_takeaways || []).map((t, i) => (
          <Text key={i} style={styles.takeawayBullet}>
            • {t}
          </Text>
        ))}
      </ScrollView>

      {/* Action Rail */}
      <View style={styles.actionRow}>
        <Pressable style={[styles.actionBtn, styles.askBtn]} onPress={() => onOpenAsk(reel.concept_id)}>
          <Text style={styles.askBtnText}>💬 Ask AI</Text>
        </Pressable>
        <Pressable style={styles.actionBtn} onPress={onOpenTree}>
          <Text style={styles.actionBtnText}>📚 Concept Map</Text>
        </Pressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  teacherCard: {
    backgroundColor: "#070c14",
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 10,
  },
  topBadge: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(56, 189, 248, 0.16)",
    borderColor: "rgba(56, 189, 248, 0.4)",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  topBadgeText: { color: "#7dd3fc", fontSize: 11, fontWeight: "800" },
  teacherVideoWrap: {
    width: "100%",
    aspectRatio: 16 / 9,
    backgroundColor: "#000",
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  teacherVideo: { width: "100%", height: "100%" },
  videoPlaceholder: { flex: 1, alignItems: "center", justifyContent: "center" },
  placeholderText: { color: "#94a3b8" },
  pausedBadge: {
    position: "absolute",
    alignSelf: "center",
    top: "42%",
    backgroundColor: "rgba(0,0,0,0.72)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  pausedBadgeText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  captionBox: {
    minHeight: 52,
    justifyContent: "center",
    backgroundColor: "rgba(15, 23, 42, 0.94)",
    borderColor: "rgba(250, 204, 21, 0.4)",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  captionText: { color: "#fef08a", fontSize: 13, fontWeight: "700", textAlign: "center", lineHeight: 18 },
  takeawaysBox: {
    flex: 1,
    backgroundColor: "rgba(22, 32, 54, 0.85)",
    borderColor: "rgba(148,163,184,0.18)",
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  conceptTitle: { color: "#ffffff", fontSize: 15, fontWeight: "800", marginBottom: 4 },
  takeawayBullet: { color: "#cbd5e1", fontSize: 13, lineHeight: 19 },
  actionRow: { flexDirection: "row", gap: 8 },
  actionBtn: {
    flex: 1,
    backgroundColor: "#0f172a",
    borderColor: "rgba(148,163,184,0.25)",
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
  },
  actionBtnText: { color: "#f8fafc", fontSize: 13, fontWeight: "700" },
  askBtn: {
    backgroundColor: "rgba(56, 189, 248, 0.18)",
    borderColor: "rgba(56, 189, 248, 0.48)",
  },
  askBtnText: { color: "#7dd3fc", fontSize: 13, fontWeight: "800" },
  recapContainer: { backgroundColor: "#0c1f18", position: "relative" },
  recapTopOverlay: { position: "absolute", top: 12, left: 12, right: 12 },
  recapPill: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(245, 158, 11, 0.92)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  recapPillText: { color: "#000", fontSize: 11, fontWeight: "900" },
  recapBottomBar: {
    position: "absolute",
    bottom: 14,
    left: 14,
    right: 14,
    flexDirection: "row",
    gap: 8,
  },
  recapFallback: { backgroundColor: "#0f2920", position: "relative" },
  recapFallbackContent: { padding: 16, paddingBottom: 80, gap: 12 },
  chalkHeadline: { color: "#fde047", fontSize: 21, fontWeight: "900" },
  chalkCard: {
    backgroundColor: "rgba(0,0,0,0.28)",
    borderColor: "rgba(56,189,248,0.5)",
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  chalkCardTitle: { color: "#fff", fontSize: 15, fontWeight: "800" },
  chalkCardBody: { color: "#d1fae5", fontSize: 13, lineHeight: 19 },
  chalkRuleBox: {
    backgroundColor: "rgba(250,204,21,0.14)",
    borderColor: "#fde047",
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderRadius: 12,
    padding: 12,
  },
  chalkRuleText: { color: "#fef08a", fontSize: 13, fontWeight: "800" },
});
