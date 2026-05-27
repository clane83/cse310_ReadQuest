const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { createJsonStore } = require("./server/db/jsonStore");

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || "127.0.0.1";
const DB_PATH = path.join(__dirname, "data", "db.json");
const PUBLIC_DIR = path.join(__dirname, "public");

loadEnvFile();

const TOPICS = ["Animals", "Space", "Sports", "Science", "History", "Adventure", "Nature", "Mystery"];
const READING_LEVELS = [
  { id: 1, name: "Level 1", grades: "Grade 1", words: 180 },
  { id: 2, name: "Level 2", grades: "Grade 2", words: 230 },
  { id: 3, name: "Level 3", grades: "Grade 3", words: 290 },
  { id: 4, name: "Level 4", grades: "Grade 4", words: 350 },
  { id: 5, name: "Level 5", grades: "Grade 5", words: 430 },
  { id: 6, name: "Level 6", grades: "Grade 6", words: 510 },
  { id: 7, name: "Level 7", grades: "Grade 7", words: 590 },
  { id: 8, name: "Level 8", grades: "Grade 8", words: 670 },
  { id: 9, name: "Level 9", grades: "Grade 9", words: 750 },
  { id: 10, name: "Level 10", grades: "Grade 10", words: 830 },
  { id: 11, name: "Level 11", grades: "Grade 11", words: 910 },
  { id: 12, name: "Level 12", grades: "Grade 12", words: 1000 }
];

const sessions = new Map();

function loadEnvFile() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim().replace(/^["']|["']$/g, "");
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

function defaultDb() {
  return {
    parents: [],
    students: [],
    reading_sessions: [],
    quiz_attempts: [],
    passages: [],
    game_levels: [],
    badges: [],
    student_badges: [],
    rewards: [],
    earned_rewards: [],
    parent_controls: [],
    book_reports: [],
    admins: [
      {
        id: 1,
        name: "ReadQuest Admin",
        email: "admin@readquest.local",
        password_hash: hashPassword("admin123"),
        created_at: now()
      }
    ],
    topics: TOPICS,
    reading_levels: READING_LEVELS
  };
}

function now() {
  return new Date().toISOString();
}

const { readDb, writeDb } = createJsonStore({ dbPath: DB_PATH, defaultDb });

function nextId(rows) {
  return rows.length ? Math.max(...rows.map((row) => row.id || 0)) + 1 : 1;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.pbkdf2Sync(password, salt, 120000, 32, "sha256").toString("hex");
  return `pbkdf2$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  const [scheme, salt, original] = String(stored || "").split("$");
  if (scheme !== "pbkdf2" || !salt || !original) return false;
  const hash = crypto.pbkdf2Sync(password, salt, 120000, 32, "sha256").toString("hex");
  return crypto.timingSafeEqual(Buffer.from(original, "hex"), Buffer.from(hash, "hex"));
}

function parentPasswordError(password) {
  if (password.length < 8) return "Parent password must be at least 8 characters.";
  if (!/[A-Z]/.test(password)) return "Parent password must include at least 1 capital letter.";
  if (!/[a-z]/.test(password)) return "Parent password must include at least 1 lowercase letter.";
  if (!/[0-9]/.test(password)) return "Parent password must include at least 1 number.";
  if (!/[^A-Za-z0-9]/.test(password)) return "Parent password must include at least 1 special character.";
  return null;
}

function makeSession(role, userId) {
  const token = crypto.randomBytes(24).toString("hex");
  sessions.set(token, { role, userId, created_at: Date.now() });
  return token;
}

function getCookies(req) {
  return Object.fromEntries(
    String(req.headers.cookie || "")
      .split(";")
      .map((part) => part.trim().split("="))
      .filter((part) => part.length === 2)
  );
}

function currentUser(req, db) {
  const token = getCookies(req).rq_session;
  const session = sessions.get(token);
  if (!session) return null;
  const table = session.role === "parent" ? "parents" : session.role === "child" ? "students" : "admins";
  const user = db[table].find((item) => item.id === session.userId);
  if (!user) return null;
  return { role: session.role, user };
}

function send(res, status, data, headers = {}) {
  const body = typeof data === "string" ? data : JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": typeof data === "string" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8",
    ...headers
  });
  res.end(body);
}

function sendJson(res, status, data, headers = {}) {
  send(res, status, data, headers);
}

function requireRole(req, res, db, role) {
  const auth = currentUser(req, db);
  if (!auth || (role && auth.role !== role)) {
    sendJson(res, 401, { error: "Please log in to continue." });
    return null;
  }
  return auth;
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) reject(new Error("Request body too large"));
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(error);
      }
    });
  });
}

function publicStudent(student) {
  const { password_hash, ...safe } = student;
  return safe;
}

function publicParent(parent) {
  const { password_hash, ...safe } = parent;
  return safe;
}

function normalizeTopic(topic) {
  const match = TOPICS.find((item) => item.toLowerCase() === String(topic || "").toLowerCase());
  return match || null;
}

function levelInfo(level) {
  return READING_LEVELS.find((item) => item.id === Number(level)) || READING_LEVELS[0];
}

function normalizedReadingLevel(level, fallback = 2) {
  const value = Number(level);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(12, Math.max(1, Math.round(value)));
}

function fallbackQuestions(topic, details) {
  const { character, keyThing, action, causeAction, setting, result, problem, helper, wrongEvent } = details;
  const topicPhrase = topic === "Animals" ? "animal" : topic.toLowerCase();
  const article = /^[aeiou]/i.test(topicPhrase) ? "an" : "a";
  return shuffleQuestionAnswers([
    {
      id: 1,
      type: "main_idea",
      question: "What is the main idea of the passage?",
      options: [
        `${character} responds to ${problem} in ${setting}.`,
        `${character} ignores ${keyThing} and leaves ${setting}.`,
        `${helper} solves the problem before ${character} arrives.`,
        `${wrongEvent} is the most important event in the story.`
      ],
      answerIndex: 0,
      hint: "Think about what the whole story is mostly about.",
      explanation: `The passage focuses on what ${character} does in ${setting}.`
    },
    {
      id: 2,
      type: "vocabulary",
      question: "What does the word 'observe' mean?",
      options: ["To watch closely", `To move ${keyThing} away`, `To forget details about ${setting}`, `To rush past ${setting}`],
      answerIndex: 0,
      hint: "Look for the answer that means paying close attention.",
      explanation: "'Observe' means to watch or notice something carefully."
    },
    {
      id: 3,
      type: "inference",
      question: `How does ${character} probably feel at the end?`,
      options: ["Proud and hopeful", `Worried that ${problem} is still unsolved`, `Upset with ${helper}`, `Bored by ${setting}`],
      answerIndex: 0,
      hint: "Use clues from the final paragraph.",
      explanation: `${character} helps solve the problem, so proud and hopeful fits best.`
    },
    {
      id: 4,
      type: "sequencing",
      question: "What happens first in the story?",
      options: [`${character} notices ${keyThing} near ${setting}.`, `${result}`, `${character} asks ${helper} to solve everything.`, `${action}`],
      answerIndex: 0,
      hint: "Look back at the beginning of the story.",
      explanation: `The story begins when ${character} notices ${keyThing} near ${setting}.`
    },
    {
      id: 5,
      type: "cause_effect",
      question: `Why does ${character} ${causeAction.toLowerCase()}?`,
      options: [
        `To help with ${problem}.`,
        `To make ${keyThing} harder to see.`,
        `To leave ${setting} as quickly as possible.`,
        `To prove ${helper} caused the problem.`
      ],
      answerIndex: 0,
      hint: "Think about the problem the character is trying to fix.",
      explanation: `${character}'s action helps solve the story problem.`
    }
  ]);
}

