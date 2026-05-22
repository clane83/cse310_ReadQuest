// ReadQuest reading-quiz bundle.
function readingPassage() {
  if (!state.passage) return go("chooseLevel");
  const sentences = state.passage.passageText.split(/(?<=[.!?])\s+/);
  const isBook = state.questMode === "book";
  setView(`
    <section class="two">
      <article class="panel">
        <h2>${escapeHtml(state.passage.title)}</h2>
        <div class="toolbar">
          <!-- <button class="mini" onclick="readAloud()">Read aloud</button> -->
          <button class="mini" onclick="highlightNext()">Highlight sentence</button>
          <!-- <button class="mini" onclick="toggleSlow()">Read it slower</button> -->
          <button class="mini" onclick="explainParagraph()">Explain paragraph</button>
        </div>
        <div class="passage" onclick="defineWord(event)">
          ${sentences.map((sentence, index) => `<span class="${index === state.activeSentence ? "active-sentence" : ""}">${escapeHtml(sentence)} </span>`).join("")}
        </div>
      </article>
      <aside class="panel">
        <h2>${isBook ? "Chapter Tools" : "Reading Tools"}</h2>
        <p class="muted">${isBook ? "Read the chapter in your book first, then start the quiz." : "Tap a word in the story for a kid-friendly definition."}</p>
        <p id="toolOutput" class="notice">Ready when you are.</p>
        <button class="primary" onclick="go('quiz')">Start Quiz</button>
        <button class="ghost" onclick="cancelQuest('${isBook ? "bookChapter" : "chooseTopic"}')">${isBook ? "Choose Different Book" : "Choose Different Topic"}</button>
        <button class="ghost" onclick="cancelQuest('chooseLevel')">Choose Different Level</button>
      </aside>
    </section>
  `);
}

function cancelQuest(route) {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  state.passage = null;
  state.answers = [];
  state.attempts = [];
  state.results = null;
  state.activeSentence = 0;
  state.questMode = route === "bookChapter" ? "book" : "topic";
  go(route);
}

function readAloud() {
  if (!("speechSynthesis" in window)) return tool("Read aloud is not available in this browser.");
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(state.passage.passageText.replace(/\n+/g, " "));
  utterance.rate = state.readSlow ? 0.72 : 0.95;
  speechSynthesis.speak(utterance);
  tool("Reading aloud now.");
}

function highlightNext() {
  const count = state.passage.passageText.split(/(?<=[.!?])\s+/).length;
  state.activeSentence = (state.activeSentence + 1) % count;
  readingPassage();
}

function toggleSlow() {
  state.readSlow = !state.readSlow;
  tool(state.readSlow ? "Slower reading is on." : "Regular reading speed is on.");
}

function explainParagraph() {
  const firstParagraph = state.passage.passageText.split(/\n+/).find(Boolean) || state.passage.passageText;
  tool(`This paragraph is mainly about: ${firstParagraph.split(".")[0]}.`);
}

function defineWord(event) {
  const selection = window.getSelection().toString().trim() || prompt("Which word should ReadQuest define?");
  if (!selection) return;
  const word = selection.replace(/[^a-zA-Z-]/g, "").slice(0, 30);
  if (!word) return;
  const definitions = {
    discover: "to find or learn something new",
    adventure: "an exciting experience",
    curious: "wanting to know or learn more",
    passage: "a short piece of writing",
    inference: "a smart guess based on clues"
  };
  tool(`${word}: ${definitions[word.toLowerCase()] || "a word to look up, reread, and use in a sentence."}`);
}

function tool(text) {
  const output = document.querySelector("#toolOutput");
  if (output) output.textContent = text;
}

function quiz() {
  if (!state.passage) return go("chooseLevel");
  const isBook = state.questMode === "book";
  setView(`
    <section class="panel">
      <h2>Quiz</h2>
      <p class="muted">Answer each question to check your understanding. Written answers can earn partial credit.</p>
      <div class="choice-list">
        ${state.passage.questions.map((q, index) => questionView(q, index)).join("")}
      </div>
      <div class="actions">
        <button class="secondary" onclick="showHint()">Give me a hint</button>
        <button class="secondary" onclick="saveQuizProgress()">Save Progress</button>
        <button class="ghost" onclick="cancelQuest('${isBook ? "bookChapter" : "chooseTopic"}')">${isBook ? "Choose Different Book" : "Choose Different Topic"}</button>
        <button class="ghost" onclick="cancelQuest('chooseLevel')">Choose Different Level</button>
        <button class="primary" onclick="submitQuiz()">Finish Quiz</button>
      </div>
      <p id="hintBox" class="notice" style="display:none"></p>
      <p id="formError" class="error"></p>
    </section>
  `);
}

