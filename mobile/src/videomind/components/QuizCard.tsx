import React from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { FeedItem } from "../types";

interface QuizCardProps {
  item: FeedItem;
  height: number;
  submitting: boolean;
  onSelectOption: (quizId: string, optionId: string) => void;
  onWatchRecap: () => void;
}

export const QuizCard: React.FC<QuizCardProps> = ({
  item,
  height,
  submitting,
  onSelectOption,
  onWatchRecap,
}) => {
  const q = item.quiz!;
  const prev = item.previous_attempt;

  return (
    <View style={[styles.container, { height }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={styles.kicker}>📝 {q.source_label}</Text>
        <Text style={styles.question}>{q.question}</Text>

        <View style={styles.optionsList}>
          {q.options.map((opt) => {
            const isCorrectOpt = prev && opt.id === prev.correct_option;
            const isWrongSelected = prev && opt.id === prev.selected_option && !prev.is_correct;
            return (
              <Pressable
                key={opt.id}
                disabled={submitting}
                onPress={() => onSelectOption(q.id, opt.id)}
                style={[
                  styles.optionBtn,
                  isCorrectOpt && styles.optCorrect,
                  isWrongSelected && styles.optWrong,
                ]}
              >
                <View style={styles.letterBox}>
                  <Text style={styles.letterText}>{opt.id.toUpperCase()}</Text>
                </View>
                <Text style={styles.optionText}>{opt.text}</Text>
              </Pressable>
            );
          })}
        </View>

        {submitting ? <ActivityIndicator color="#38bdf8" style={{ marginTop: 10 }} /> : null}

        {prev ? (
          <View style={[styles.feedbackBox, prev.is_correct ? styles.fbOk : styles.fbBad]}>
            <Text style={styles.fbTitle}>
              {prev.is_correct ? "✅ Mastered! Swipe down to continue" : "❌ Weak Point Flagged"}
            </Text>
            <Text style={styles.fbBody}>{prev.explanation}</Text>
            {!prev.is_correct ? (
              <Pressable style={styles.recapCta} onPress={onWatchRecap}>
                <Text style={styles.recapCtaText}>🤖 Watch Auto-Injected AI Recap ↓</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { backgroundColor: "#0a1120", paddingHorizontal: 18 },
  scrollContent: { flexGrow: 1, justifyContent: "center", paddingVertical: 20, gap: 14 },
  kicker: { color: "#a78bfa", fontSize: 12, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.6 },
  question: { color: "#ffffff", fontSize: 19, fontWeight: "800", lineHeight: 26 },
  optionsList: { gap: 10 },
  optionBtn: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: "#162036",
    borderColor: "rgba(148,163,184,0.22)",
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 13,
  },
  optCorrect: { backgroundColor: "rgba(34,197,94,0.2)", borderColor: "#22c55e" },
  optWrong: { backgroundColor: "rgba(239,68,68,0.2)", borderColor: "#ef4444" },
  letterBox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  letterText: { color: "#fff", fontSize: 12, fontWeight: "900" },
  optionText: { flex: 1, color: "#f8fafc", fontSize: 14, fontWeight: "600", lineHeight: 20 },
  feedbackBox: { borderRadius: 14, padding: 14, borderWidth: 1, gap: 6 },
  fbOk: { backgroundColor: "rgba(34,197,94,0.14)", borderColor: "rgba(34,197,94,0.45)" },
  fbBad: { backgroundColor: "rgba(239,68,68,0.14)", borderColor: "rgba(239,68,68,0.45)" },
  fbTitle: { color: "#fff", fontSize: 14, fontWeight: "800" },
  fbBody: { color: "#e2e8f0", fontSize: 13, lineHeight: 19 },
  recapCta: {
    marginTop: 6,
    backgroundColor: "#ea580c",
    borderRadius: 11,
    paddingVertical: 12,
    alignItems: "center",
  },
  recapCtaText: { color: "#fff", fontSize: 14, fontWeight: "900" },
});