function shuffledCopy(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function shuffleQuestionAnswers(questions) {
  return questions.map((question, index) => {
    if (!Array.isArray(question.options) || question.answerIndex === undefined || question.type === "open_ended") {
      return { ...question, id: index + 1 };
    }
    const correct = question.options[question.answerIndex];
    const options = shuffledCopy(question.options);
    return {
      ...question,
      id: index + 1,
      options,
      answerIndex: options.findIndex((option) => option === correct)
    };
  });
}

function multipleChoiceQuestionsOnly(questions) {
  return (Array.isArray(questions) ? questions : [])
    .filter((question) => question.type !== "open_ended" && Array.isArray(question.options) && question.options.length >= 2)
    .map((question, index) => ({ ...question, id: index + 1 }));
}

function fallbackPassage(topic, readingLevel) {
  const info = levelInfo(readingLevel);
  const seed = crypto.randomBytes(3).toString("hex");
  const detailNumber = 2 + crypto.randomInt(7);
  const detailColors = ["amber", "blue", "green", "silver", "violet", "golden"];
  const detailColor = detailColors[crypto.randomInt(detailColors.length)];
  const detailNouns = {
    Animals: "wildflowers",
    Space: "warning lights",
    Sports: "cones",
    Science: "labels",
    History: "tiles",
    Adventure: "trail stones",
    Nature: "reeds",
    Mystery: "paper stars"
  };
  const marker = `${detailNumber} ${detailColor} ${detailNouns[topic] || "markers"}`;
  const stories = {
    Animals: {
      title: `The Fox Den Rescue ${seed}`,
      character: "Nora",
      setting: "a quiet meadow",
      keyThing: "tiny paw prints",
      action: "builds a soft path of leaves",
      causeAction: "build a soft path of leaves",
      problem: "the nervous young fox",
      helper: "the mother fox",
      wrongEvent: "A group of birds crossing the meadow",
      result: "A young fox finds its way back to the den",
      text:
        `Nora heard a soft yip near a quiet meadow just after sunrise. Beside ${marker}, tiny paw prints crossed the damp grass and stopped near a patch of ferns. A young fox peeked out, too nervous to cross the open ground. Nora stayed still and observed its ears, tail, and careful steps. She knew wild animals needed space, not shouting or chasing.\n\nNora built a soft path of leaves that pointed toward the den under the roots of an old tree. Then she stepped back. The fox sniffed the leaves, followed the path, and slipped safely into the den. From far away, Nora saw the mother fox return.`
    },
    Space: {
      title: `The Moon Garden ${seed}`,
      character: "Leo",
      setting: "a moon base greenhouse",
      keyThing: "drooping moon beans",
      action: "adjusts the light panels",
      causeAction: "adjust the light panels",
      problem: "the weak moon bean plants",
      helper: "the supply ship crew",
      wrongEvent: "Earth shining outside the glass dome",
      result: "The plants stand tall before the supply ship arrives",
      text:
        `Leo floated into the moon base greenhouse and noticed the moon beans drooping in their silver trays. Near the door, ${marker} blinked beside the plant monitor. Outside the glass dome, Earth looked like a blue marble. Inside, every plant mattered because fresh food was hard to grow in space. Leo observed the leaves and saw that only the plants far from the window were weak.\n\nHe adjusted the light panels so each tray received a gentle glow. By evening, the leaves lifted toward the lamps. When the supply ship arrived, the astronauts cheered at the tiny green garden.`
    },
    Sports: {
      title: `The Last Relay ${seed}`,
      character: "Mina",
      setting: "the school track",
      keyThing: "a loose baton grip",
      action: "practices a smoother handoff",
      causeAction: "practice a smoother handoff",
      problem: "the wobbling baton",
      helper: "Mina's relay team",
      wrongEvent: "The crowd counting the final seconds",
      result: "The team finishes the relay together",
      text:
        `Mina waited on the school track while her relay team practiced beside ${marker}. They were fast, but the baton kept wobbling during each handoff. Mina observed her teammate's fingers and noticed the grip was too loose. Instead of blaming anyone, she suggested a slower practice round.\n\nThe team practiced a smoother handoff until the baton moved from hand to hand like a small flash of sunlight. During the final relay, Mina heard the crowd counting the last seconds. The baton landed firmly in her palm, and she sprinted across the finish line.`
    },
    Science: {
      title: `The Magnet Mystery ${seed}`,
      character: "Sam",
      setting: "the science table",
      keyThing: "scattered paper clips",
      action: "tests each object with a magnet",
      causeAction: "test each object with a magnet",
      problem: "which objects the magnet can pull",
      helper: "the class",
      wrongEvent: "The rubber band staying still",
      result: "The class learns which materials are magnetic",
      text:
        `Sam found scattered paper clips on the science table beside a horseshoe magnet and ${marker}. The class wondered why some objects jumped toward the magnet while others stayed still. Sam observed the objects: a nail, a rubber band, a coin, a pencil, and a bottle cap.\n\nHe tested each object with the magnet and wrote down what happened. The nail and paper clips moved quickly, but the rubber band and pencil did not. Sam explained that magnets pull on some metals, not everything.`
    },
    History: {
      title: `The Lost Bell Map ${seed}`,
      character: "Elena",
      setting: "the town museum",
      keyThing: "a faded map",
      action: "compares the map to old street names",
      causeAction: "compare the map to old street names",
      problem: "finding where the bell tower once stood",
      helper: "Elena's class",
      wrongEvent: "The bakery matching one corner",
      result: "The class finds where the town bell once stood",
      text:
        `Elena visited the town museum and noticed a faded map under glass near ${marker}. It showed a bell tower that no longer stood in the town square. She observed the old street names and compared them with the streets outside. One corner matched the bakery, and another matched the library steps.\n\nElena marked the spot where the bell tower had once stood. Her class walked there and found a small stone square hidden near a flower bed. The teacher explained that the bell had called neighbors together long ago.`
    },
    Adventure: {
      title: `The Hidden Rope Bridge ${seed}`,
      character: "Aria",
      setting: "a fern-covered canyon",
      keyThing: "three carved arrows",
      action: "follows the safest arrow",
      causeAction: "follow the safest arrow",
      problem: "choosing the safest path",
      helper: "Aria's group",
      wrongEvent: "The forest glowing below the lookout",
      result: "The group reaches the old lookout before sunset",
      text:
        `Aria led her group through a fern-covered canyon when the trail split into three paths. On a flat stone, three carved arrows pointed in different directions beside ${marker}. Aria observed the ground. One path had loose rocks, one dipped into muddy water, and one showed steady footprints.\n\nShe followed the safest arrow and found a hidden rope bridge swaying above a narrow stream. Everyone crossed slowly, one person at a time. By sunset, the group reached the old lookout and saw the forest glowing below.`
    },
    Nature: {
      title: `The Rain Pond ${seed}`,
      character: "Tessa",
      setting: "a rain-filled pond",
      keyThing: "circles on the water",
      action: "places stones near the muddy edge",
      causeAction: "place stones near the muddy edge",
      problem: "small creatures reaching dry ground",
      helper: "the small frog",
      wrongEvent: "Insects touching the water",
      result: "Small creatures can reach the pond safely",
      text:
        `Tessa visited a rain-filled pond after a spring storm. Circles spread across the water whenever insects touched the surface, and ${marker} leaned near the bank. Near the muddy edge, she observed beetles, tadpoles, and a small frog trying to climb onto dry ground.\n\nTessa placed flat stones near the edge, making tiny steps from mud to grass. Soon the frog hopped onto a stone, then into the reeds.`
    },
    Mystery: {
      title: `The Case of the Missing Key ${seed}`,
      character: "Jules",
      setting: "the library desk",
      keyThing: "a trail of blue glitter",
      action: "follows the glitter trail",
      causeAction: "follow the glitter trail",
      problem: "the missing display case key",
      helper: "the librarian",
      wrongEvent: "The bookmark craft table from yesterday",
      result: "The missing key is found inside a returned book basket",
      text:
        `Jules arrived at the library desk and saw that the display case key was missing. A trail of blue glitter sparkled across the floor near ${marker}. Jules observed that the glitter matched the bookmark craft table from the day before.\n\nHe followed the glitter trail past the shelves and stopped at a returned book basket. There, tucked under a stack of picture books, was the missing key. The librarian laughed with relief.`
    }
  };
  const story = stories[topic] || stories.Adventure;
  const passage = {
    title: story.title,
    topic,
    readingLevel: info.id,
    passageText: extendFallbackStory(story.text, story, info.id),
    questions: fallbackQuestions(topic, story)
  };
  return passage;
}

function extendFallbackStory(baseText, story, readingLevel) {
  const level = Number(readingLevel);
  const paragraphs = baseText.split("\n\n");
  const extra = [];
  if (level >= 2) {
    extra.push(
      `A few minutes passed before ${story.character} tried the plan. The sounds around ${story.setting} seemed louder now: footsteps, soft voices, and small movements near ${story.keyThing}. ${story.character} waited until the right moment, then began to ${story.causeAction} without rushing.`
    );
  }
  if (level >= 3) {
    extra.push(
      `The first try did not work perfectly. ${story.helper} shifted nearby, and everyone had to pause. ${story.character} checked ${story.keyThing} again, noticed one detail that had been missed, and changed the plan just enough to keep going.`
    );
  }
  if (level >= 4) {
    extra.push(
      `By the time the light began to fade, every step mattered. ${story.character} kept attention on ${story.problem}, while the others watched for anything that might change. The group moved carefully, one step at a time, until the next part of the path was clear.`
    );
  }
  if (level >= 6) {
    extra.push(
      `${story.character} also had to decide which clue mattered most. One clue pointed toward ${story.wrongEvent.toLowerCase()}, but another connected more directly to ${story.result.toLowerCase()}. That difference helped the group avoid a simple but misleading answer.`
    );
  }
  if (level >= 8) {
    extra.push(
      `As the situation became clearer, ${story.character} compared what everyone had seen with what could actually be proven. The group separated guesses from evidence, then used the strongest details to explain why the solution made sense.`
    );
  }
  if (level >= 10) {
    extra.push(
      `The experience also revealed something about careful problem solving. Quick reactions would have led the group in the wrong direction, but patient observation made the pattern easier to understand and gave ${story.character} a reason to trust the conclusion.`
    );
  }
  if (level >= 12) {
    extra.push(
      `By the end, the group could see how small details shaped the larger outcome. ${story.character}'s choices showed that evidence is strongest when it is connected, tested, and explained instead of accepted only because it seems likely at first.`
    );
  }
  if (!extra.length || paragraphs.length < 2) return baseText;
  return [paragraphs[0], ...extra, ...paragraphs.slice(1)].join("\n\n");
}

function stripJson(text) {
  const match = text.match(/\{[\s\S]*\}/);
  return match ? match[0] : text;
}

async function openAIErrorMessage(response) {
  const fallback = `OpenAI request failed with status ${response.status}`;
  try {
    const body = await response.json();
    return body?.error?.message ? `${fallback}: ${body.error.message}` : fallback;
  } catch (error) {
    return fallback;
  }
}

function validateGeneratedContent(content, topic, readingLevel) {
  if (!content || typeof content !== "object") throw new Error("AI response was not an object.");
  const passageText = String(content.passageText || content.passage_text || "");
  const questions = Array.isArray(content.questions) ? content.questions : [];
  if (!passageText || questions.length < 5) throw new Error("Generated content was incomplete.");
  const badWords = ["violence", "blood", "weapon", "sex", "drug", "hate"];
  const joined = `${passageText} ${JSON.stringify(questions)}`.toLowerCase();
  if (badWords.some((word) => joined.includes(word))) throw new Error("Generated content did not pass the safety check.");
  const offTopicFrames = [
    "readquest",
    "reading practice",
    "comprehension question",
    "chose the topic",
    "read about",
    "main idea",
    "inference",
    "cause and effect",
    "careful observation can",
    "understood not only what happened",
    "thinking about"
  ];
  if (offTopicFrames.some((phrase) => passageText.toLowerCase().includes(phrase))) {
    throw new Error("Generated content used a reading-practice frame instead of a topic story.");
  }
  return {
    title: String(content.title || `${topic} Quest`).slice(0, 80),
    topic,
    readingLevel: Number(readingLevel),
    passageText,
    questions: multipleChoiceQuestionsOnly(shuffleQuestionAnswers(questions.slice(0, 8).map((q, index) => ({
      id: index + 1,
      type: String(q.type || "multiple_choice"),
      question: String(q.question || ""),
      options: Array.isArray(q.options) ? q.options.map(String).slice(0, 4) : [],
      answerIndex: Number.isInteger(q.answerIndex) ? q.answerIndex : Number(q.answer_index || 0),
      hint: String(q.hint || "Look back at the passage for a clue."),
      explanation: String(q.explanation || "The best answer matches the passage.")
    }))))
  };
}

async function generatePassage(topic, readingLevel, recentTitles = []) {
  const info = levelInfo(readingLevel);
  const storySeed = crypto.randomBytes(6).toString("hex");
  const avoidTitles = recentTitles.length ? `\nDo not repeat these recent story titles or plots: ${recentTitles.slice(-8).join("; ")}.` : "";
  const prompt =
    `Create a brand-new reading comprehension story for a ${info.grades} student.\n` +
    `Topic: ${topic}\nUnique story seed: ${storySeed}\nLength: ${info.words} words\nVocabulary level: age appropriate\n` +
    `The passage must be an actual story about ${topic.toLowerCase()}, with characters, setting, events, and details directly connected to ${topic.toLowerCase()}.\n` +
    `The passageText must contain only the story. Do not add a lesson summary, reading strategy, comprehension-skill explanation, moral, or teacher-like wrap-up paragraph.\n` +
    `Do not write about a student choosing, reading, studying, or learning about the topic. Do not mention ReadQuest, quizzes, comprehension questions, cause and effect, inference, main idea, or reading practice inside the passage.${avoidTitles}\n` +
    `Include 5 multiple choice questions with at least 1 main idea question, 1 vocabulary question, 1 inference question, 1 sequencing question, and 1 cause and effect question.\n` +
    `Wrong answer choices must be plausible and relevant to the story, but clearly incorrect. Do not make every correct answer the first option.\n` +
    `For each question include options, answerIndex, hint, and short explanation.\n` +
    `Return only JSON with keys: title, passageText, questions.`;

  if (!process.env.OPENAI_API_KEY) return fallbackPassage(topic, readingLevel);

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-5.4-mini",
      input: [
        {
          role: "system",
          content:
            "You create safe, age-appropriate story passages for children. Use only approved topics. The passage itself must be about the requested topic, not about a child reading or learning about that topic. Do not include chat behavior, personal data requests, scary content, or unsafe instructions."
        },
        { role: "user", content: prompt }
      ],
      text: {
        format: {
          type: "json_schema",
          name: "reading_passage",
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["title", "passageText", "questions"],
            properties: {
              title: { type: "string" },
              passageText: { type: "string" },
              questions: {
                type: "array",
                minItems: 5,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["type", "question", "options", "answerIndex", "hint", "explanation"],
                  properties: {
                    type: { type: "string" },
                    question: { type: "string" },
                    options: { type: "array", minItems: 4, maxItems: 4, items: { type: "string" } },
                    answerIndex: { type: "integer", minimum: 0, maximum: 3 },
                    hint: { type: "string" },
                    explanation: { type: "string" }
                  }
                }
              }
            }
          }
        }
      }
    })
  });

  if (!response.ok) throw new Error(await openAIErrorMessage(response));

  const json = await response.json();
  const text = json.output_text || json.output?.flatMap((item) => item.content || []).find((item) => item.text)?.text;
  return validateGeneratedContent(JSON.parse(stripJson(text)), topic, readingLevel);
}

