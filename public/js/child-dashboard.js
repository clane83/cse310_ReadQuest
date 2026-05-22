// ReadQuest child-dashboard bundle.
async function loadChildDashboard() {
  state.dashboard = await api("/api/child/dashboard");
  return state.dashboard;
}

async function childDashboard() {
  const data = await loadChildDashboard();
  const progress = data.progress;
  state.quizDrafts = progress.quizDrafts || [];
  state.bookReports = progress.bookReports || [];
  const checkedReports = state.bookReports.filter((report) => report.report_text && report.accuracy && Number.isFinite(Number(report.accuracy.score)));
  setView(`
    <section class="two">
      <div>
        <section class="panel">
          <h2>Hi, ${escapeHtml(progress.student.name)}</h2>
          <div class="grid">
            <div class="stat"><span>Stories</span><strong>${progress.storiesCompleted}</strong></div>
            <div class="stat"><span>Quiz Average</span><strong>${progress.quizAverage}%</strong></div>
            <div class="stat"><span>Reading Level</span><strong>${progress.student.reading_level || 2}</strong></div>
            <div class="stat"><span>Practice This Week</span><strong>${progress.weekly.storiesCompleted}</strong></div>
          </div>
          <div class="actions">
            <button class="primary" onclick="startParentLevelReading()">Start Reading</button>
            <button class="secondary" onclick="go('bookChapter')">Quiz on a Book Chapter</button>
            <button class="secondary" onclick="go('bookReport')">Write Book Report</button>
            <button class="secondary" onclick="go('bookReport')">Saved Book Reports</button>
            <button class="secondary" onclick="placementQuiz()">Placement Quiz</button>
          </div>
        </section>
        <section class="panel" style="margin-top:1rem">
          <h2>Saved Quizzes</h2>
          ${state.quizDrafts.length ? state.quizDrafts.map((draft) => `
            <article class="card">
              <h3>${escapeHtml(draft.passage?.title || "Saved Quiz")}</h3>
              <p class="muted">Saved ${new Date(draft.updated_at || draft.created_at).toLocaleString()}</p>
              <button class="primary" onclick="resumeQuiz(${draft.id})">Finish Quiz</button>
            </article>
          `).join("") : `<p class="muted">No saved quizzes right now.</p>`}
        </section>
        <section class="panel" style="margin-top:1rem">
          <h2>Completed Book Reports</h2>
          <div class="report-list">
            ${checkedReports.length ? checkedReports.map((report) => reportCard(report)).join("") : `<p class="muted">No completed book reports yet. Write one to see its accuracy score here.</p>`}
          </div>
        </section>
      </div>
      <aside class="panel">
        <h2>Reading Focus</h2>
        <div class="grid">
          <div class="stat"><span>Strongest Skill</span><strong>${escapeHtml(progress.strongestSkill)}</strong></div>
          <div class="stat"><span>Practice Next</span><strong>${escapeHtml(progress.needsPractice)}</strong></div>
        </div>
        <p class="notice">Keep reading steadily and use quiz explanations to guide your next practice session.</p>
      </aside>
    </section>
  `);
}

async function placementQuiz() {
  const score = prompt("Quick placement: enter a score from 0 to 100 for your latest reading check.");
  if (score === null) return;
  const result = await api("/api/child/placement", { method: "POST", body: { score: Number(score) } });
  alert(`Recommended starting level: Level ${result.recommended}`);
  go("childDashboard");
}

async function startParentLevelReading() {
  const data = await loadChildDashboard();
  state.selectedLevel = Number(data.progress.student.reading_level || 2);
  go("chooseTopic");
}

async function chooseLevel() {
  const data = await loadChildDashboard();
  state.selectedLevel = Number(data.progress.student.reading_level || 2);
  go("chooseTopic");
}

function selectLevel(level) {
  state.selectedLevel = level;
  go("chooseTopic");
}

