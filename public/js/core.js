// ReadQuest core bundle.
const app = document.querySelector("#app");

const state = {
  me: null,
  dashboard: null,
  selectedLevel: 2,
  selectedTopic: "Space",
  questMode: "topic",
  passage: null,
  bookReports: [],
  combinedReports: [],
  parentCombinedReports: [],
  quizDrafts: [],
  answers: [],
  attempts: [],
  results: null,
  activeSentence: 0,
  readSlow: false
};

const topicIcons = {
  Animals: "Paw",
  Space: "Rocket",
  Sports: "Ball",
  Science: "Flask",
  History: "Scroll",
  Adventure: "Map",
  Nature: "Leaf",
  Mystery: "Key"
};

const parentPasswordRequirements = [
  "At least 8 characters",
  "1 capital letter",
  "1 lowercase letter",
  "1 number",
  "1 special character"
];

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function jsString(value) {
  return JSON.stringify(String(value ?? ""));
}

function readingLevelOptions(selected = 2) {
  const levels = state.dashboard?.readingLevels || state.dashboard?.reading_levels || [
    { id: 1, name: "Level 1", grades: "Grade 1" },
    { id: 2, name: "Level 2", grades: "Grade 2" },
    { id: 3, name: "Level 3", grades: "Grade 3" },
    { id: 4, name: "Level 4", grades: "Grade 4" },
    { id: 5, name: "Level 5", grades: "Grade 5" },
    { id: 6, name: "Level 6", grades: "Grade 6" },
    { id: 7, name: "Level 7", grades: "Grade 7" },
    { id: 8, name: "Level 8", grades: "Grade 8" },
    { id: 9, name: "Level 9", grades: "Grade 9" },
    { id: 10, name: "Level 10", grades: "Grade 10" },
    { id: 11, name: "Level 11", grades: "Grade 11" },
    { id: 12, name: "Level 12", grades: "Grade 12" }
  ];
  return levels.map((level) => {
    const id = Number(level.id);
    const label = `${level.name || `Level ${id}`}: ${level.grades || `Grade ${id}`}`;
    return `<option value="${id}" ${id === Number(selected) ? "selected" : ""}>${escapeHtml(label)}</option>`;
  }).join("");
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

function setView(html) {
  renderTopbar();
  const target = document.querySelector("#page") || document.querySelector(".page") || app;
  target.innerHTML = html;
}

function showConfirmDialog({ title, message, confirmText = "Yes, remove", cancelText = "No", onConfirm }) {
  const root = document.querySelector("#modalRoot") || document.body;
  root.innerHTML = `
    <div class="modal-backdrop">
      <section class="modal" role="dialog" aria-modal="true">
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(message)}</p>
        <div class="actions">
          <button class="danger" id="modalConfirm" type="button">${escapeHtml(confirmText)}</button>
          <button class="ghost" id="modalCancel" type="button">${escapeHtml(cancelText)}</button>
        </div>
      </section>
    </div>
  `;
  document.querySelector("#modalCancel").onclick = closeDialog;
  document.querySelector("#modalConfirm").onclick = async () => {
    await onConfirm();
    closeDialog();
  };
}

function closeDialog() {
  const root = document.querySelector("#modalRoot");
  if (root) root.innerHTML = "";
}

function topbar() {
  const role = state.me?.role;
  const nav = role === "parent"
    ? [
      ["Parent Dashboard", "parentDashboard"],
      ["Create Child", "createChild"],
      ["Progress", "progressReport"]
    ]
    : role === "child"
      ? [
        ["Child Dashboard", "childDashboard"],
        ["Read", "chooseLevel"],
        ["Book Quiz", "bookChapter"],
        ["Book Report", "bookReport"]
      ]
      : role === "admin"
        ? [["Admin Dashboard", "adminDashboard"]]
        : [
          ["Parent Login", "parentLogin"],
          ["Child Login", "childLogin"],
          ["Parent Signup", "parentSignup"]
        ];

  return `
    <header class="topbar">
      <button class="brand" onclick="go('home')" aria-label="ReadQuest home">
        <span class="mark">RQ</span><span>ReadQuest</span>
      </button>
      <nav class="nav">
        ${nav.map(([label, route]) => `<button onclick="go('${route}')">${label}</button>`).join("")}
        ${role ? `<button onclick="logout()">Log out</button>` : `<button onclick="go('adminLogin')">Admin</button>`}
      </nav>
    </header>
  `;
}

function renderTopbar() {
  const existing = document.querySelector("#topbarMount") || document.querySelector(".topbar");
  if (existing) existing.outerHTML = topbar();
}

async function boot() {
  state.me = await api("/api/me");
  renderTopbar();
  const requestedRoute = document.body.dataset.route;
  const publicRoutes = new Set(["home", "parentSignup", "parentLogin", "childLogin", "adminLogin"]);
  if (requestedRoute && (state.me.role || publicRoutes.has(requestedRoute))) return go(requestedRoute);
  if (state.me.role === "parent") return go("parentDashboard");
  if (state.me.role === "child") return go("childDashboard");
  if (state.me.role === "admin") return go("adminDashboard");
  go("home");
}

function go(route) {
  const pageRoutes = {
    home: "/home.html",
    parentSignup: "/parent-signup.html",
    parentLogin: "/parent-login.html",
    childLogin: "/child-login.html",
    adminLogin: "/admin-login.html",
    parentDashboard: "/parent-dashboard.html",
    createChild: "/create-child.html",
    progressReport: "/parent-progress-report.html",
    parentRewards: "/parent-rewards.html",
    childDashboard: "/child-dashboard.html",
    chooseLevel: "/choose-reading-level.html",
    bookChapter: "/book-chapter.html",
    bookReport: "/book-report.html",
    badges: "/badges.html",
    childRewards: "/rewards.html",
    adminDashboard: "/admin-dashboard.html"
  };
  if (pageRoutes[route] && document.body.dataset.route !== route) {
    window.location.href = pageRoutes[route];
    return;
  }
  const routes = {
    home,
    parentSignup,
    parentLogin,
    childLogin,
    adminLogin,
    parentDashboard,
    parentBookReports,
    createChild,
    updatePassword,
    progressReport,
    parentRewards,
    childDashboard,
    chooseLevel,
    chooseTopic,
    bookChapter,
    bookReport,
    createBookReport,
    readingPassage,
    quiz,
    results,
    badges,
    childRewards,
    adminDashboard
  };
  routes[route]();
}