function chapterNoteParts(chapterNotes) {
  return String(chapterNotes || "")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 8)
    .slice(0, 6);
}

function chapterVocabulary(notes) {
  const text = notes.join(" ").toLowerCase();
  const choices = [
    ["mysterious", "hard to explain or understand at first"],
    ["magical", "seeming to have a special power"],
    ["secret", "something kept from others"],
    ["careful", "thinking before acting"],
    ["worried", "feeling concerned that something may go wrong"],
    ["discovers", "finds out something new"],
    ["deciding", "choosing what to do"]
  ];
  return choices.find(([word]) => text.includes(word)) || ["chapter", "one part of a book"];
}

function fallbackBookChapterQuiz(bookTitle, chapter, readingLevel, chapterNotes = "") {
  const safeTitle = String(bookTitle || "Your Book").slice(0, 80);
  const safeChapter = String(chapter || "1").slice(0, 40);
  const notes = chapterNoteParts(chapterNotes);
  if (!notes.length) {
    throw new Error("Add a few chapter notes or set OPENAI_API_KEY so ReadQuest can make book-specific questions.");
  }
  const mainEvent = notes[0];
  const secondEvent = notes[1] || notes[0];
  const thirdEvent = notes[2] || notes[1] || notes[0];
  const [vocabWord, vocabMeaning] = chapterVocabulary(notes);
  return {
    title: `${safeTitle}: Chapter ${safeChapter}`,
    topic: "Book",
    readingLevel: Number(readingLevel),
    passageText:
      `Read Chapter ${safeChapter} of ${safeTitle}. These questions are based on the chapter notes you entered, not on copied book text.`,
    questions: multipleChoiceQuestionsOnly(shuffleQuestionAnswers([
      {
        id: 1,
        type: "main_idea",
        question: `Which detail best matches Chapter ${safeChapter} of ${safeTitle}?`,
        options: [
          mainEvent,
          `The chapter only lists the title ${safeTitle}.`,
          "The chapter is about an unrelated school announcement.",
          "The chapter only explains the page numbers."
        ],
        answerIndex: 0,
        hint: "Look for the answer that matches your notes.",
        explanation: "The correct answer matches the chapter notes."
      },
      {
        id: 2,
        type: "sequencing",
        question: "Which event from the chapter notes should a reader remember?",
        options: [
          secondEvent,
          "A scene from a completely different book",
          "A list of random spelling words",
          "A note about the book cover only"
        ],
        answerIndex: 0,
        hint: "Use what happened in the chapter.",
        explanation: "The correct answer is one of the details from the entered chapter notes."
      },
      {
        id: 3,
        type: "inference",
        question: `Based on the notes for Chapter ${safeChapter}, what should a reader think about while answering?`,
        options: [
          `How "${thirdEvent}" affects the chapter`,
          "Only whether the book has a picture on the cover",
          "A detail that never appears in the notes",
          "Only the number of pages in the chapter"
        ],
        answerIndex: 0,
        hint: "Use the notes to make a smart answer.",
        explanation: "Inference questions use chapter details to think about meaning."
      },
      {
        id: 4,
        type: "vocabulary",
        question: `In the notes for Chapter ${safeChapter}, what does "${vocabWord}" most likely mean?`,
        options: [
          vocabMeaning,
          "a page number at the bottom of a book",
          "the name of a different chapter",
          "a type of lunch food"
        ],
        answerIndex: 0,
        hint: `Look at how "${vocabWord}" is used in the chapter notes.`,
        explanation: `In this chapter context, "${vocabWord}" means ${vocabMeaning}.`
      },
      {
        id: 5,
        type: "cause_effect",
        question: `Which answer is connected to Chapter ${safeChapter}'s events?`,
        options: [
          notes[Math.min(3, notes.length - 1)],
          "A weather report from another town",
          "A rule from a different classroom",
          "A list of unrelated sports scores"
        ],
        answerIndex: 0,
        hint: "Pick the answer that matches this chapter.",
        explanation: "The correct answer is connected to the chapter notes."
      }
    ]))
  };
}

async function generateBookChapterQuiz(bookTitle, chapter, readingLevel, chapterNotes = "") {
  const safeTitle = String(bookTitle || "").trim().slice(0, 120);
  const safeChapter = String(chapter || "").trim().slice(0, 60);
  const safeNotes = String(chapterNotes || "").trim().slice(0, 1200);
  if (!safeTitle || !safeChapter) throw new Error("Book title and chapter are required.");

  if (!process.env.OPENAI_API_KEY) return fallbackBookChapterQuiz(safeTitle, safeChapter, readingLevel, safeNotes);

  const info = levelInfo(readingLevel);
  const prompt =
    `Create a reading comprehension quiz for a student at ${info.grades} level.\n` +
    `Book title: ${safeTitle}\nChapter: ${safeChapter}\n` +
    (safeNotes ? `Student/parent chapter notes to use for accuracy: ${safeNotes}\n` : "") +
    `Do not reproduce or quote copyrighted chapter text. Do not provide a chapter summary longer than one sentence.\n` +
    `Generate questions specifically about ${safeTitle}, Chapter ${safeChapter}: its events, characters, vocabulary, sequence, inference, and cause/effect.\n` +
    `Every question and answer choice must refer to the selected book/chapter or the supplied notes. Do not ask generic reading-strategy questions such as "Which detail should you use to understand a character?"\n` +
    `If chapter-specific details are uncertain, rely on the supplied notes. If no notes are supplied, use your knowledge of the chapter, but do not invent unsupported details.\n` +
    `Wrong answer choices must be plausible for this book/chapter, but clearly incorrect.\n` +
    `Return only JSON with keys: title, passageText, questions. passageText should be a brief instruction telling the student to read the chosen chapter first.`;

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-5.4-mini",
      input: [
        {
          role: "system",
          content:
            "You create safe reading comprehension quizzes for children. Do not reproduce copyrighted book text. Keep questions age-appropriate and structured."
        },
        { role: "user", content: prompt }
      ],
      text: {
        format: {
          type: "json_schema",
          name: "book_chapter_quiz",
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["title", "passageText", "questions"],
            properties: {
              title: { type: "string" },
              passageText: { type: "string" },
              questions: {
                type: "array",
                minItems: 5,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["type", "question", "options", "answerIndex", "hint", "explanation"],
                  properties: {
                    type: { type: "string" },
                    question: { type: "string" },
                    options: { type: "array", minItems: 4, maxItems: 4, items: { type: "string" } },
                    answerIndex: { type: "integer", minimum: 0, maximum: 3 },
                    hint: { type: "string" },
                    explanation: { type: "string" }
                  }
                }
              }
            }
          }
        }
      }
    })
  });

  if (!response.ok) throw new Error(await openAIErrorMessage(response));
  const json = await response.json();
  const text = json.output_text || json.output?.flatMap((item) => item.content || []).find((item) => item.text)?.text;
  const content = JSON.parse(stripJson(text));
  const questions = Array.isArray(content.questions) ? content.questions : [];
  if (questions.length < 5) throw new Error("Generated book quiz was incomplete.");
  return {
    title: String(content.title || `${safeTitle}: Chapter ${safeChapter}`).slice(0, 120),
    topic: "Book",
    readingLevel: Number(readingLevel),
    passageText: String(content.passageText || `Read Chapter ${safeChapter} of ${safeTitle}, then answer the quiz.`).slice(0, 500),
    questions: multipleChoiceQuestionsOnly(shuffleQuestionAnswers(questions.slice(0, 8).map((q, index) => ({
      id: index + 1,
      type: String(q.type || "multiple_choice"),
      question: String(q.question || ""),
      options: Array.isArray(q.options) ? q.options.map(String).slice(0, 4) : [],
      answerIndex: Number.isInteger(q.answerIndex) ? q.answerIndex : Number(q.answer_index || 0),
      hint: String(q.hint || "Think back to the chapter you read."),
      explanation: String(q.explanation || "The best answer should match the chapter.")
    }))))
  };
}

function bookReportSpecificity(bookTitle, reportText) {
  const text = String(reportText || "");
  const words = text.trim().split(/\s+/).filter(Boolean);
  const titleWord = String(bookTitle || "").toLowerCase().split(/\s+/).find((word) => word.length > 3);
  const mentionsTitle = titleWord ? text.toLowerCase().includes(titleWord) : false;
  const namedDetails = new Set((text.match(/\b[A-Z][a-z]{2,}\b/g) || [])
    .filter((word) => !["The", "Chapter", "Main", "Important", "Theme"].includes(word)));
  const hasPlotLanguage = /\b(realize|discovers?|learns?|changes?|decides?|protect|care|responsib|problem|event|because|therefore|theme)\b/i.test(text);
  return {
    wordCount: words.length,
    mentionsTitle,
    namedDetailCount: namedDetails.size,
    hasPlotLanguage,
    strong: words.length >= 120 && namedDetails.size >= 2 && hasPlotLanguage
  };
}

function fairBookReportScore(score, bookTitle, reportText) {
  const specificity = bookReportSpecificity(bookTitle, reportText);
  if (score < 80 && specificity.strong) return Math.max(score, specificity.mentionsTitle ? 88 : 84);
  return score;
}

function normalizedBookReport(report) {
  if (!report || !report.accuracy || !Number.isFinite(Number(report.accuracy.score))) return report;
  const adjustedScore = fairBookReportScore(Number(report.accuracy.score || 0), report.book_title, report.report_text);
  if (adjustedScore === Number(report.accuracy.score || 0)) return report;
  return {
    ...report,
    accuracy: {
      ...report.accuracy,
      score: adjustedScore,
      status: adjustedScore >= 80 ? "Looks accurate" : report.accuracy.status
    }
  };
}

