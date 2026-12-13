/* VideoMind (Laqta) Unified Web Platform — Student App + Creator Studio + APK Settings */

const state = {
  userId: "demo-student",
  lessons: [],
  currentLessonId: null,
  currentTree: null,
  currentFeed: [],
  feedMode: "all", // 'all' | 'weak'
  muted: false,
  playbackRate: 1.0,
  sourceMode: "upload", // 'upload' | 'url'
  activeConceptId: null,
  jobPollTimer: null,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}), "X-User-Id": state.userId };
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `HTTP ${res.status}`);
  }
  return data;
}

/* ==================== NAVIGATION ==================== */
function switchPage(pageName) {
  $$(".top-tab").forEach((b) => b.classList.toggle("active", b.dataset.page === pageName));
  $$(".page").forEach((p) => p.classList.toggle("active", p.id === `page-${pageName}`));
  if (pageName === "studio") {
    loadStudioStatus();
    loadJobs();
    renderStudioLessons();
  }
  if (pageName === "settings") {
    $("#server-url-display").textContent = window.location.origin;
    loadStudioStatus();
  }
}

function switchPhoneTab(tabName) {
  $$(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabName));
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${tabName}`));
  if (tabName !== "reels") pauseAllVideos();
}

function pauseAllVideos() {
  $$("#reels-feed video").forEach((v) => {
    try { v.pause(); } catch {}
  });
}

/* ==================== STUDENT PLATFORM ==================== */
async function loadLessons(keepSelected = true) {
  const data = await api("/api/lessons");
  state.lessons = data.lessons || [];
  renderLessonSidebar();
  renderStudioLessons();

  const readyLessons = state.lessons.filter((l) => l.status === "ready");
  if (!keepSelected || !state.currentLessonId || !readyLessons.some((l) => l.id === state.currentLessonId)) {
    state.currentLessonId = data.default_lesson || (readyLessons[0] && readyLessons[0].id) || null;
  }
  if (state.currentLessonId) {
    await selectLesson(state.currentLessonId, false);
  }
}

function renderLessonSidebar() {
  const container = $("#lesson-list");
  if (!state.lessons.length) {
    container.innerHTML = `<p class="muted-sm">No lessons yet. Click <strong>+ New</strong> to auto-process a video!</p>`;
    return;
  }
  container.innerHTML = state.lessons
    .map((l) => {
      const isActive = l.id === state.currentLessonId;
      const pct = Math.round((l.average_mastery || 0) * 100);
      const statusBadge =
        l.status === "ready"
          ? `<span class="pill-ready">LIVE · ${pct}%</span>`
          : l.status === "processing"
          ? `<span class="pill-proc">⏳ Processing</span>`
          : `<span class="pill-weak">Failed</span>`;
      const weakPill = l.weak_count > 0 ? `<span class="pill-weak">${l.weak_count} weak</span>` : "";
      return `
        <div class="lesson-item ${isActive ? "active" : ""}" data-lesson-id="${l.id}" data-status="${l.status}">
          <div class="lesson-item-title">${escapeHtml(l.title)}</div>
          <div class="lesson-item-meta">
            ${statusBadge}
            ${weakPill}
            <span>${l.concept_count} clips</span>
            <span>· ${escapeHtml(l.subject)}</span>
          </div>
        </div>
      `;
    })
    .join("");

  container.querySelectorAll(".lesson-item").forEach((el) => {
    el.addEventListener("click", () => {
      if (el.dataset.status !== "ready") {
        switchPage("studio");
        return;
      }
      selectLesson(el.dataset.lessonId);
    });
  });
}

async function selectLesson(lessonId, resetMode = true) {
  state.currentLessonId = lessonId;
  if (resetMode) state.feedMode = "all";
  renderLessonSidebar();
  await Promise.all([loadTree(), loadFeed()]);
}

async function loadTree() {
  if (!state.currentLessonId) return;
  const data = await api(`/api/tree?lesson=${encodeURIComponent(state.currentLessonId)}`);
  state.currentTree = data;

  const meta = data.meta;
  $("#phone-lesson-title").textContent = meta.topic || meta.title;
  $("#phone-lesson-sub").textContent = `${meta.instructor} · ${meta.subject}`;
  $("#tree-hero-tag").textContent = meta.mode_label || "HYBRID LESSON";
  $("#tree-hero-title").textContent = meta.chapter || meta.title;
  $("#tree-hero-sub").textContent = meta.source_label || meta.topic;

  const avgPct = Math.round((data.average_mastery || 0) * 100);
  $("#tree-avg-pct").textContent = `${avgPct}%`;
  $("#tree-avg-bar").style.width = `${avgPct}%`;

  // Populate Ask-AI quick prompts
  $("#qa-sub").textContent = `Grounded in ${meta.topic}`;
  const prompts = meta.quick_prompts || [];
  $("#qa-quick-prompts").innerHTML = prompts
    .map((p) => `<button type="button" class="prompt-chip">${escapeHtml(p)}</button>`)
    .join("");
  $$("#qa-quick-prompts .prompt-chip").forEach((btn) => {
    btn.addEventListener("click", () => submitAskQuestion(btn.textContent));
  });

  // Render Concept Tree List
  const concepts = data.concepts || [];
  $("#tree-list").innerHTML = concepts
    .map((c) => {
      const pct = Math.round(c.mastery * 100);
      const label = c.status === "mastered" ? `🟢 ${pct}%` : c.status === "weak" ? `🔴 ${pct}%` : `🟡 ${pct}%`;
      return `
        <div class="tree-card" data-jump-cid="${c.id}">
          <div>
            <div class="tree-card-title">${c.order_index}. ${escapeHtml(c.title)}</div>
            <div class="tree-card-sub">${escapeHtml(c.page)} · ${escapeHtml(c.subtitle)}</div>
          </div>
          <span class="status-dot status-${c.status}">${label}</span>
        </div>
      `;
    })
    .join("");

  $$("#tree-list .tree-card").forEach((el) => {
    el.addEventListener("click", () => jumpToConcept(el.dataset.jumpCid));
  });

  // Render Weak Points Tab
  const weakConcepts = concepts.filter((c) => c.is_weak);
  const badge = $("#weak-badge");
  if (weakConcepts.length > 0) {
    badge.textContent = weakConcepts.length;
    badge.classList.remove("hidden");
    $("#weak-cta-container").innerHTML = `
      <button id="btn-start-weak-mode" class="btn-primary-lg" style="margin-bottom: 10px;">
        ⚡ Fix My ${weakConcepts.length} Weak Point${weakConcepts.length > 1 ? "s" : ""} (AI Recaps)
      </button>
    `;
    $("#btn-start-weak-mode").addEventListener("click", async () => {
      state.feedMode = "weak";
      switchPhoneTab("reels");
      await loadFeed();
    });
  } else {
    badge.classList.add("hidden");
    $("#weak-cta-container").innerHTML = `
      <div class="tree-card" style="cursor:default;">
        <div>
          <div class="tree-card-title">🎉 Zero Weak Points Right Now!</div>
          <div class="tree-card-sub">Try answering a mini-quiz in Smart Reels (miss one on purpose to see the auto-injected AI Robot Recap!).</div>
        </div>
      </div>
    `;
  }

  $("#weak-list").innerHTML = weakConcepts
    .map((c) => `
      <div class="tree-card" data-jump-cid="${c.id}">
        <div>
          <div class="tree-card-title">🔴 ${escapeHtml(c.title)}</div>
          <div class="tree-card-sub">AI Robot Recap ready · ${escapeHtml(c.page)}</div>
        </div>
        <span class="status-dot status-weak">${Math.round(c.mastery * 100)}%</span>
      </div>
    `)
    .join("");
  $$("#weak-list .tree-card").forEach((el) => {
    el.addEventListener("click", () => jumpToConcept(el.dataset.jumpCid));
  });
}

async function loadFeed(preserveScrollIndex = null) {
  if (!state.currentLessonId) return;
  const data = await api(
    `/api/feed?lesson=${encodeURIComponent(state.currentLessonId)}&mode=${encodeURIComponent(state.feedMode)}`
  );
  state.currentFeed = data.items || [];
  $("#feed-mode-banner").classList.toggle("hidden", state.feedMode !== "weak");
  renderFeed(preserveScrollIndex);
}

function renderFeed(preserveScrollIndex = null) {
  const container = $("#reels-feed");
  if (!state.currentFeed.length) {
    container.innerHTML = `<div class="feed-card quiz-card"><p class="muted">No cards in this feed mode.</p></div>`;
    return;
  }

  container.innerHTML = state.currentFeed
    .map((item, idx) => {
      if (item.type === "quiz") return renderQuizCard(item, idx);
      if (item.reel.variant === "recap") return renderRecapCard(item, idx);
      return renderTeacherCard(item, idx);
    })
    .join("");

  bindFeedInteractions();

  if (preserveScrollIndex !== null) {
    const cards = container.querySelectorAll(".feed-card");
    if (cards[preserveScrollIndex]) {
      cards[preserveScrollIndex].scrollIntoView({ behavior: "instant" });
    }
  }
  setupAutoPlayObserver();
}

function renderTeacherCard(item, idx) {
  const r = item.reel;
  const takeaways = (r.key_takeaways || [])
    .map((t) => `<li>${escapeHtml(t)}</li>`)
    .join("");

  return `
    <article class="feed-card teacher-card" data-idx="${idx}" data-concept-id="${r.concept_id}">
      <span class="clip-top-badge">${escapeHtml(r.badge)}</span>
      <div class="teacher-video-wrap">
        <video
          src="${escapeHtml(r.video_url)}"
          playsinline
          loop
          preload="metadata"
          data-captions='${escapeAttr(JSON.stringify(r.captions || []))}'
        ></video>
      </div>
      <div class="live-caption-box" data-caption-out>Tap video to play/pause · Live synced captions appear here</div>
      <div class="takeaways-box">
        <h4>${escapeHtml(r.title)}</h4>
        <ul>${takeaways}</ul>
      </div>
      <div class="card-action-bar">
        <button class="action-chip ask" data-action="ask" data-cid="${r.concept_id}">💬 Ask AI</button>
        <button class="action-chip" data-action="notes" data-idx="${idx}">📝 Notes</button>
        <button class="action-chip" data-action="tree">📚 Map</button>
      </div>
    </article>
  `;
}

function renderRecapCard(item, idx) {
  const r = item.reel;
  const hasVideo = Boolean(r.video_url);
  if (hasVideo) {
    return `
      <article class="feed-card recap-card" data-idx="${idx}" data-concept-id="${r.concept_id}">
        <video class="recap-video-full" src="${escapeHtml(r.video_url)}" playsinline loop preload="metadata"></video>
        <div class="recap-overlay-top">
          <span class="recap-pill">${escapeHtml(r.badge)}</span>
        </div>
        <div class="recap-overlay-bottom">
          <button class="action-chip ask" data-action="ask" data-cid="${r.concept_id}">💬 Ask AI</button>
          <button class="action-chip" data-action="prev">↻ Retry Quiz ↑</button>
        </div>
      </article>
    `;
  }

  // Interactive Chalkboard Fallback when Remotion MP4 wasn't rendered
  const rd = r.recap_data || {};
  const isRtl = r.language === "ar" || rd.language === "ar";
  const cardsHtml = (rd.cards || [])
    .map(
      (c) => `
      <div class="chalk-step-card">
        <strong>${escapeHtml(c.icon || "⚡")} ${escapeHtml(c.label || "")}</strong>
        <p>${escapeHtml(c.detail || "")}</p>
      </div>`
    )
    .join("");
  return `
    <article class="feed-card recap-card" data-idx="${idx}" data-concept-id="${r.concept_id}">
      <div class="recap-chalk-fallback" dir="${isRtl ? "rtl" : "ltr"}">
        <span class="recap-pill" style="align-self:flex-start;">${escapeHtml(r.badge)}</span>
        <h3>${escapeHtml(rd.headline || r.title)}</h3>
        ${cardsHtml}
        ${rd.exam_rule ? `<div class="chalk-rule">★ ${escapeHtml(rd.exam_rule)}</div>` : ""}
      </div>
      <div class="recap-overlay-bottom">
        <button class="action-chip ask" data-action="ask" data-cid="${r.concept_id}">💬 Ask AI</button>
        <button class="action-chip" data-action="prev">↻ Retry Quiz ↑</button>
      </div>
    </article>
  `;
}

function renderQuizCard(item, idx) {
  const q = item.quiz;
  const prev = item.previous_attempt;
  const optionsHtml = (q.options || [])
    .map((o) => {
      let cls = "";
      if (prev) {
        if (o.id === prev.correct_option) cls = "correct";
        else if (o.id === prev.selected_option && !prev.is_correct) cls = "wrong";
      }
      return `
        <button class="quiz-opt-btn ${cls}" data-quiz-id="${q.id}" data-opt="${o.id}" data-idx="${idx}">
          <span class="opt-letter">${escapeHtml(o.id.toUpperCase())}</span>
          <span>${escapeHtml(o.text)}</span>
        </button>
      `;
    })
    .join("");

  let fbHtml = "";
  if (prev) {
    fbHtml = `
      <div class="quiz-feedback ${prev.is_correct ? "ok" : "bad"}">
        <strong>${prev.is_correct ? "✅ Mastered!" : "❌ Not quite — Weak Point Flagged"}</strong><br/>
        ${escapeHtml(prev.explanation)}
        ${
          !prev.is_correct
            ? `<button class="btn-watch-recap" data-action="next">🤖 Watch Auto-Injected AI Recap ↓</button>`
            : ""
        }
      </div>
    `;
  }

  return `
    <article class="feed-card quiz-card" data-idx="${idx}" data-concept-id="${q.concept_id}">
      <div class="quiz-kicker">📝 ${escapeHtml(q.source_label)}</div>
      <div class="quiz-question">${escapeHtml(q.question)}</div>
      <div class="quiz-options">${optionsHtml}</div>
      <div class="quiz-feedback-slot">${fbHtml}</div>
    </article>
  `;
}

function bindFeedInteractions() {
  $$("#reels-feed video").forEach((vid) => {
    vid.muted = state.muted;
    vid.playbackRate = state.playbackRate;
    vid.addEventListener("click", () => {
      if (vid.paused) vid.play().catch(() => {});
      else vid.pause();
    });
    const capAttr = vid.dataset.captions;
    const capOut = vid.closest(".feed-card")?.querySelector("[data-caption-out]");
    if (capAttr && capOut) {
      let cues = [];
      try { cues = JSON.parse(capAttr); } catch {}
      vid.addEventListener("timeupdate", () => {
        const t = vid.currentTime;
        const active = cues.find((c) => t >= c.start && t <= c.end + 0.3);
        if (active) capOut.textContent = active.text;
      });
    }
  });

  $$("#reels-feed .quiz-opt-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.idx);
      const res = await api("/api/quiz/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quiz_id: btn.dataset.quizId,
          selected_option: btn.dataset.opt,
          lesson: state.currentLessonId,
        }),
      });
      await Promise.all([loadTree(), loadLessons(true), loadFeed(idx)]);
      // If wrong, gently pulse the recap button
      if (res.recap_injected) {
        const cards = $$("#reels-feed .feed-card");
        const recapBtn = cards[idx]?.querySelector(".btn-watch-recap");
        if (recapBtn) recapBtn.focus();
      }
    });
  });

  $$("#reels-feed [data-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const act = btn.dataset.action;
      if (act === "ask") openQaSheet(btn.dataset.cid);
      else if (act === "notes") openNotesSheet(Number(btn.dataset.idx));
      else if (act === "tree") switchPhoneTab("tree");
      else if (act === "next") scrollFeedBy(1);
      else if (act === "prev") scrollFeedBy(-1);
    });
  });
}

let feedObserver = null;
function setupAutoPlayObserver() {
  if (feedObserver) feedObserver.disconnect();
  const root = $("#reels-feed");
  feedObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        const vid = entry.target.querySelector("video");
        if (entry.isIntersecting && entry.intersectionRatio > 0.65) {
          state.activeConceptId = entry.target.dataset.conceptId || null;
          if (vid && $("#view-reels").classList.contains("active")) {
            vid.muted = state.muted;
            vid.playbackRate = state.playbackRate;
            vid.play().catch(() => {});
          }
        } else if (vid) {
          vid.pause();
        }
      });
    },
    { root, threshold: [0.65] }
  );
  root.querySelectorAll(".feed-card").forEach((c) => feedObserver.observe(c));
}

function scrollFeedBy(delta) {
  const feed = $("#reels-feed");
  const cardH = feed.clientHeight || 600;
  const curr = Math.round(feed.scrollTop / cardH);
  const next = Math.max(0, Math.min(state.currentFeed.length - 1, curr + delta));
  feed.scrollTo({ top: next * cardH, behavior: "smooth" });
}

function jumpToConcept(conceptId) {
  if (state.feedMode !== "all") {
    state.feedMode = "all";
    loadFeed().then(() => scrollToConceptCard(conceptId));
  } else {
    scrollToConceptCard(conceptId);
  }
  switchPhoneTab("reels");
}

function scrollToConceptCard(conceptId) {
  const cards = $$("#reels-feed .feed-card");
  const target = cards.find((c) => c.dataset.conceptId === conceptId);
  if (target) target.scrollIntoView({ behavior: "smooth" });
}

/* ==================== ASK AI & NOTES SHEETS ==================== */
function openQaSheet(conceptId) {
  state.activeConceptId = conceptId || state.activeConceptId;
  pauseAllVideos();
  $("#qa-sheet").classList.remove("hidden");
  $("#qa-input").focus();
}

function openNotesSheet(idx) {
  const item = state.currentFeed[idx];
  if (!item || !item.reel) return;
  pauseAllVideos();
  $("#source-title").textContent = item.reel.title;
  $("#source-meta").textContent = `${item.page || ""} · ${item.reel.instructor || ""}`;
  $("#source-bullets").innerHTML = (item.reel.key_takeaways || [])
    .map((t) => `<li>${escapeHtml(t)}</li>`)
    .join("");
  $("#source-sheet").classList.remove("hidden");
}

async function submitAskQuestion(questionText) {
  const q = (questionText || "").trim();
  if (!q || !state.currentLessonId) return;
  const box = $("#qa-messages");
  box.querySelector(".qa-empty")?.remove();
  box.insertAdjacentHTML("beforeend", `<div class="qa-bubble user">${escapeHtml(q)}</div>`);
  const thinkingId = `think-${Date.now()}`;
  box.insertAdjacentHTML("beforeend", `<div id="${thinkingId}" class="qa-bubble ai">Thinking...</div>`);
  box.scrollTop = box.scrollHeight;

  try {
    const res = await api("/api/qa/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: q,
        concept_id: state.activeConceptId,
        lesson: state.currentLessonId,
      }),
    });
    const el = document.getElementById(thinkingId);
    const cit = res.citation;
    el.innerHTML = `
      <div>${escapeHtml(res.answer)}</div>
      ${
        cit && cit.jump_concept_id
          ? `<button class="qa-jump-btn" data-jump="${escapeAttr(cit.jump_concept_id)}">▶ Jump to ${escapeHtml(cit.page || "Clip")}</button>`
          : ""
      }
    `;
    const jumpBtn = el.querySelector("[data-jump]");
    if (jumpBtn) {
      jumpBtn.addEventListener("click", () => {
        $("#qa-sheet").classList.add("hidden");
        jumpToConcept(jumpBtn.dataset.jump);
      });
    }
  } catch (err) {
    const el = document.getElementById(thinkingId);
    if (el) el.textContent = `Error: ${err.message}`;
  }
  box.scrollTop = box.scrollHeight;
}

/* ==================== CREATOR STUDIO (ZERO-MANUAL) ==================== */
async function loadStudioStatus() {
  try {
    const st = await api("/api/studio/status");
    const groqOk = st.groq_configured;
    const gemOk = st.gemini_configured;
    $("#studio-key-banner").innerHTML = `
      <div>${groqOk ? "🟢" : "🔴"} <strong>Groq Whisper:</strong> ${groqOk ? "Connected ($0)" : "Not set"}</div>
      <div>${gemOk ? "🟢" : "🔴"} <strong>Gemini AI:</strong> ${gemOk ? "Connected ($0)" : "Not set"}</div>
      ${
        !groqOk || !gemOk
          ? `<button class="btn-primary-xs" id="btn-open-keys-inline" style="margin-top:4px;">Configure Free Keys →</button>`
          : `<span class="muted-sm">Auto-pipeline ready!</span>`
      }
    `;
    $("#btn-open-keys-inline")?.addEventListener("click", () => switchPage("settings"));
  } catch {}
}

async function loadJobs() {
  const data = await api("/api/studio/jobs");
  const jobs = data.jobs || [];
  const box = $("#jobs-list");
  if (!jobs.length) {
    box.innerHTML = `<p class="muted-sm">No automated jobs yet. Upload a video or paste a YouTube URL on the left to watch the zero-manual pipeline run live!</p>`;
    return;
  }

  let hasActive = false;
  box.innerHTML = jobs
    .map((j) => {
      if (j.status === "queued" || j.status === "running") hasActive = true;
      const badge =
        j.status === "completed"
          ? `<span class="pill-ready">✅ LIVE</span>`
          : j.status === "failed"
          ? `<span class="pill-weak">❌ Failed</span>`
          : `<span class="pill-proc">⚡ ${j.progress_pct}%</span>`;
      const logsHtml = (j.logs || [])
        .slice(-6)
        .map((line) => `<div>› ${escapeHtml(line)}</div>`)
        .join("");
      return `
        <div class="job-card">
          <div class="job-top">
            <span class="job-title">${escapeHtml(j.title)}</span>
            ${badge}
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${j.progress_pct}%"></div>
          </div>
          <div class="job-step">${escapeHtml(j.current_step)}</div>
          <div class="job-logs">${logsHtml}</div>
          ${
            j.status === "completed"
              ? `<button class="btn-primary-xs" data-open-lesson="${escapeAttr(j.lesson_id)}">▶ Open in Student App</button>`
              : ""
          }
        </div>
      `;
    })
    .join("");

  box.querySelectorAll("[data-open-lesson]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await loadLessons(true);
      await selectLesson(btn.dataset.openLesson);
      switchPage("student");
    });
  });

  if (hasActive) {
    clearTimeout(state.jobPollTimer);
    state.jobPollTimer = setTimeout(async () => {
      await loadJobs();
      await loadLessons(true);
    }, 2500);
  } else {
    // Refresh lessons once when jobs finish
    await loadLessons(true);
  }
}

function renderStudioLessons() {
  const box = $("#studio-lessons-table");
  if (!box) return;
  if (!state.lessons.length) {
    box.innerHTML = `<p class="muted-sm">No lessons published yet.</p>`;
    return;
  }
  box.innerHTML = state.lessons
    .map(
      (l) => `
      <div class="studio-lesson-row">
        <div>
          <strong>${escapeHtml(l.title)}</strong>
          <div class="muted-sm">${escapeHtml(l.subject)} · ${escapeHtml(l.chapter)} · ${l.concept_count} clips · lang: ${escapeHtml(l.language)}</div>
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          ${l.status === "ready" ? `<button class="btn-primary-xs" data-play-lid="${l.id}">▶ Test Lesson</button>` : `<span class="pill-proc">${l.status}</span>`}
          <button class="btn-ghost-sm" data-del-lid="${l.id}" style="color:#fca5a5;">🗑 Delete</button>
        </div>
      </div>
    `
    )
    .join("");

  box.querySelectorAll("[data-play-lid]").forEach((b) => {
    b.addEventListener("click", async () => {
      await selectLesson(b.dataset.playLid);
      switchPage("student");
    });
  });
  box.querySelectorAll("[data-del-lid]").forEach((b) => {
    b.addEventListener("click", async () => {
      if (!confirm("Delete this lesson and its media files?")) return;
      await api(`/api/studio/lessons/${encodeURIComponent(b.dataset.delLid)}`, { method: "DELETE" });
      await loadLessons(false);
    });
  });
}

/* ==================== HELPERS & EVENT WIRING ==================== */
function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
function escapeAttr(str) {
  return escapeHtml(str).replace(/'/g, "&#39;");
}

function wireEvents() {
  $$(".top-tab").forEach((btn) => btn.addEventListener("click", () => switchPage(btn.dataset.page)));
  $$(".nav-btn").forEach((btn) => btn.addEventListener("click", () => switchPhoneTab(btn.dataset.tab)));
  $("#btn-go-studio").addEventListener("click", () => switchPage("studio"));
  $("#btn-prev-card").addEventListener("click", () => scrollFeedBy(-1));
  $("#btn-next-card").addEventListener("click", () => scrollFeedBy(1));

  $("#btn-mute").addEventListener("click", () => {
    state.muted = !state.muted;
    $("#btn-mute").textContent = state.muted ? "🔇" : "🔊";
    $$("#reels-feed video").forEach((v) => (v.muted = state.muted));
  });

  const speeds = [1.0, 1.25, 1.5];
  $("#btn-speed").addEventListener("click", () => {
    const nextIdx = (speeds.indexOf(state.playbackRate) + 1) % speeds.length;
    state.playbackRate = speeds[nextIdx];
    $("#btn-speed").textContent = `${state.playbackRate}×`;
    $$("#reels-feed video").forEach((v) => (v.playbackRate = state.playbackRate));
  });

  $("#btn-exit-weak-mode").addEventListener("click", async () => {
    state.feedMode = "all";
    await loadFeed();
  });

  $("#user-select").addEventListener("change", async (e) => {
    state.userId = e.target.value;
    await loadLessons(true);
  });

  $("#btn-reset-user").addEventListener("click", async () => {
    await api(`/api/reset?lesson=${encodeURIComponent(state.currentLessonId || "")}`, { method: "POST" });
    state.feedMode = "all";
    await loadLessons(true);
  });

  $("#btn-close-qa").addEventListener("click", () => $("#qa-sheet").classList.add("hidden"));
  $("#btn-close-source").addEventListener("click", () => $("#source-sheet").classList.add("hidden"));
  $("#qa-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const inp = $("#qa-input");
    const text = inp.value;
    inp.value = "";
    await submitAskQuestion(text);
  });

  // Creator Studio mode toggle
  $$(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.sourceMode = btn.dataset.source;
      $$(".mode-btn").forEach((b) => b.classList.toggle("active", b === btn));
      $("#input-upload-wrap").classList.toggle("hidden", state.sourceMode !== "upload");
      $("#input-url-wrap").classList.toggle("hidden", state.sourceMode !== "url");
    });
  });

  $("#video-file-input").addEventListener("change", (e) => {
    const f = e.target.files?.[0];
    if (f) {
      $("#file-chosen-name").textContent = `Selected: ${f.name} (${(f.size / (1024 * 1024)).toFixed(1)} MB)`;
      if (!$("#inp-title").value.trim()) {
        $("#inp-title").value = f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
      }
    }
  });

  $("#studio-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#btn-submit-studio");
    const msg = $("#studio-form-msg");
    btn.disabled = true;
    msg.textContent = "Starting automated pipeline...";

    try {
      if (state.sourceMode === "upload") {
        const file = $("#video-file-input").files?.[0];
        if (!file) throw new Error("Please select a video file first.");
        const fd = new FormData();
        fd.append("file", file);
        fd.append("title", $("#inp-title").value);
        fd.append("subject", $("#inp-subject").value);
        fd.append("chapter", $("#inp-chapter").value);
        fd.append("instructor", $("#inp-instructor").value);
        fd.append("recap_language", $("#inp-lang").value);
        const res = await api("/api/studio/upload", { method: "POST", body: fd });
        msg.textContent = `✅ ${res.message}`;
      } else {
        const url = $("#video-url-input").value.trim();
        if (!url) throw new Error("Please paste a YouTube or direct video URL.");
        const res = await api("/api/studio/from-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url,
            title: $("#inp-title").value,
            subject: $("#inp-subject").value,
            chapter: $("#inp-chapter").value,
            instructor: $("#inp-instructor").value,
            recap_language: $("#inp-lang").value,
          }),
        });
        msg.textContent = `✅ ${res.message}`;
      }
      await loadJobs();
    } catch (err) {
      msg.textContent = `❌ ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });

  $("#btn-refresh-jobs").addEventListener("click", () => loadJobs());

  $("#settings-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("#settings-msg");
    const payload = {};
    if ($("#key-groq").value.trim()) payload.groq_api_key = $("#key-groq").value.trim();
    if ($("#key-gemini").value.trim()) payload.gemini_api_key = $("#key-gemini").value.trim();
    if (!Object.keys(payload).length) {
      msg.textContent = "Enter at least one API key to save.";
      return;
    }
    try {
      await api("/api/studio/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      $("#key-groq").value = "";
      $("#key-gemini").value = "";
      msg.textContent = "✅ API keys saved! Your zero-manual pipeline is ready.";
      await loadStudioStatus();
    } catch (err) {
      msg.textContent = `❌ ${err.message}`;
    }
  });

  $("#btn-copy-url").addEventListener("click", () => {
    navigator.clipboard?.writeText(window.location.origin);
    $("#btn-copy-url").textContent = "Copied!";
    setTimeout(() => ($("#btn-copy-url").textContent = "Copy"), 1500);
  });
}

(async function init() {
  wireEvents();
  await loadLessons(false);
  await loadStudioStatus();
})();