function questionView(q, index) {
  if (q.type === "open_ended") {
    return `
      <article class="card">
        <h3>${index + 1}. ${escapeHtml(q.question)}</h3>
        <p class="muted">Write at least one complete sentence. This question helps you show your thinking.</p>
        <textarea class="open-answer" rows="5" oninput="answerOpenQuestion(${index}, this.value)">${escapeHtml(state.answers[index] || "")}</textarea>
      </article>
    `;
  }
  return `
    <article class="card">
      <h3>${index + 1}. ${escapeHtml(q.question)}</h3>
      ${q.options.map((option, optionIndex) => `
        <button class="choice ${state.answers[index] === optionIndex ? "selected" : ""}" onclick="answerQuestion(${index}, ${optionIndex})">${escapeHtml(option)}</button>
      `).join("")}
    </article>
  `;
}

function answerOpenQuestion(questionIndex, value) {
  state.answers[questionIndex] = value;
  state.attempts[questionIndex] = 1;
}

function answerQuestion(questionIndex, optionIndex) {
  state.answers[questionIndex] = optionIndex;
  state.attempts[questionIndex] = (state.attempts[questionIndex] || 0) + 1;
  quiz();
}

function showHint() {
  const unanswered = state.passage.questions.findIndex((_, index) => state.answers[index] === null);
  const index = unanswered >= 0 ? unanswered : 0;
  const box = document.querySelector("#hintBox");
  box.style.display = "block";
  box.textContent = state.passage.questions[index].hint || "Look back at the story for a clue.";
}

async function submitQuiz() {
  const missing = state.passage.questions.some((question, index) => {
    if (question.type === "open_ended") return !String(state.answers[index] || "").trim();
    return state.answers[index] === null || state.answers[index] === undefined;
  });
  if (missing) {
    document.querySelector("#formError").textContent = "Answer every question before finishing.";
    return;
  }
  try {
    state.results = await api("/api/child/submit-quiz", {
      method: "POST",
      body: {
        passage_id: state.passage.id,
        attempt_id: state.currentAttemptId,
        reading_level: state.selectedLevel,
        answers: state.answers,
        attempts: state.attempts
      }
    });
    go("results");
  } catch (err) {
    document.querySelector("#formError").textContent = err.message;
  }
}

async function saveQuizProgress() {
  if (!state.passage) return;
  const box = document.querySelector("#formError");
  if (box) box.textContent = "Saving quiz progress...";
  try {
    const result = await api("/api/child/quiz-attempts", {
      method: "POST",
      body: {
        passage_id: state.passage.id,
        reading_level: state.selectedLevel,
        answers: state.answers,
        attempts: state.attempts
      }
    });
    state.currentAttemptId = result.attempt.id;
    if (box) box.textContent = "Progress saved. You can finish this quiz from your dashboard.";
  } catch (err) {
    if (box) box.textContent = err.message;
  }
}

function results() {
  if (!state.results) return go("childDashboard");
  const isBook = state.questMode === "book";
  setView(`
    <section class="panel">
        <h2>Quiz Complete</h2>
        <div class="grid">
          <div class="stat"><span>Score</span><strong>${state.results.score}%</strong></div>
          <div class="stat"><span>Points</span><strong>${state.results.earnedPoints ?? state.results.correct}</strong></div>
          <div class="stat"><span>Strongest Skill</span><strong>${escapeHtml(state.results.progress.strongestSkill)}</strong></div>
          <div class="stat"><span>Practice Next</span><strong>${escapeHtml(state.results.progress.needsPractice)}</strong></div>
        </div>
        ${state.results.session.open_responses?.length ? `
          <h3>Written Answer Grade</h3>
          ${state.results.session.open_responses.map((item) => `
            <div class="notice">
              <strong>${escapeHtml(item.question)}</strong>
              <p>${escapeHtml(item.response)}</p>
              <p><strong>${Number(item.grade?.accuracy || 0)}% accuracy - ${Math.round(Number(item.grade?.credit || 0) * 100)}% credit</strong></p>
              <p>${escapeHtml(item.grade?.feedback || "")}</p>
            </div>
          `).join("")}
        ` : ""}
        <h3>Explanations</h3>
        ${state.results.explanations.map((item, index) => `
          <div class="card">
            <strong>${index + 1}. ${escapeHtml(item.question)}</strong>
            <p>${escapeHtml(item.explanation)}</p>
          </div>
        `).join("")}
        <div class="actions">
          <button class="primary" onclick="go('${isBook ? "bookChapter" : "chooseLevel"}')">${isBook ? "Quiz Another Chapter" : "Read Another Story"}</button>
          <button class="secondary" onclick="go('childDashboard')">Dashboard</button>
        </div>
    </section>
  `);
}