function fallbackBookReportCheck(bookTitle, author, reportText, reportScope = "whole_book") {
  const text = String(reportText || "");
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  const hasTitle = text.toLowerCase().includes(String(bookTitle || "").toLowerCase().split(/\s+/)[0] || "");
  const hasAuthor = author ? text.toLowerCase().includes(String(author).toLowerCase().split(/\s+/).at(-1) || "") : true;
  const hasOpinion = /\b(I think|I liked|I did not like|my favorite|recommend|because)\b/i.test(text);
  const hasCharacters = /\b(character|main character|protagonist|friend|family|boy|girl|person)\b/i.test(text);
  const hasPlot = /\b(first|next|then|finally|problem|solves|happens|chapter|story)\b/i.test(text);
  const rawScore = Math.min(100, [wordCount >= 80, hasTitle, hasAuthor, hasOpinion, hasCharacters, hasPlot].filter(Boolean).length * 16 + (wordCount >= 140 ? 4 : 0));
  const score = fairBookReportScore(rawScore, bookTitle, reportText);
  const coverage = reportScope === "chapter" ? 100 : Math.min(100, [wordCount >= 140, wordCount >= 220, hasCharacters, hasPlot, /\b(beginning|middle|end|ending|finally|solves)\b/i.test(text)].filter(Boolean).length * 20);
  const needsQuestions = score < 80 || (reportScope !== "chapter" && coverage < 50);
  return {
    score,
    coverage_percent: coverage,
    status: score >= 80 ? "Looks accurate" : score >= 55 ? "Needs a little more book-specific detail" : "Needs more book-specific evidence",
    strengths: [
      wordCount >= 80 ? "The report has enough length to explain ideas." : "The report is started.",
      hasOpinion ? "It includes an opinion or recommendation." : "It can add a personal opinion."
    ],
    concerns: [
      hasCharacters ? "" : "Add the main character names and what they do.",
      hasPlot ? "" : "Add important events from the beginning, middle, and end.",
      hasTitle ? "" : "Mention the book title in the report."
    ].filter(Boolean),
    suggestions: [
      "Include 2-3 specific events from the book.",
      "Name the main characters and explain the problem they face.",
      "Add whether you recommend the book and why."
    ],
    improvement_questions: needsQuestions ? [
      "Who are the most important characters, and what does each one want?",
      reportScope === "chapter" ? "What are two specific events from the chapter that changed what happened next?" : "What important events from at least half of the book could you add?",
      "What problem appears in the reading, and how do the characters respond to it?",
      "What detail from the ending or later part of the chapter could you add?"
    ] : [],
    checked_with: "local_rubric"
  };
}

async function checkBookReportAccuracy(bookTitle, author, reportText, readingLevel, reportScope = "whole_book", chapter = "") {
  const safeTitle = String(bookTitle || "").trim().slice(0, 120);
  const safeAuthor = String(author || "").trim().slice(0, 120);
  const safeReport = String(reportText || "").trim().slice(0, 6000);
  const safeScope = reportScope === "chapter" ? "chapter" : "whole book";
  const safeChapter = String(chapter || "").trim().slice(0, 80);
  if (!safeTitle || !safeReport) throw new Error("Book title and report text are required.");
  if (!process.env.OPENAI_API_KEY) return fallbackBookReportCheck(safeTitle, safeAuthor, safeReport, reportScope);
  const info = levelInfo(readingLevel);
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-5.4-mini",
      input: [
        {
          role: "system",
          content:
            "You check children's book reports for likely factual accuracy and completeness. Do not reproduce copyrighted text. Be encouraging, specific, and parent-safe."
        },
        {
          role: "user",
          content:
            `Student reading level: ${info.grades}\n` +
            `Book title: ${safeTitle}\nAuthor: ${safeAuthor || "Unknown"}\n` +
            `Report scope: ${safeScope}${safeChapter ? ` (${safeChapter})` : ""}\n` +
            `Student book report:\n${safeReport}\n\n` +
            `Check factual accuracy separately from completeness. Accuracy should answer: are the student's statements likely true for the named ${safeScope}? Do not lower accuracy just because the report is incomplete; use coverage_percent and improvement_questions for missing coverage. If this is a chapter report, judge accuracy against that chapter instead of the full book. ` +
            `For whole-book reports, estimate coverage_percent from 0-100 for how much of the major plot/characters/problem/resolution the report covers. A whole-book report should cover at least 50 percent of what happens in the book. For chapter reports, coverage_percent can be 100 when the chapter is adequately covered. ` +
            `If the score is below 80, or this is a whole-book report with coverage_percent below 50, include improvement_questions: encouraging questions the child can answer to add missing evidence or clarify thinking. ` +
            `Do not tell the child exactly what is wrong, do not give away answers, and do not quote the book. Return JSON only.`
        }
      ],
      text: {
        format: {
          type: "json_schema",
          name: "book_report_check",
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["score", "coverage_percent", "status", "strengths", "concerns", "suggestions", "improvement_questions", "checked_with"],
            properties: {
              score: { type: "integer", minimum: 0, maximum: 100 },
              coverage_percent: { type: "integer", minimum: 0, maximum: 100 },
              status: { type: "string" },
              strengths: { type: "array", items: { type: "string" } },
              concerns: { type: "array", items: { type: "string" } },
              suggestions: { type: "array", items: { type: "string" } },
              improvement_questions: { type: "array", items: { type: "string" } },
              checked_with: { type: "string" }
            }
          }
        }
      }
    })
  });
  if (!response.ok) throw new Error(await openAIErrorMessage(response));
  const json = await response.json();
  const text = json.output_text || json.output?.flatMap((item) => item.content || []).find((item) => item.text)?.text;
  const check = JSON.parse(stripJson(text));
  return {
    score: fairBookReportScore(Math.max(0, Math.min(100, Number(check.score || 0))), safeTitle, safeReport),
    coverage_percent: Math.max(0, Math.min(100, Number(check.coverage_percent || 0))),
    status: String(check.status || "Checked"),
    strengths: Array.isArray(check.strengths) ? check.strengths.map(String).slice(0, 5) : [],
    concerns: Array.isArray(check.concerns) ? check.concerns.map(String).slice(0, 5) : [],
    suggestions: Array.isArray(check.suggestions) ? check.suggestions.map(String).slice(0, 5) : [],
    improvement_questions: Array.isArray(check.improvement_questions) ? check.improvement_questions.map(String).slice(0, 6) : [],
    checked_with: "openai"
  };
}

function openEndedCredit(accuracy) {
  const value = Number(accuracy || 0);
  if (value >= 90) return 1;
  if (value >= 80) return 0.75;
  if (value >= 70) return 0.5;
  if (value >= 60) return 0.25;
  return 0;
}

function normalizeOpenEndedAccuracy(value) {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric)) return 0;
  if (numeric > 0 && numeric <= 5) {
    const fivePointScale = { 1: 20, 2: 50, 3: 75, 4: 85, 5: 95 };
    return fivePointScale[Math.round(numeric)] || Math.round(numeric * 20);
  }
  return Math.max(0, Math.min(100, Math.round(numeric)));
}

function fallbackGradeOpenEnded(question, response) {
  const text = String(response || "").trim();
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  const hasBecause = /\bbecause|so|when|after|therefore|this shows\b/i.test(text);
  const hasDetail = wordCount >= 12;
  const hasSentence = /[.!?]$/.test(text);
  const accuracy = Math.min(100, (hasDetail ? 45 : 15) + (hasBecause ? 30 : 10) + (hasSentence ? 25 : 10));
  return {
    accuracy,
    credit: openEndedCredit(accuracy),
    feedback: accuracy >= 80 ? "Strong written answer with relevant detail." : "Add a clearer detail from the reading and explain your thinking.",
    checked_with: "local_rubric"
  };
}

async function gradeOpenEndedAnswer({ passage, question, response, readingLevel }) {
  const cleanResponse = String(response || "").trim();
  if (!cleanResponse) return { accuracy: 0, credit: 0, feedback: "No written response was provided.", checked_with: "local_rubric" };
  if (!process.env.OPENAI_API_KEY) return fallbackGradeOpenEnded(question, cleanResponse);
  const info = levelInfo(readingLevel);
  const contextParts = [
    passage.source_type === "book_chapter" ? `Source type: book chapter` : "",
    passage.book_title ? `Book title: ${passage.book_title}` : "",
    passage.chapter ? `Chapter: ${passage.chapter}` : "",
    passage.chapter_notes ? `Chapter notes supplied by family/student: ${passage.chapter_notes}` : "",
    `Passage/topic context:\n${passage.passage_text || ""}`
  ].filter(Boolean);
  const passageExcerpt = contextParts.join("\n").slice(0, 3500);
  const apiResponse = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-5.4-mini",
      input: [
        {
          role: "system",
          content:
            "You grade elementary and junior-high reading comprehension written responses. Be fair, concise, and age-appropriate. Do not quote long copyrighted text."
        },
        {
          role: "user",
          content:
            `Reading level: ${info.grades}\n` +
            `Passage title: ${passage.title}\n` +
            `${passageExcerpt}\n\n` +
            `Question: ${question.question}\n` +
            `Student response: ${cleanResponse}\n\n` +
            `Grade the response for accuracy and relevance to the question. ` +
            `Return accuracy as a 0-100 percentage, not a 1-5 score. ` +
            `Use 90-100 for fully correct, 80-89 for mostly correct, 70-79 for partly correct, 60-69 for limited but relevant, and below 60 for not enough accurate support. Return JSON only.`
        }
      ],
      text: {
        format: {
          type: "json_schema",
          name: "open_ended_grade",
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["accuracy", "feedback"],
            properties: {
              accuracy: { type: "integer", minimum: 0, maximum: 100 },
              feedback: { type: "string" }
            }
          }
        }
      }
    })
  });
  if (!apiResponse.ok) throw new Error(await openAIErrorMessage(apiResponse));
  const json = await apiResponse.json();
  const text = json.output_text || json.output?.flatMap((item) => item.content || []).find((item) => item.text)?.text;
  const graded = JSON.parse(stripJson(text));
  const accuracy = normalizeOpenEndedAccuracy(graded.accuracy);
  return {
    accuracy,
    credit: openEndedCredit(accuracy),
    feedback: String(graded.feedback || ""),
    checked_with: "openai"
  };
}

function skillStats(db, studentId) {
  const sessions = db.reading_sessions.filter((session) => session.student_id === studentId);
  const skills = {};
  sessions.forEach((session) => {
    (session.skill_results || []).forEach((result) => {
      skills[result.type] = skills[result.type] || { earned: 0, total: 0 };
      skills[result.type].earned += Number.isFinite(Number(result.credit)) ? Number(result.credit) : (result.correct ? 1 : 0);
      skills[result.type].total += 1;
    });
  });
  const ranked = Object.entries(skills).map(([name, value]) => ({
    name: name.replace(/_/g, " "),
    percent: value.total ? Math.round((value.earned / value.total) * 100) : 0
  }));
  ranked.sort((a, b) => b.percent - a.percent);
  return { strongest: ranked[0]?.name || "Main Idea", needsPractice: ranked.at(-1)?.name || "Inference" };
}

function isRewardExpired(reward) {
  return reward.due_date && new Date(reward.due_date).getTime() < Date.now();
}

