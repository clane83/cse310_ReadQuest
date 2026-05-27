// ReadQuest reading-quiz bundle.
function readingPassage() {
  if (!state.passage) return go("chooseLevel");
  const sentences = state.passage.passageText.split(/(?<=[.!?])\s+/);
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
        <h2>Reading Tools</h2>
        <p class="muted">Tap a word in the story for a kid-friendly definition.</p>
        <p id="toolOutput" class="notice">Ready when you are.</p>
        <button class="primary" onclick="go('quiz')">Start Quiz</button>
        <button class="ghost" onclick="cancelQuest('chooseTopic')">Choose Different Topic</button>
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
  state.questMode = "topic";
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
  setView(`
    <section class="panel">
      <h2>Quiz</h2>
      <p class="muted">Answer each multiple-choice question to check your understanding.</p>
      <div class="choice-list">
        ${state.passage.questions.map((q, index) => questionView(q, index)).join("")}
      </div>
      <div class="actions">
        <button class="secondary" onclick="showHint()">Give me a hint</button>
        <button class="secondary" onclick="saveQuizProgress()">Save Progress</button>
        <button class="ghost" onclick="cancelQuest('chooseTopic')">Choose Different Topic</button>
        <button class="ghost" onclick="cancelQuest('chooseLevel')">Choose Different Level</button>
        <button class="primary" onclick="submitQuiz()">Finish Quiz</button>
      </div>
      <p id="hintBox" class="notice" style="display:none"></p>
      <p id="formError" class="error"></p>
    </section>
  `);
}

function questionView(q, index) {
  return `
    <article class="card">
      <h3>${index + 1}. ${escapeHtml(q.question)}</h3>
      ${q.options.map((option, optionIndex) => `
        <button class="choice ${state.answers[index] === optionIndex ? "selected" : ""}" onclick="answerQuestion(${index}, ${optionIndex})">${escapeHtml(option)}</button>
      `).join("")}
    </article>
  `;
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
  setView(`
    <section class="panel">
        <h2>Quiz Complete</h2>
        <div class="grid">
          <div class="stat"><span>Score</span><strong>${state.results.score}%</strong></div>
          <div class="stat"><span>Points</span><strong>${state.results.earnedPoints ?? state.results.correct}</strong></div>
          <div class="stat"><span>Strongest Skill</span><strong>${escapeHtml(state.results.progress.strongestSkill)}</strong></div>
          <div class="stat"><span>Practice Next</span><strong>${escapeHtml(state.results.progress.needsPractice)}</strong></div>
        </div>
        <h3>Explanations</h3>
        ${state.results.explanations.map((item, index) => studentQuizResultReview(item, index)).join("")}
        <div class="actions">
          <button class="primary" onclick="go('chooseLevel')">Read Another Story</button>
          <button class="secondary" onclick="go('childDashboard')">Dashboard</button>
        </div>
    </section>
  `);
}

function studentQuizResultReview(item, index) {
  const question = state.passage?.questions?.[index] || {};
  const options = Array.isArray(question.options) ? question.options : [];
  const selectedIndex = Number(state.answers[index]);
  const answerIndex = Number(item.answerIndex);
  const isCorrect = selectedIndex === answerIndex;
  return `
    <div class="quiz-answer-row ${isCorrect ? "correct" : "wrong"}">
      <div class="quiz-answer-heading">
        <strong>${index + 1}. ${escapeHtml(item.question)}</strong>
        <span>${isCorrect ? "Correct" : "Incorrect"}</span>
      </div>
      <p><strong>Your answer:</strong> ${escapeHtml(options[selectedIndex] || "No answer")}</p>
      ${isCorrect ? "" : `<p><strong>Correct answer:</strong> ${escapeHtml(options[answerIndex] || "Answer unavailable")}</p>`}
      ${options.length ? `
        <ul class="answer-choice-review">
          ${options.map((option, optionIndex) => `
            <li class="${optionIndex === answerIndex ? "correct-choice" : ""} ${optionIndex === selectedIndex ? "selected-choice" : ""}">
              <span>${escapeHtml(option)}</span>
              <em>${optionIndex === answerIndex ? "Correct answer" : optionIndex === selectedIndex ? "Your answer" : ""}</em>
            </li>
          `).join("")}
        </ul>
      ` : ""}
      <p><strong>Explanation:</strong> ${escapeHtml(item.explanation)}</p>
    </div>
  `;
}