async function chooseTopic() {
  const data = state.dashboard || await loadChildDashboard();
  const allowed = data.controls?.allowed_topics || data.topics;
  setView(`
    <section class="panel">
      <h2>Choose Topic</h2>
      <p class="muted">Level ${state.selectedLevel} is ready. Pick an approved topic.</p>
      <div class="grid">
        ${allowed.map((topic) => `
          <button class="card" onclick="startReading('${topic}')">
            <h3>${topicIcons[topic]} ${topic}</h3>
            <p>Generate a fresh reading passage.</p>
          </button>
        `).join("")}
      </div>
      <p id="formError" class="error"></p>
    </section>
  `);
}

async function startReading(topic) {
  state.selectedTopic = topic;
  state.questMode = "topic";
  state.currentAttemptId = null;
  document.querySelector("#formError").textContent = "Creating your reading passage...";
  try {
    state.passage = await api("/api/child/generate", {
      method: "POST",
      body: { topic, reading_level: state.selectedLevel }
    });
    state.answers = Array(state.passage.questions.length).fill(null);
    state.attempts = Array(state.passage.questions.length).fill(0);
    state.results = null;
    go("readingPassage");
  } catch (err) {
    document.querySelector("#formError").textContent = err.message;
  }
}

function bookChapter() {
  const level = state.dashboard?.progress?.student?.reading_level || state.me?.user?.reading_level || 2;
  setView(`
    <form class="form" onsubmit="startBookChapter(event)">
      <h2>Book Chapter Quiz</h2>
      <p class="muted">Read your own book, choose the chapter, then ReadQuest will create a quiz about that chapter. Add notes so the quiz can stay accurate.</p>
      <label class="field">Book title<input id="bookTitle" placeholder="Charlotte's Web" /></label>
      <label class="field">Chapter<input id="bookChapterValue" placeholder="5 or The Miracle" /></label>
      <label class="field">Chapter notes or key events
        <textarea id="chapterNotes" rows="5" placeholder="Example: Omri discovers..., Patrick notices..., the cupboard..."></textarea>
      </label>
      <p class="notice">Reading level: Level ${Number(level)}. Your parent can change this from the parent portal.</p>
      <button class="primary" type="submit">Create Chapter Quiz</button>
      <p id="formError" class="error"></p>
    </form>
  `);
}

async function startBookChapter(event) {
  event.preventDefault();
  const error = document.querySelector("#formError");
  error.textContent = "Creating your chapter quiz...";
  state.questMode = "book";
  state.currentAttemptId = null;
  state.selectedLevel = Number(state.dashboard?.progress?.student?.reading_level || state.me?.user?.reading_level || 2);
  try {
    state.passage = await api("/api/child/book-chapter", {
      method: "POST",
      body: {
        book_title: value("bookTitle"),
        chapter: value("bookChapterValue"),
        chapter_notes: value("chapterNotes"),
        reading_level: state.selectedLevel
      }
    });
    state.answers = Array(state.passage.questions.length).fill(null);
    state.attempts = Array(state.passage.questions.length).fill(0);
    state.results = null;
    go("readingPassage");
  } catch (err) {
    error.textContent = err.message;
  }
}

async function resumeQuiz(id) {
  const data = await api(`/api/child/quiz-attempts/${id}`);
  state.currentAttemptId = data.attempt.id;
  state.passage = data.passage;
  state.selectedLevel = data.attempt.reading_level || data.passage.readingLevel || 2;
  state.selectedTopic = data.passage.topic || "Reading";
  state.questMode = data.passage.topic === "Book" ? "book" : "topic";
  state.answers = Array(data.passage.questions.length).fill(null);
  (data.attempt.answers || []).forEach((answer, index) => {
    state.answers[index] = answer;
  });
  state.attempts = Array(data.passage.questions.length).fill(0);
  (data.attempt.attempts || []).forEach((attempt, index) => {
    state.attempts[index] = attempt;
  });
  state.results = null;
  go("quiz");
}