function rewardStartedAt(reward) {
  return new Date(reward.goal_started_at || reward.created_at || "1970-01-01").getTime();
}

function rewardProgressValue(db, student, goalType, reward = {}) {
  const startedAt = rewardStartedAt(reward);
  const sessions = db.reading_sessions.filter((session) => session.student_id === student.id && new Date(session.created_at).getTime() >= startedAt);
  const chapterReports = db.book_reports.filter((report) => {
    const normalized = normalizedBookReport(report);
    const score = Number(normalized.accuracy?.score);
    return report.student_id === student.id && new Date(report.created_at).getTime() >= startedAt && report.report_scope === "chapter" && String(report.report_text || "").trim() && Number.isFinite(score) && score >= 80;
  });
  const wholeBookReports = db.book_reports.filter((report) => {
    const normalized = normalizedBookReport(report);
    const score = Number(normalized.accuracy?.score);
    const coverage = Number(normalized.accuracy?.coverage_percent || 0);
    return report.student_id === student.id && new Date(report.created_at).getTime() >= startedAt && report.report_scope !== "chapter" && String(report.report_text || "").trim() && Number.isFinite(score) && score >= 80 && coverage >= 50;
  });
  const average = sessions.length ? Math.round(sessions.reduce((sum, session) => sum + session.score, 0) / sessions.length) : 0;
  const streakDays = new Set(sessions.map((session) => session.created_at.slice(0, 10))).size;
  const values = {
    "Stories completed": sessions.length,
    "Quiz score": average,
    "Reading streak": streakDays,
    "Chapter book reports completed": chapterReports.length,
    "Entire book reports completed": wholeBookReports.length
  };
  return Number(values[goalType] || 0);
}

function rewardsWithProgress(db, student) {
  return db.rewards
    .filter((reward) => reward.student_id === student.id)
    .map((reward) => {
      const goal = Number(reward.goal_amount || 0);
      const current = rewardProgressValue(db, student, reward.goal_type, reward);
      const earned = db.earned_rewards.find((item) => item.reward_id === reward.id && item.student_id === student.id) || null;
      const expired = isRewardExpired(reward);
      return {
        ...reward,
        current_amount: current,
        progress_percent: goal > 0 ? Math.min(100, Math.round((current / goal) * 100)) : 0,
        completed: goal > 0 && current >= goal,
        expired,
        ended: (goal > 0 && current >= goal) || expired || ["Awarded", "Incomplete"].includes(reward.status),
        earned
      };
    })
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

function progressFor(db, student) {
  const sessions = db.reading_sessions.filter((session) => session.student_id === student.id);
  const earnedRewards = db.earned_rewards
    .filter((item) => item.student_id === student.id)
    .map((item) => ({ ...item, reward: db.rewards.find((reward) => reward.id === item.reward_id) }));
  const bookReports = db.book_reports
    .filter((report) => report.student_id === student.id)
    .map(normalizedBookReport)
    .sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));
  const quizDrafts = db.quiz_attempts
    .filter((attempt) => attempt.student_id === student.id && attempt.status === "draft")
    .map((attempt) => ({
      ...attempt,
      passage: db.passages.find((passage) => passage.id === attempt.passage_id)
    }))
    .sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));
  const average = sessions.length
    ? Math.round(sessions.reduce((sum, session) => sum + session.score, 0) / sessions.length)
    : 0;
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const weekly = sessions.filter((session) => new Date(session.created_at).getTime() >= weekAgo);
  const stats = skillStats(db, student.id);
  return {
    student: publicStudent(student),
    storiesCompleted: sessions.length,
    quizAverage: average,
    badges: [],
    bookReports,
    quizDrafts,
    rewardsEarned: earnedRewards,
    rewards: rewardsWithProgress(db, student),
    strongestSkill: stats.strongest,
    needsPractice: stats.needsPractice,
    weekly: {
      storiesCompleted: weekly.length,
      averageScore: weekly.length ? Math.round(weekly.reduce((sum, session) => sum + session.score, 0) / weekly.length) : 0,
      strongestSkill: stats.strongest,
      needsPractice: stats.needsPractice
    },
    daily: sessions.map((session) => ({ ...session, passage: db.passages.find((passage) => passage.id === session.passage_id) || null })),
    controls: db.parent_controls.find((item) => item.student_id === student.id) || null
  };
}

function deleteStudentData(db, studentId) {
  const rewardIds = db.rewards.filter((reward) => reward.student_id === studentId).map((reward) => reward.id);
  db.students = db.students.filter((student) => student.id !== studentId);
  db.reading_sessions = db.reading_sessions.filter((session) => session.student_id !== studentId);
  db.quiz_attempts = db.quiz_attempts.filter((attempt) => attempt.student_id !== studentId);
  db.student_badges = db.student_badges.filter((badge) => badge.student_id !== studentId);
  db.book_reports = db.book_reports.filter((report) => report.student_id !== studentId);
  db.rewards = db.rewards.filter((reward) => reward.student_id !== studentId);
  db.earned_rewards = db.earned_rewards.filter((reward) => reward.student_id !== studentId && !rewardIds.includes(reward.reward_id));
  db.parent_controls = db.parent_controls.filter((controls) => controls.student_id !== studentId);
}

function normalizeBookKey(title, author) {
  return `${String(title || "").trim().toLowerCase()}::${String(author || "").trim().toLowerCase()}`;
}

function combinedChapterReportsFor(db, studentId) {
  const groups = new Map();
  db.book_reports
    .filter((report) => report.student_id === studentId && report.report_scope === "chapter")
    .forEach((report) => {
      const key = normalizeBookKey(report.book_title, report.author);
      if (!groups.has(key)) {
        groups.set(key, {
          book_title: report.book_title,
          author: report.author,
          reports: []
        });
      }
      groups.get(key).reports.push(report);
    });

  return [...groups.values()]
    .map((group) => {
      const reports = group.reports.map(normalizedBookReport).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      const checked = reports.filter((report) => report.accuracy && Number.isFinite(Number(report.accuracy.score)));
      const averageAccuracy = checked.length
        ? Math.round(checked.reduce((sum, report) => sum + Number(report.accuracy.score || 0), 0) / checked.length)
        : null;
      return {
        book_title: group.book_title,
        author: group.author,
        chapter_count: reports.length,
        checked_count: checked.length,
        average_accuracy: averageAccuracy,
        chapters: reports.map((report) => ({
          id: report.id,
          chapter: report.chapter || "Chapter",
          report_text: report.report_text || "",
          accuracy: report.accuracy || null,
          updated_at: report.updated_at || report.created_at
        })),
        combined_text: reports
          .filter((report) => report.report_text)
          .map((report) => `${report.chapter || "Chapter"}\n${report.report_text}`)
          .join("\n\n")
      };
    })
    .filter((group) => group.chapter_count > 0)
    .sort((a, b) => a.book_title.localeCompare(b.book_title));
}

