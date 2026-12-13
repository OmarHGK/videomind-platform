import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { ConceptNode, TreeResponse } from "../types";

interface ConceptMapViewProps {
  tree: TreeResponse | null;
  onlyWeak?: boolean;
  onJumpToConcept: (conceptId: string) => void;
  onStartWeakMode: () => void;
}

export const ConceptMapView: React.FC<ConceptMapViewProps> = ({
  tree,
  onlyWeak = false,
  onJumpToConcept,
  onStartWeakMode,
}) => {
  if (!tree) {
    return (
      <View style={styles.emptyWrap}>
        <Text style={styles.muted}>Loading concepts...</Text>
      </View>
    );
  }

  const concepts: ConceptNode[] = onlyWeak
    ? tree.concepts.filter((c) => c.is_weak)
    : tree.concepts;
  const avgPct = Math.round((tree.average_mastery || 0) * 100);

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <Text style={styles.heroTag}>
          {onlyWeak ? "ADAPTIVE MASTERY ENGINE" : tree.meta.mode_label}
        </Text>
        <Text style={styles.heroTitle}>
          {onlyWeak ? "Weak Points & AI Recaps" : tree.meta.topic}
        </Text>
        <Text style={styles.muted}>
          {onlyWeak
            ? "Miss any mini-quiz to flag weak points and auto-inject AI Robot Recaps."
            : tree.meta.source_label}
        </Text>
        {!onlyWeak ? (
          <View style={{ marginTop: 10, gap: 6 }}>
            <View style={styles.rowBetween}>
              <Text style={styles.muted}>Lesson Mastery</Text>
              <Text style={styles.pctText}>{avgPct}%</Text>
            </View>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${avgPct}%` }]} />
            </View>
          </View>
        ) : null}
      </View>

      {onlyWeak && concepts.length > 0 ? (
        <Pressable style={styles.weakCta} onPress={onStartWeakMode}>
          <Text style={styles.weakCtaText}>
            ⚡ Fix My {concepts.length} Weak Point{concepts.length > 1 ? "s" : ""} (AI Recaps)
          </Text>
        </Pressable>
      ) : null}

      {onlyWeak && concepts.length === 0 ? (
        <View style={styles.card}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>🎉 Zero Weak Points!</Text>
            <Text style={styles.muted}>
              Swipe through Smart Reels and answer a mini-quiz (try missing one to trigger an AI Robot Recap!).
            </Text>
          </View>
        </View>
      ) : null}

      {concepts.map((c) => {
        const pct = Math.round(c.mastery * 100);
        const dot = c.status === "mastered" ? `🟢 ${pct}%` : c.status === "weak" ? `🔴 ${pct}%` : `🟡 ${pct}%`;
        return (
          <Pressable key={c.id} style={styles.card} onPress={() => onJumpToConcept(c.id)}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.cardTitle}>
                {c.order_index}. {c.title}
              </Text>
              <Text style={styles.muted}>
                {c.page} · {c.subtitle}
              </Text>
            </View>
            <View
              style={[
                styles.badge,
                c.status === "mastered"
                  ? styles.bgGreen
                  : c.status === "weak"
                  ? styles.bgRed
                  : styles.bgAmber,
              ]}
            >
              <Text style={styles.badgeText}>{dot}</Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: "#070c14" },
  content: { padding: 14, gap: 10, paddingBottom: 28 },
  emptyWrap: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#070c14" },
  hero: {
    backgroundColor: "rgba(56,189,248,0.12)",
    borderColor: "rgba(148,163,184,0.2)",
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 4,
  },
  heroTag: { color: "#38bdf8", fontSize: 11, fontWeight: "800" },
  heroTitle: { color: "#fff", fontSize: 17, fontWeight: "800" },
  muted: { color: "#94a3b8", fontSize: 12, lineHeight: 17 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between" },
  pctText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  track: { height: 8, backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 99, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: "#22c55e", borderRadius: 99 },
  weakCta: {
    backgroundColor: "#ea580c",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  weakCtaText: { color: "#fff", fontSize: 15, fontWeight: "900" },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#0f172a",
    borderColor: "rgba(148,163,184,0.18)",
    borderWidth: 1,
    borderRadius: 14,
    padding: 13,
  },
  cardTitle: { color: "#f8fafc", fontSize: 14, fontWeight: "700" },
  badge: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 99 },
  bgGreen: { backgroundColor: "rgba(34,197,94,0.2)" },
  bgAmber: { backgroundColor: "rgba(245,158,11,0.2)" },
  bgRed: { backgroundColor: "rgba(239,68,68,0.22)" },
  badgeText: { color: "#f8fafc", fontSize: 11, fontWeight: "800" },
});
