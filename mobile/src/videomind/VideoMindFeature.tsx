/**
 * VideoMindFeature — Self-Contained Embeddable React Native Feature Module
 * Drop this single component into ANY React Native / Expo Host App:
 *
 *   <VideoMindFeature
 *     apiUrl="https://your-videomind-server"
 *     userId={currentUser.id}
 *     lessonId={lesson.id}
 *     onBack={() => navigation.goBack()}
 *     onProgressChange={(avgMastery) => updateHostCourseProgress(avgMastery)}
 *   />
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
  ViewToken,
} from "react-native";
import { VideoMindApi } from "./api";
import { AskAISheet } from "./components/AskAISheet";
import { ConceptMapView } from "./components/ConceptMapView";
import { QuizCard } from "./components/QuizCard";
import { VideoCard } from "./components/VideoCard";
import { FeedItem, TreeResponse } from "./types";

export interface VideoMindFeatureProps {
  apiUrl: string;
  userId: string;
  lessonId: string;
  initialMode?: "all" | "weak";
  onBack?: () => void;
  onProgressChange?: (averageMastery: number, weakCount: number) => void;
}

const SPEEDS = [1.0, 1.25, 1.5];

export const VideoMindFeature: React.FC<VideoMindFeatureProps> = ({
  apiUrl,
  userId,
  lessonId,
  initialMode = "all",
  onBack,
  onProgressChange,
}) => {
  const api = useMemo(() => new VideoMindApi(apiUrl, userId), [apiUrl, userId]);
  const [tab, setTab] = useState<"reels" | "tree" | "weak">("reels");
  const [feedMode, setFeedMode] = useState<"all" | "weak">(initialMode);
  const [tree, setTree] = useState<TreeResponse | null>(null);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [weakCount, setWeakCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [feedHeight, setFeedHeight] = useState(600);
  const [muted, setMuted] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [submittingQuizId, setSubmittingQuizId] = useState<string | null>(null);
  const [qaOpen, setQaOpen] = useState(false);
  const [qaConceptId, setQaConceptId] = useState<string | null>(null);

  const listRef = useRef<FlatList<FeedItem>>(null);

  const loadAll = useCallback(
    async (modeOverride?: "all" | "weak") => {
      const m = modeOverride ?? feedMode;
      setError(null);
      try {
        const [treeData, feedData] = await Promise.all([api.getTree(lessonId), api.getFeed(lessonId, m)]);
        setTree(treeData);
        setFeed(feedData.items);
        setWeakCount(feedData.weak_count);
        onProgressChange?.(treeData.average_mastery, feedData.weak_count);
      } catch (e: any) {
        setError(e?.message || "Could not connect to VideoMind server.");
      } finally {
        setLoading(false);
      }
    },
    [api, lessonId, feedMode, onProgressChange]
  );

  useEffect(() => {
    setLoading(true);
    loadAll(initialMode);
  }, [lessonId, apiUrl, userId]);

  const onFeedLayout = (e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    if (h > 100 && h !== feedHeight) setFeedHeight(h);
  };

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 65 }).current;
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    if (viewableItems.length > 0 && viewableItems[0].index != null) {
      setActiveIndex(viewableItems[0].index);
    }
  }).current;

  const handleSelectQuiz = async (quizId: string, optionId: string) => {
    setSubmittingQuizId(quizId);
    try {
      await api.submitQuiz(lessonId, quizId, optionId);
      await loadAll();
    } finally {
      setSubmittingQuizId(null);
    }
  };

  const scrollToIndex = (index: number) => {
    if (!feed.length) return;
    const clamped = Math.max(0, Math.min(feed.length - 1, index));
    listRef.current?.scrollToIndex({ index: clamped, animated: true });
    setActiveIndex(clamped);
  };

  const jumpToConcept = async (conceptId: string) => {
    if (feedMode !== "all") {
      setFeedMode("all");
      await loadAll("all");
    }
    setTab("reels");
    setTimeout(() => {
      const idx = feed.findIndex(
        (it) => (it.reel && it.reel.concept_id === conceptId) || (it.quiz && it.quiz.concept_id === conceptId)
      );
      if (idx >= 0) scrollToIndex(idx);
    }, 120);
  };

  const playbackRate = SPEEDS[speedIdx];

  return (
    <View style={styles.root}>
      {/* Embedded Header Bar */}
      <View style={styles.header}>
        {onBack ? (
          <Pressable style={styles.backBtn} onPress={onBack}>
            <Text style={styles.backText}>← Back</Text>
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {tree?.meta.topic || "Smart Reels"}
          </Text>
          <Text style={styles.headerSub} numberOfLines={1}>
            {tree?.meta.instructor || "VideoMind Feature"}
          </Text>
        </View>
        <Pressable style={styles.pillBtn} onPress={() => setSpeedIdx((i) => (i + 1) % SPEEDS.length)}>
          <Text style={styles.pillBtnText}>{playbackRate}×</Text>
        </Pressable>
        <Pressable style={styles.pillBtn} onPress={() => setMuted((m) => !m)}>
          <Text style={styles.pillBtnText}>{muted ? "🔇" : "🔊"}</Text>
        </Pressable>
      </View>

      {/* Main Content Area */}
      <View style={styles.body}>
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#38bdf8" />
            <Text style={styles.centerText}>Loading Smart Reels...</Text>
          </View>
        ) : error ? (
          <View style={styles.center}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable style={styles.retryBtn} onPress={() => loadAll()}>
              <Text style={styles.retryBtnText}>Retry Connection</Text>
            </Pressable>
          </View>
        ) : tab === "reels" ? (
          <View style={{ flex: 1 }} onLayout={onFeedLayout}>
            {feedMode === "weak" ? (
              <View style={styles.weakBanner}>
                <Text style={styles.weakBannerText}>⚡ Focused Weak-Point AI Recaps</Text>
                <Pressable
                  style={styles.weakExitBtn}
                  onPress={() => {
                    setFeedMode("all");
                    loadAll("all");
                  }}
                >
                  <Text style={styles.weakExitText}>Show All</Text>
                </Pressable>
              </View>
            ) : null}

            <FlatList
              ref={listRef}
              data={feed}
              keyExtractor={(item, idx) =>
                item.type === "quiz" ? `q-${item.quiz?.id}-${idx}` : `r-${item.reel?.id}-${idx}`
              }
              pagingEnabled
              showsVerticalScrollIndicator={false}
              decelerationRate="fast"
              snapToInterval={feedHeight}
              snapToAlignment="start"
              getItemLayout={(_, index) => ({ length: feedHeight, offset: feedHeight * index, index })}
              viewabilityConfig={viewabilityConfig}
              onViewableItemsChanged={onViewableItemsChanged}
              renderItem={({ item, index }) => {
                if (item.type === "quiz") {
                  return (
                    <QuizCard
                      item={item}
                      height={feedHeight}
                      submitting={submittingQuizId === item.quiz?.id}
                      onSelectOption={handleSelectQuiz}
                      onWatchRecap={() => scrollToIndex(index + 1)}
                    />
                  );
                }
                return (
                  <VideoCard
                    item={item}
                    videoUrl={api.resolveMediaUrl(item.reel?.video_url || "")}
                    isActive={tab === "reels" && !qaOpen && activeIndex === index}
                    muted={muted}
                    playbackRate={playbackRate}
                    height={feedHeight}
                    onOpenAsk={(cid) => {
                      setQaConceptId(cid);
                      setQaOpen(true);
                    }}
                    onOpenTree={() => setTab("tree")}
                    onRetryQuiz={item.reel?.variant === "recap" ? () => scrollToIndex(index - 1) : undefined}
                  />
                );
              }}
            />
          </View>
        ) : tab === "tree" ? (
          <ConceptMapView
            tree={tree}
            onJumpToConcept={jumpToConcept}
            onStartWeakMode={() => {
              setFeedMode("weak");
              setTab("reels");
              loadAll("weak");
            }}
          />
        ) : (
          <ConceptMapView
            tree={tree}
            onlyWeak
            onJumpToConcept={jumpToConcept}
            onStartWeakMode={() => {
              setFeedMode("weak");
              setTab("reels");
              loadAll("weak");
            }}
          />
        )}
      </View>

      {/* Bottom Tab Bar */}
      <View style={styles.bottomBar}>
        <Pressable style={styles.tabBtn} onPress={() => setTab("tree")}>
          <Text style={[styles.tabText, tab === "tree" && styles.tabActive]}>📚 Concepts</Text>
        </Pressable>
        <Pressable style={styles.tabBtn} onPress={() => setTab("reels")}>
          <Text style={[styles.tabText, tab === "reels" && styles.tabActive]}>🎬 Smart Reels</Text>
        </Pressable>
        <Pressable style={styles.tabBtn} onPress={() => setTab("weak")}>
          <Text style={[styles.tabText, tab === "weak" && styles.tabActive]}>
            🎯 Weak {weakCount > 0 ? `(${weakCount})` : ""}
          </Text>
        </Pressable>
      </View>

      <AskAISheet
        visible={qaOpen}
        api={api}
        lessonId={lessonId}
        lessonTitle={tree?.meta.topic || "this lesson"}
        conceptId={qaConceptId}
        quickPrompts={tree?.meta.quick_prompts || []}
        onClose={() => setQaOpen(false)}
        onJumpToConcept={jumpToConcept}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#070c14" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#0f172a",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.16)",
  },
  backBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "#162036",
  },
  backText: { color: "#7dd3fc", fontWeight: "800", fontSize: 13 },
  headerTitle: { color: "#fff", fontWeight: "800", fontSize: 14 },
  headerSub: { color: "#94a3b8", fontSize: 11 },
  pillBtn: {
    backgroundColor: "#162036",
    borderColor: "rgba(148,163,184,0.22)",
    borderWidth: 1,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pillBtnText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  body: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  centerText: { color: "#94a3b8", fontSize: 14 },
  errorText: { color: "#fca5a5", textAlign: "center", fontSize: 14 },
  retryBtn: { backgroundColor: "#0284c7", paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 },
  retryBtnText: { color: "#fff", fontWeight: "800" },
  weakBanner: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "rgba(245,158,11,0.2)",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  weakBannerText: { color: "#fde68a", fontWeight: "800", fontSize: 12 },
  weakExitBtn: { backgroundColor: "#f59e0b", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99 },
  weakExitText: { color: "#000", fontWeight: "900", fontSize: 11 },
  bottomBar: {
    flexDirection: "row",
    backgroundColor: "#0f172a",
    borderTopWidth: 1,
    borderTopColor: "rgba(148,163,184,0.16)",
    paddingVertical: 10,
  },
  tabBtn: { flex: 1, alignItems: "center" },
  tabText: { color: "#94a3b8", fontSize: 12, fontWeight: "800" },
  tabActive: { color: "#38bdf8" },
});