function quizReviewsFor(db, studentId) {
  return db.reading_sessions
    .filter((session) => session.student_id === studentId)
    .map((session) => ({
      ...session,
      passage: db.passages.find((passage) => passage.id === session.passage_id) || null
    }))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

function evaluateRewards(db, student) {
  db.rewards
    .filter((reward) => reward.student_id === student.id && ["Active", "Earned"].includes(reward.status))
    .forEach((reward) => {
      if (isRewardExpired(reward) && reward.status !== "Earned") {
        reward.status = "Incomplete";
        return;
      }
      const goal = Number(reward.goal_amount);
      const met = rewardProgressValue(db, student, reward.goal_type, reward) >= goal;
      const earned = db.earned_rewards.find((item) => item.reward_id === reward.id && item.student_id === student.id);
      if (met && !earned) {
        db.earned_rewards.push({
          id: nextId(db.earned_rewards),
          reward_id: reward.id,
          student_id: student.id,
          status: "Pending approval",
          earned_at: now(),
          approved_at: null,
          given_at: null
        });
        reward.status = "Earned";
      } else if (!met && earned && !["Approved", "Given"].includes(earned.status)) {
        db.earned_rewards = db.earned_rewards.filter((item) => item.id !== earned.id);
        reward.status = "Active";
      }
    });
}

function routeStatic(req, res) {
  const reqPath = new URL(req.url, "http://localhost").pathname;
  const types = { ".html": "text/html", ".css": "text/css", ".js": "application/javascript", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
  if (reqPath === "/favicon.ico") {
    const faviconPath = path.join(PUBLIC_DIR, "favicon.ico");
    if (!fs.existsSync(faviconPath) || !fs.statSync(faviconPath).isFile()) return send(res, 404, "Not found");
    res.writeHead(200, { "Content-Type": `${types[".ico"]}; charset=utf-8` });
    fs.createReadStream(faviconPath).pipe(res);
    return;
  }
  const filePath =
    reqPath === "/"
      ? path.join(PUBLIC_DIR, "index.html")
      : path.join(PUBLIC_DIR, reqPath);
  if (!filePath.startsWith(PUBLIC_DIR)) return send(res, 403, "Forbidden");
  const finalPath = fs.existsSync(filePath) && fs.statSync(filePath).isFile() ? filePath : path.join(PUBLIC_DIR, "index.html");
  const ext = path.extname(finalPath);
  res.writeHead(200, { "Content-Type": `${types[ext] || "text/plain"}; charset=utf-8` });
  fs.createReadStream(finalPath).pipe(res);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function dynamicPage(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} | ReadQuest</title>
  <link rel="icon" href="/favicon.ico">
  <style>
    :root { color-scheme: light; --ink: #16233f; --muted: #617089; --line: #dbe5f4; --paper: #fbfcff; --blue: #3563e9; --teal: #1aa7a8; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Arial, sans-serif; background: #f6fbff; color: var(--ink); }
    header, main { max-width: 1050px; margin: 0 auto; padding: 1.25rem; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 1rem; border-bottom: 1px solid var(--line); }
    nav { display: flex; flex-wrap: wrap; gap: .5rem; }
    a { color: var(--blue); font-weight: 700; text-decoration: none; }
    .brand { font-size: 1.35rem; font-weight: 900; }
    .panel, .item { background: white; border: 1px solid var(--line); border-radius: 8px; padding: 1rem; box-shadow: 0 8px 24px rgba(22, 35, 63, .08); }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 1rem; }
    .stack { display: grid; gap: 1rem; }
    .muted { color: var(--muted); }
    form { display: flex; flex-wrap: wrap; gap: .75rem; align-items: end; }
    label { display: grid; gap: .25rem; font-weight: 700; }
    select, input, button { font: inherit; border-radius: 8px; border: 1px solid var(--line); padding: .65rem .75rem; }
    button { background: var(--teal); color: white; border: 0; font-weight: 800; cursor: pointer; }
    table { width: 100%; border-collapse: collapse; background: white; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
    th, td { text-align: left; padding: .75rem; border-bottom: 1px solid var(--line); vertical-align: top; }
    th { background: #eaf6ff; }
  </style>
</head>
<body>
  <header>
    <div class="brand">ReadQuest Dynamic Node Pages</div>
    <nav>
      <a href="/dynamic/library">Library</a>
      <a href="/dynamic/progress">Progress</a>
      <a href="/dynamic/quizzes">Quizzes</a>
      <a href="/">App</a>
    </nav>
  </header>
  <main class="stack">
    ${body}
  </main>
</body>
</html>`;
}

function sendHtml(res, html) {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(html);
}

function selected(value, expected) {
  return String(value) === String(expected) ? " selected" : "";
}

function studentOptions(db, selectedId) {
  return db.students
    .map((student) => `<option value="${student.id}"${selected(student.id, selectedId)}>${escapeHtml(student.name)} (${escapeHtml(student.username)})</option>`)
    .join("");
}

function routeDynamic(req, res) {
  const db = readDb();
  const url = new URL(req.url, "http://localhost");

  if (url.pathname === "/dynamic" || url.pathname === "/dynamic/") {
    res.writeHead(302, { Location: "/dynamic/library" });
    res.end();
    return;
  }

  if (url.pathname === "/dynamic/library") {
    const topic = normalizeTopic(url.searchParams.get("topic")) || "";
    const level = url.searchParams.get("level") || "";
    const passages = db.passages
      .filter((passage) => !topic || passage.topic === topic)
      .filter((passage) => !level || Number(passage.reading_level) === Number(level))
      .slice()
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    const rows = passages.length
      ? passages.map((passage) => `
        <tr>
          <td>${escapeHtml(passage.title)}</td>
          <td>${escapeHtml(passage.topic)}</td>
          <td>Level ${escapeHtml(passage.reading_level)}</td>
          <td>${escapeHtml(passage.approval_status || "Approved")}</td>
        </tr>`).join("")
      : `<tr><td colspan="4">No passages match those filters yet. Generate one in the student app, then refresh this page.</td></tr>`;
    return sendHtml(res, dynamicPage("Reading Library", `
      <section class="panel">
        <h1>Reading Library</h1>
        <p class="muted">This page is generated by Node.js from the stored passage data. The topic and level filters are query-string input.</p>
        <form method="get" action="/dynamic/library">
          <label>Topic
            <select name="topic">
              <option value="">All topics</option>
              ${TOPICS.map((item) => `<option value="${escapeHtml(item)}"${selected(item, topic)}>${escapeHtml(item)}</option>`).join("")}
            </select>
          </label>
          <label>Level
            <select name="level">
              <option value="">All levels</option>
              ${READING_LEVELS.map((item) => `<option value="${item.id}"${selected(item.id, level)}>${escapeHtml(item.name)}</option>`).join("")}
            </select>
          </label>
          <button type="submit">Filter Library</button>
        </form>
      </section>
      <table>
        <thead><tr><th>Title</th><th>Topic</th><th>Reading Level</th><th>Status</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    `));
  }

  if (url.pathname === "/dynamic/progress") {
    const selectedId = Number(url.searchParams.get("student_id")) || (db.students[0] && db.students[0].id);
    const student = db.students.find((item) => item.id === selectedId);
    const progress = student ? progressFor(db, student) : null;
    const body = !student
      ? `<section class="panel"><h1>Student Progress</h1><p>No students have been created yet.</p></section>`
      : `<section class="panel">
          <h1>Student Progress</h1>
          <p class="muted">Choose a student to have Node.js calculate progress from quiz sessions, rewards, and book reports.</p>
          <form method="get" action="/dynamic/progress">
            <label>Student
              <select name="student_id">${studentOptions(db, selectedId)}</select>
            </label>
            <button type="submit">View Progress</button>
          </form>
        </section>
        <section class="grid">
          <div class="item"><strong>Student</strong><br>${escapeHtml(student.name)}</div>
          <div class="item"><strong>Stories Completed</strong><br>${progress.storiesCompleted}</div>
          <div class="item"><strong>Average Quiz Score</strong><br>${progress.quizAverage}%</div>
          <div class="item"><strong>Book Reports</strong><br>${progress.bookReports.length}</div>
          <div class="item"><strong>Strongest Skill</strong><br>${escapeHtml(progress.strongestSkill || "Not enough data yet")}</div>
          <div class="item"><strong>Needs Practice</strong><br>${escapeHtml(progress.needsPractice || "Not enough data yet")}</div>
        </section>`;
    return sendHtml(res, dynamicPage("Student Progress", body));
  }

  if (url.pathname === "/dynamic/quizzes") {
    const selectedId = Number(url.searchParams.get("student_id")) || (db.students[0] && db.students[0].id);
    const student = db.students.find((item) => item.id === selectedId);
    const reviews = student ? quizReviewsFor(db, student.id) : [];
    const rows = reviews.length
      ? reviews.map((review) => `
        <tr>
          <td>${escapeHtml(review.passage ? review.passage.title : "Saved passage")}</td>
          <td>${escapeHtml(review.topic)}</td>
          <td>${escapeHtml(review.score)}%</td>
          <td>${escapeHtml(new Date(review.created_at).toLocaleDateString())}</td>
        </tr>`).join("")
      : `<tr><td colspan="4">No completed quizzes found for this student yet.</td></tr>`;
    const body = !student
      ? `<section class="panel"><h1>Quiz History</h1><p>No students have been created yet.</p></section>`
      : `<section class="panel">
          <h1>Quiz History</h1>
          <p class="muted">This third dynamic page satisfies the extra page option and is populated from saved quiz session data.</p>
          <form method="get" action="/dynamic/quizzes">
            <label>Student
              <select name="student_id">${studentOptions(db, selectedId)}</select>
            </label>
            <button type="submit">View Quizzes</button>
          </form>
        </section>
        <table>
          <thead><tr><th>Passage</th><th>Topic</th><th>Score</th><th>Date</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>`;
    return sendHtml(res, dynamicPage("Quiz History", body));
  }

  send(res, 404, "Dynamic page not found.");
}

async function handleApi(req, res) {
  const db = readDb();
  const url = new URL(req.url, "http://localhost");
  const body = req.method === "GET" ? {} : await parseBody(req);

  if (req.method === "POST" && url.pathname === "/api/parent/signup") {
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const passwordError = parentPasswordError(password);
    if (!name || !email) return sendJson(res, 400, { error: "Name and valid email are required." });
    if (passwordError) return sendJson(res, 400, { error: passwordError });
    if (db.parents.some((parent) => parent.email === email)) return sendJson(res, 409, { error: "That email is already registered." });
    const parent = { id: nextId(db.parents), name, email, password_hash: hashPassword(password), created_at: now() };
    db.parents.push(parent);
    writeDb(db);
    const token = makeSession("parent", parent.id);
    return sendJson(res, 201, { parent: publicParent(parent) }, { "Set-Cookie": `rq_session=${token}; HttpOnly; SameSite=Lax; Path=/` });
  }

  if (req.method === "POST" && url.pathname === "/api/parent/login") {
    const email = String(body.email || "").trim().toLowerCase();
    const parent = db.parents.find((item) => item.email === email);
    if (!parent || !verifyPassword(String(body.password || ""), parent.password_hash)) return sendJson(res, 401, { error: "Invalid parent login." });
    const token = makeSession("parent", parent.id);
    return sendJson(res, 200, { parent: publicParent(parent) }, { "Set-Cookie": `rq_session=${token}; HttpOnly; SameSite=Lax; Path=/` });
  }

  if (req.method === "POST" && url.pathname === "/api/child/login") {
    const username = String(body.username || "").trim().toLowerCase();
    const student = db.students.find((item) => item.username === username);
    if (!student || !verifyPassword(String(body.password || ""), student.password_hash)) return sendJson(res, 401, { error: "Invalid child login." });
    const token = makeSession("child", student.id);
    return sendJson(res, 200, { student: publicStudent(student) }, { "Set-Cookie": `rq_session=${token}; HttpOnly; SameSite=Lax; Path=/` });
  }

  if (req.method === "POST" && url.pathname === "/api/admin/login") {
    const email = String(body.email || "").trim().toLowerCase();
    const admin = db.admins.find((item) => item.email === email);
    if (!admin || !verifyPassword(String(body.password || ""), admin.password_hash)) return sendJson(res, 401, { error: "Invalid admin login." });
    const token = makeSession("admin", admin.id);
    return sendJson(res, 200, { admin: publicParent(admin) }, { "Set-Cookie": `rq_session=${token}; HttpOnly; SameSite=Lax; Path=/` });
  }

  if (req.method === "POST" && url.pathname === "/api/logout") {
    const token = getCookies(req).rq_session;
    if (token) sessions.delete(token);
    return sendJson(res, 200, { ok: true }, { "Set-Cookie": "rq_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0" });
  }

  if (req.method === "GET" && url.pathname === "/api/me") {
    const auth = currentUser(req, db);
    if (!auth) return sendJson(res, 200, { role: null });
    return sendJson(res, 200, {
      role: auth.role,
      user: auth.role === "child" ? publicStudent(auth.user) : publicParent(auth.user)
    });
  }

  if (url.pathname.startsWith("/api/parent")) {
    const auth = requireRole(req, res, db, "parent");
    if (!auth) return;

    if (req.method === "GET" && url.pathname === "/api/parent/dashboard") {
      const children = db.students.filter((student) => student.parent_id === auth.user.id);
      return sendJson(res, 200, { parent: publicParent(auth.user), children: children.map((student) => progressFor(db, student)), readingLevels: READING_LEVELS });
    }

    if (req.method === "GET" && url.pathname.match(/^\/api\/parent\/students\/\d+\/book-reports\/combined$/)) {
      const studentId = Number(url.pathname.split("/")[4]);
      const student = db.students.find((item) => item.id === studentId && item.parent_id === auth.user.id);
      if (!student) return sendJson(res, 404, { error: "Student not found." });
      return sendJson(res, 200, { student: publicStudent(student), combined: combinedChapterReportsFor(db, student.id) });
    }

    if (req.method === "GET" && url.pathname.match(/^\/api\/parent\/students\/\d+\/quizzes$/)) {
      const studentId = Number(url.pathname.split("/")[4]);
      const student = db.students.find((item) => item.id === studentId && item.parent_id === auth.user.id);
      if (!student) return sendJson(res, 404, { error: "Student not found." });
      return sendJson(res, 200, { student: publicStudent(student), quizzes: quizReviewsFor(db, student.id) });
    }

    if (req.method === "POST" && url.pathname === "/api/parent/students") {
      const name = String(body.name || "").trim();
      const username = String(body.username || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (!name || !username || password.length < 4) return sendJson(res, 400, { error: "Child name, unique username, and 4+ character password are required." });
      if (body.password_confirmation !== undefined && password !== String(body.password_confirmation)) return sendJson(res, 400, { error: "Child passwords must match." });
      if (db.students.some((student) => student.username === username)) return sendJson(res, 409, { error: "That child username is already taken." });
      const student = {
        id: nextId(db.students),
        parent_id: auth.user.id,
        name,
        username,
        password_hash: hashPassword(password),
        grade_level: normalizedReadingLevel(body.grade_level, 3),
        reading_level: normalizedReadingLevel(body.reading_level, 2),
        created_at: now()
      };
      db.students.push(student);
      db.parent_controls.push({
        id: nextId(db.parent_controls),
        parent_id: auth.user.id,
        student_id: student.id,
        daily_goal: 1,
        weekly_goal: 5,
        allowed_topics: TOPICS,
        hints_allowed: true,
        auto_level_up_allowed: true,
        created_at: now(),
        updated_at: now()
      });
      writeDb(db);
      return sendJson(res, 201, { student: publicStudent(student) });
    }

    if (req.method === "PATCH" && url.pathname.match(/^\/api\/parent\/students\/\d+\/password$/)) {
      const id = Number(url.pathname.split("/")[4]);
      const student = db.students.find((item) => item.id === id && item.parent_id === auth.user.id);
      if (!student) return sendJson(res, 404, { error: "Student not found." });
      if (String(body.password || "").length < 4) return sendJson(res, 400, { error: "Use a 4+ character password." });
      student.password_hash = hashPassword(String(body.password));
      writeDb(db);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === "DELETE" && url.pathname.match(/^\/api\/parent\/students\/\d+$/)) {
      const id = Number(url.pathname.split("/").pop());
      const student = db.students.find((item) => item.id === id && item.parent_id === auth.user.id);
      if (!student) return sendJson(res, 404, { error: "Student not found." });
      deleteStudentData(db, student.id);
      for (const [token, session] of sessions.entries()) {
        if (session.role === "child" && session.userId === student.id) sessions.delete(token);
      }
      writeDb(db);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === "DELETE" && url.pathname === "/api/parent/account") {
      if (!verifyPassword(String(body.password || ""), auth.user.password_hash)) return sendJson(res, 401, { error: "Parent password is required to delete this account." });
      const childIds = db.students.filter((student) => student.parent_id === auth.user.id).map((student) => student.id);
      childIds.forEach((studentId) => deleteStudentData(db, studentId));
      db.parents = db.parents.filter((parent) => parent.id !== auth.user.id);
      db.rewards = db.rewards.filter((reward) => reward.parent_id !== auth.user.id);
      db.parent_controls = db.parent_controls.filter((controls) => controls.parent_id !== auth.user.id);
      for (const [token, session] of sessions.entries()) {
        if (session.role === "parent" && session.userId === auth.user.id) sessions.delete(token);
        if (session.role === "child" && childIds.includes(session.userId)) sessions.delete(token);
      }
      writeDb(db);
      return sendJson(res, 200, { ok: true }, { "Set-Cookie": "rq_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0" });
    }

    if (req.method === "PATCH" && url.pathname.match(/^\/api\/parent\/controls\/\d+$/)) {
      const studentId = Number(url.pathname.split("/").pop());
      const controls = db.parent_controls.find((item) => item.student_id === studentId && item.parent_id === auth.user.id);
      const controlledStudent = db.students.find((item) => item.id === studentId && item.parent_id === auth.user.id);
      if (!controls) return sendJson(res, 404, { error: "Controls not found." });
      if (!controlledStudent) return sendJson(res, 404, { error: "Student not found." });
      Object.assign(controls, {
        daily_goal: Number(body.daily_goal ?? controls.daily_goal),
        weekly_goal: Number(body.weekly_goal ?? controls.weekly_goal),
        allowed_topics: Array.isArray(body.allowed_topics) ? body.allowed_topics.filter((topic) => TOPICS.includes(topic)) : controls.allowed_topics,
        hints_allowed: Boolean(body.hints_allowed),
        auto_level_up_allowed: Boolean(body.auto_level_up_allowed),
        updated_at: now()
      });
      if (body.reading_level !== undefined) controlledStudent.reading_level = normalizedReadingLevel(body.reading_level, controlledStudent.reading_level);
      writeDb(db);
      return sendJson(res, 200, { controls });
    }

    if (req.method === "POST" && url.pathname === "/api/parent/rewards") {
      const student = db.students.find((item) => item.id === Number(body.student_id) && item.parent_id === auth.user.id);
      if (!student) return sendJson(res, 404, { error: "Student not found." });
      const reward = {
        id: nextId(db.rewards),
        parent_id: auth.user.id,
        student_id: student.id,
        reward_name: String(body.reward_name || "").trim(),
        goal_type: String(body.goal_type || "Stories completed"),
        goal_amount: Number(body.goal_amount || 10),
        source: "parent",
        goal_started_at: now(),
        due_date: body.due_date ? String(body.due_date) : "",
        status: "Active",
        created_at: now()
      };
      if (!reward.reward_name) return sendJson(res, 400, { error: "Reward name is required." });
      db.rewards.push(reward);
      evaluateRewards(db, student);
      writeDb(db);
      return sendJson(res, 201, { reward });
    }

    if (req.method === "PATCH" && url.pathname.match(/^\/api\/parent\/rewards\/\d+$/)) {
      const id = Number(url.pathname.split("/").pop());
      const reward = db.rewards.find((item) => item.id === id && item.parent_id === auth.user.id);
      if (!reward) return sendJson(res, 404, { error: "Reward not found." });
      const student = db.students.find((item) => item.id === reward.student_id && item.parent_id === auth.user.id);
      if (!student) return sendJson(res, 404, { error: "Student not found." });
      reward.reward_name = String(body.reward_name ?? reward.reward_name).trim();
      reward.goal_type = String(body.goal_type ?? reward.goal_type);
      reward.goal_amount = Number(body.goal_amount ?? reward.goal_amount);
      reward.due_date = body.due_date !== undefined ? String(body.due_date || "") : (reward.due_date || "");
      if (!reward.goal_started_at) reward.goal_started_at = now();
      reward.status = "Active";
      if (!reward.reward_name) return sendJson(res, 400, { error: "Reward name is required." });
      if (!Number.isFinite(reward.goal_amount) || reward.goal_amount < 1) return sendJson(res, 400, { error: "Goal amount must be 1 or more." });
      db.earned_rewards = db.earned_rewards.filter((item) => item.reward_id !== reward.id);
      evaluateRewards(db, student);
      writeDb(db);
      return sendJson(res, 200, { reward });
    }

    if (req.method === "DELETE" && url.pathname.match(/^\/api\/parent\/rewards\/\d+$/)) {
      const id = Number(url.pathname.split("/").pop());
      const reward = db.rewards.find((item) => item.id === id && item.parent_id === auth.user.id);
      if (!reward) return sendJson(res, 404, { error: "Reward not found." });
      if (reward.source === "child_request") return sendJson(res, 403, { error: "Child-requested goals can be changed, but not removed." });
      db.rewards = db.rewards.filter((item) => item.id !== reward.id);
      db.earned_rewards = db.earned_rewards.filter((item) => item.reward_id !== reward.id);
      writeDb(db);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === "PATCH" && url.pathname.match(/^\/api\/parent\/earned-rewards\/\d+$/)) {
      const id = Number(url.pathname.split("/").pop());
      const earned = db.earned_rewards.find((item) => item.id === id);
      const reward = earned && db.rewards.find((item) => item.id === earned.reward_id && item.parent_id === auth.user.id);
      if (!earned || !reward) return sendJson(res, 404, { error: "Reward not found." });
      earned.status = String(body.status || earned.status);
      if (earned.status === "Approved") earned.approved_at = now();
      if (["Given", "Awarded"].includes(earned.status)) {
        earned.given_at = now();
        reward.status = "Awarded";
      }
      writeDb(db);
      return sendJson(res, 200, { earned });
    }
  }

  if (url.pathname.startsWith("/api/child")) {
    const auth = requireRole(req, res, db, "child");
    if (!auth) return;
    const student = auth.user;

    if (req.method === "GET" && url.pathname === "/api/child/dashboard") {
      return sendJson(res, 200, {
        progress: progressFor(db, student),
        controls: db.parent_controls.find((item) => item.student_id === student.id),
        gameLevels: [],
        topics: TOPICS,
        readingLevels: READING_LEVELS,
        rewards: db.earned_rewards
          .filter((item) => item.student_id === student.id)
          .map((item) => ({ ...item, reward: db.rewards.find((reward) => reward.id === item.reward_id) }))
      });
    }

    if (req.method === "POST" && url.pathname === "/api/child/placement") {
      const score = Number(body.score || 0);
      const recommended = score >= 90 ? 12 : score >= 80 ? 10 : score >= 70 ? 8 : score >= 60 ? 6 : score >= 45 ? 3 : 1;
      student.reading_level = recommended;
      writeDb(db);
      return sendJson(res, 200, { recommended });
    }

    if (req.method === "POST" && url.pathname === "/api/child/rewards/request") {
      const dueDate = String(body.due_date || "").trim();
      if (!String(body.reward_name || "").trim()) return sendJson(res, 400, { error: "Reward name is required." });
      if (!dueDate || new Date(dueDate).getTime() <= Date.now()) return sendJson(res, 400, { error: "Choose a future date for your goal." });
      const reward = {
        id: nextId(db.rewards),
        parent_id: student.parent_id,
        student_id: student.id,
        reward_name: String(body.reward_name || "").trim(),
        goal_type: String(body.goal_type || "Stories completed"),
        goal_amount: Number(body.goal_amount || 10),
        source: "child_request",
        goal_started_at: now(),
        due_date: dueDate,
        status: "Requested",
        created_at: now()
      };
      db.rewards.push(reward);
      writeDb(db);
      return sendJson(res, 201, { reward });
    }

    if (req.method === "POST" && url.pathname === "/api/child/generate") {
      const topic = normalizeTopic(body.topic);
      const readingLevel = normalizedReadingLevel(body.reading_level || student.reading_level, 1);
      const controls = db.parent_controls.find((item) => item.student_id === student.id);
      if (!topic || (controls && !controls.allowed_topics.includes(topic))) return sendJson(res, 400, { error: "That topic is not available for this account." });
      const recentTitles = db.passages
        .filter((item) => item.topic === topic && item.reading_level === readingLevel)
        .map((item) => item.title);
      let generated;
      try {
        generated = await generatePassage(topic, readingLevel, recentTitles);
      } catch (error) {
        generated = fallbackPassage(topic, readingLevel);
      }
      const passage = {
        id: nextId(db.passages),
        title: generated.title,
        topic,
        reading_level: readingLevel,
        passage_text: generated.passageText,
        questions_json: generated.questions,
        approval_status: process.env.OPENAI_API_KEY ? "Pending review" : "Approved",
        created_at: now()
      };
      db.passages.push(passage);
      const passageId = passage.id;
      writeDb(db);
      return sendJson(res, 200, { ...generated, id: passageId, questions: generated.questions.map(({ answerIndex, ...q }) => q) });
    }

    if (req.method === "POST" && url.pathname === "/api/child/book-chapter") {
      const readingLevel = normalizedReadingLevel(body.reading_level || student.reading_level, 1);
      const bookTitle = String(body.book_title || "").trim();
      const chapter = String(body.chapter || "").trim();
      const chapterNotes = String(body.chapter_notes || "").trim();
      if (!bookTitle || !chapter) return sendJson(res, 400, { error: "Book title and chapter are required." });
      let generated;
      try {
        generated = await generateBookChapterQuiz(bookTitle, chapter, readingLevel, chapterNotes);
      } catch (error) {
        if (process.env.OPENAI_API_KEY && !chapterNotes) {
          return sendJson(res, 502, { error: `OpenAI could not create a chapter-specific quiz: ${error.message}` });
        }
        try {
          generated = fallbackBookChapterQuiz(bookTitle, chapter, readingLevel, chapterNotes);
        } catch (fallbackError) {
          return sendJson(res, 400, { error: fallbackError.message });
        }
      }
      const passage = {
        id: nextId(db.passages),
        title: generated.title,
        topic: "Book",
        reading_level: readingLevel,
        passage_text: generated.passageText,
        questions_json: generated.questions,
        approval_status: process.env.OPENAI_API_KEY ? "Pending review" : "Approved",
        source_type: "book_chapter",
        book_title: bookTitle,
        chapter,
        chapter_notes: chapterNotes,
        created_at: now()
      };
      db.passages.push(passage);
      writeDb(db);
      return sendJson(res, 200, { ...generated, id: passage.id, questions: generated.questions.map(({ answerIndex, ...q }) => q) });
    }

    if (req.method === "GET" && url.pathname === "/api/child/book-reports") {
      const reports = db.book_reports
        .filter((report) => report.student_id === student.id)
        .map(normalizedBookReport)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      return sendJson(res, 200, { reports, combined: combinedChapterReportsFor(db, student.id) });
    }

    if (req.method === "GET" && url.pathname === "/api/child/book-reports/combined") {
      return sendJson(res, 200, { combined: combinedChapterReportsFor(db, student.id) });
    }

    if (req.method === "POST" && url.pathname === "/api/child/book-reports") {
      const bookTitle = String(body.book_title || "").trim();
      const author = String(body.author || "").trim();
      const reportText = String(body.report_text || "").trim();
      const readingLevel = normalizedReadingLevel(body.reading_level || student.reading_level, 1);
      const reportScope = body.report_scope === "chapter" ? "chapter" : "whole_book";
      const chapter = String(body.chapter || "").trim();
      if (!bookTitle) return sendJson(res, 400, { error: "Book title is required." });
      if (reportScope === "chapter" && !chapter) return sendJson(res, 400, { error: "Chapter is required for a chapter report." });
      let accuracy = null;
      if (reportText.length >= 120) {
        try {
          accuracy = await checkBookReportAccuracy(bookTitle, author, reportText, readingLevel, reportScope, chapter);
        } catch (error) {
          accuracy = fallbackBookReportCheck(bookTitle, author, reportText, reportScope);
          accuracy.status = `Local check used because OpenAI was unavailable: ${error.message}`;
        }
      }
      const report = {
        id: nextId(db.book_reports),
        student_id: student.id,
        parent_id: student.parent_id,
        book_title: bookTitle,
        author,
        report_scope: reportScope,
        chapter,
        reading_level: readingLevel,
        report_text: reportText,
        accuracy,
        created_at: now(),
        updated_at: now()
      };
      db.book_reports.push(report);
      evaluateRewards(db, student);
      writeDb(db);
      return sendJson(res, 201, { report });
    }

    if (req.method === "PATCH" && url.pathname.match(/^\/api\/child\/book-reports\/\d+$/)) {
      const id = Number(url.pathname.split("/").pop());
      const report = db.book_reports.find((item) => item.id === id && item.student_id === student.id);
      if (!report) return sendJson(res, 404, { error: "Book report not found." });
      const bookTitle = String(body.book_title ?? report.book_title).trim();
      const author = String(body.author ?? report.author ?? "").trim();
      const reportText = String(body.report_text ?? report.report_text ?? "").trim();
      const readingLevel = normalizedReadingLevel(body.reading_level || report.reading_level || student.reading_level, 1);
      const reportScope = body.report_scope === "chapter" ? "chapter" : "whole_book";
      const chapter = String(body.chapter ?? report.chapter ?? "").trim();
      if (!bookTitle) return sendJson(res, 400, { error: "Book title is required." });
      if (reportScope === "chapter" && !chapter) return sendJson(res, 400, { error: "Chapter is required for a chapter report." });
      let accuracy = null;
      if (reportText.length >= 120) {
        try {
          accuracy = await checkBookReportAccuracy(bookTitle, author, reportText, readingLevel, reportScope, chapter);
        } catch (error) {
          accuracy = fallbackBookReportCheck(bookTitle, author, reportText, reportScope);
          accuracy.status = `Local check used because OpenAI was unavailable: ${error.message}`;
        }
      }
      Object.assign(report, {
        book_title: bookTitle,
        author,
        report_scope: reportScope,
        chapter,
        reading_level: readingLevel,
        report_text: reportText,
        accuracy,
        updated_at: now()
      });
      evaluateRewards(db, student);
      writeDb(db);
      return sendJson(res, 200, { report });
    }

    if (req.method === "GET" && url.pathname === "/api/child/quiz-attempts") {
      const attempts = db.quiz_attempts
        .filter((attempt) => attempt.student_id === student.id && attempt.status === "draft")
        .map((attempt) => ({ ...attempt, passage: db.passages.find((passage) => passage.id === attempt.passage_id) }))
        .sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));
      return sendJson(res, 200, { attempts });
    }

    if (req.method === "GET" && url.pathname.match(/^\/api\/child\/quiz-attempts\/\d+$/)) {
      const id = Number(url.pathname.split("/").pop());
      const attempt = db.quiz_attempts.find((item) => item.id === id && item.student_id === student.id && item.status === "draft");
      if (!attempt) return sendJson(res, 404, { error: "Saved quiz not found." });
      const passage = db.passages.find((item) => item.id === attempt.passage_id);
      if (!passage) return sendJson(res, 404, { error: "Saved quiz passage not found." });
      return sendJson(res, 200, {
        attempt,
        passage: {
          id: passage.id,
          title: passage.title,
          topic: passage.topic,
          readingLevel: passage.reading_level,
          passageText: passage.passage_text,
          questions: passage.questions_json.map(({ answerIndex, ...q }) => q)
        }
      });
    }

    if (req.method === "POST" && url.pathname === "/api/child/quiz-attempts") {
      const passage = db.passages.find((item) => item.id === Number(body.passage_id));
      if (!passage) return sendJson(res, 404, { error: "Passage not found." });
      const existing = db.quiz_attempts.find((item) => item.student_id === student.id && item.passage_id === passage.id && item.status === "draft");
      const payload = {
        student_id: student.id,
        passage_id: passage.id,
        reading_level: normalizedReadingLevel(body.reading_level || passage.reading_level, passage.reading_level),
        answers: Array.isArray(body.answers) ? body.answers : [],
        attempts: Array.isArray(body.attempts) ? body.attempts : [],
        status: "draft",
        updated_at: now()
      };
      let attempt;
      if (existing) {
        Object.assign(existing, payload);
        attempt = existing;
      } else {
        attempt = { id: nextId(db.quiz_attempts), ...payload, created_at: now() };
        db.quiz_attempts.push(attempt);
      }
      writeDb(db);
      return sendJson(res, 200, { attempt });
    }

    if (req.method === "POST" && url.pathname === "/api/child/submit-quiz") {
      const passage = db.passages.find((item) => item.id === Number(body.passage_id));
      if (!passage) return sendJson(res, 404, { error: "Passage not found." });
      const answers = Array.isArray(body.answers) ? body.answers : [];
      const attempts = Array.isArray(body.attempts) ? body.attempts : [];
      const attemptId = Number(body.attempt_id || 0);
      const questions = passage.questions_json;
      let correct = 0;
      let earnedPoints = 0;
      const scorableQuestions = questions.filter((question) => question.type !== "open_ended" && Number.isInteger(Number(question.answerIndex)));
      const openResponses = [];
      const skillResults = [];
      for (let index = 0; index < questions.length; index += 1) {
        const question = questions[index];
        if (question.type === "open_ended") {
          continue;
        }
        const isCorrect = Number(answers[index]) === Number(question.answerIndex);
        if (isCorrect) {
          correct += 1;
          earnedPoints += 1;
        }
        skillResults.push({ type: question.type, correct: isCorrect, accuracy: isCorrect ? 100 : 0, credit: isCorrect ? 1 : 0 });
      }
      const totalPointQuestions = scorableQuestions.length;
      const score = totalPointQuestions ? Math.round((earnedPoints / totalPointQuestions) * 100) : 0;
      student.reading_level = normalizedReadingLevel(body.reading_level || student.reading_level, student.reading_level);
      const session = {
        id: nextId(db.reading_sessions),
        student_id: student.id,
        passage_id: passage.id,
        topic: passage.topic,
        reading_level: passage.reading_level,
        score,
        total_questions: totalPointQuestions,
        scorable_questions: scorableQuestions.length,
        earned_points: Math.round(earnedPoints * 100) / 100,
        skill_results: skillResults,
        answers,
        attempts,
        open_responses: openResponses,
        created_at: now()
      };
      db.reading_sessions.push(session);
      db.quiz_attempts = db.quiz_attempts.filter((attempt) => {
        if (attempt.id === attemptId && attempt.student_id === student.id) return false;
        if (attempt.student_id === student.id && attempt.passage_id === passage.id && attempt.status === "draft") return false;
        return true;
      });
      evaluateRewards(db, student);
      writeDb(db);
      return sendJson(res, 200, {
        session,
        correct,
        earnedPoints: Math.round(earnedPoints * 100) / 100,
        score,
        explanations: questions
          .filter((q) => q.type !== "open_ended")
          .map((q) => ({ question: q.question, answerIndex: q.answerIndex, explanation: q.explanation, type: q.type })),
        progress: progressFor(db, student)
      });
    }
  }

  if (url.pathname.startsWith("/api/admin")) {
    const auth = requireRole(req, res, db, "admin");
    if (!auth) return;
    if (req.method === "GET" && url.pathname === "/api/admin/dashboard") {
      return sendJson(res, 200, {
        users: { parents: db.parents.length, students: db.students.length },
        passages: db.passages,
        topics: db.topics,
        readingLevels: READING_LEVELS,
        usage: {
          sessions: db.reading_sessions.length,
          averageScore: db.reading_sessions.length
            ? Math.round(db.reading_sessions.reduce((sum, item) => sum + item.score, 0) / db.reading_sessions.length)
            : 0
        }
      });
    }
    if (req.method === "PATCH" && url.pathname.match(/^\/api\/admin\/passages\/\d+$/)) {
      const passage = db.passages.find((item) => item.id === Number(url.pathname.split("/").pop()));
      if (!passage) return sendJson(res, 404, { error: "Passage not found." });
      passage.approval_status = String(body.approval_status || passage.approval_status);
      writeDb(db);
      return sendJson(res, 200, { passage });
    }
  }

  sendJson(res, 404, { error: "Route not found." });
}

const server = http.createServer((req, res) => {
  if (req.url.startsWith("/api/")) {
    handleApi(req, res).catch((error) => {
      console.error(error);
      sendJson(res, 500, { error: error.message || "Something went wrong." });
    });
  } else if (req.url.startsWith("/dynamic")) {
    routeDynamic(req, res);
  } else {
    routeStatic(req, res);
  }
});

readDb();
server.listen(PORT, HOST, () => {
  console.log(`ReadQuest running at http://${HOST}:${PORT}`);
});
