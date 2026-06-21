/* =========================================================================
   CollegePath AI — app logic
   =========================================================================
   Maps to the MVP Feature Outline:
     1. Situation Intake        -> #screen-1 form
     2. Context Extraction      -> interpretSituation() / extractedContext
     3. Recommendation Engine   -> interpretSituation() / pathways
     4. AI Explanation Layer    -> renderPathways() (why it may help / why suggested / confidence)
     5. Required Documents      -> renderDocuments()
     6. Action Plan             -> renderActionPlan()
     7. Confidence Indicators   -> confidence badges on each pathway
     8. Responsible AI Disclaimer -> persistent banner + "may qualify" language

   Out of scope per the PDF: auth, accounts, database, file uploads, payment,
   mobile app, ML training, vector DBs, fine-tuning. Nothing here persists
   data or trains anything — it's a single-session, client-side flow that
   calls one stubbed AI interpretation endpoint and one stubbed scholarship
   endpoint, both documented below and in README.md.
   ========================================================================= */

(function () {
  "use strict";

  /* ----------------------------------------------------------------------
   * State list
   * -------------------------------------------------------------------- */
  const STATES = [
    "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN",
    "IA","KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV",
    "NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN",
    "TX","UT","VT","VA","WA","WV","WI","WY","DC"
  ];

  function populateStates() {
    const sel = document.getElementById("state");
    sel.innerHTML = '<option value="">Select state</option>' +
      STATES.map(s => `<option value="${s}">${s}</option>`).join("");
  }

  /* ----------------------------------------------------------------------
   * Screen navigation
   * -------------------------------------------------------------------- */
  function goToScreen(n) {
    document.querySelectorAll(".screen").forEach(s => s.classList.remove("is-active"));
    document.getElementById(`screen-${n}`).classList.add("is-active");

    document.querySelectorAll(".rail-step").forEach(step => {
      const stepN = Number(step.dataset.step);
      step.classList.toggle("is-active", stepN === n);
      step.classList.toggle("is-done", stepN < n);
    });

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str ?? "";
    return div.innerHTML;
  }

  /* ----------------------------------------------------------------------
   * AI INTERPRETATION API CONTRACT (for backend teammate)
   * ------------------------------------------------------------------
   * Endpoint: POST /api/interpret
   *
   * Request body (JSON):
   *   {
   *     "narrative": "string",       // free-text situation description
   *     "householdIncome": number,
   *     "familySize": number,
   *     "state": "string",           // 2-letter USPS code
   *     "gpa": number | null,
   *     "firstGen": "yes" | "no" | "unsure"
   *   }
   *
   * Expected response: 200 OK
   *   {
   *     "extractedContext": [
   *       { "label": "string" }      // e.g. "Income change detected", "First-generation"
   *     ],
   *     "pathways": [
   *       {
   *         "id": "string",
   *         "name": "string",                       // e.g. "Professional Judgment Appeal"
   *         "confidence": "high" | "medium" | "low",
   *         "whyItMayHelp": "string",
   *         "whySuggested": "string",
   *         "eligibilityNote": "string"              // MUST use "may qualify" framing, never "you qualify"
   *       }
   *     ],
   *     "requiredDocuments": [
   *       { "name": "string", "note": "string" }
   *     ],
   *     "actionSteps": [
   *       { "title": "string", "detail": "string" }
   *     ]
   *   }
   *
   * IMPORTANT — Responsible AI requirement from the spec:
   *   All eligibility-related copy returned by this endpoint must say
   *   "may qualify," never "you qualify." The frontend does not rewrite
   *   or sanitize this copy, so the backend/prompt is responsible for
   *   enforcing it.
   *
   * Until this endpoint exists, interpretSituation() below catches the
   * network error and falls back to local rule-based keyword matching
   * (see mockInterpret()) so the UI is fully demoable on its own.
   * -------------------------------------------------------------------- */
  async function interpretSituation(payload) {
    try {
      const res = await fetch("/api/interpret", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(`Interpret API returned ${res.status}`);
      const data = await res.json();
      return { source: "live", ...data };
    } catch (err) {
      console.warn("[interpret] Live API not available yet, using rule-based mock.", err.message);
      return { source: "mock", ...mockInterpret(payload) };
    }
  }

  /* ----------------------------------------------------------------------
   * MOCK interpretation — simple keyword/rule matching, NOT machine
   * learning, and NOT a replacement for the real AI Architecture this
   * project's submission describes. This exists purely so the frontend
   * is demoable before the backend endpoint is wired up.
   * -------------------------------------------------------------------- */
  function mockInterpret(payload) {
    const text = (payload.narrative || "").toLowerCase();
    const context = [];
    const pathways = [];

    const mentionsJobLoss = /lost (his |her |their |my )?job|laid off|unemployed|fired/.test(text);
    const mentionsIncomeChange = mentionsJobLoss || /income (changed|dropped|decreased)|pay cut|reduced hours/.test(text);
    const mentionsAfford = /afford|can't pay|too expensive|cost too much|worried about (the )?cost/.test(text);
    const mentionsGuardian = /grandmother|grandparent|guardian|don't live with my parents|aunt|uncle/.test(text);
    const mentionsEmergency = /emergency|eviction|homeless|can't pay rent|urgent/.test(text);

    if (mentionsIncomeChange) context.push({ label: "Income change detected" });
    if (mentionsJobLoss) context.push({ label: "Parent job loss mentioned" });
    if (mentionsAfford) context.push({ label: "Financial stress about cost" });
    if (mentionsGuardian) context.push({ label: "Possible dependency/guardian situation" });
    if (payload.firstGen === "yes") context.push({ label: "First-generation student" });
    if (payload.state) context.push({ label: `${payload.state} residency` });
    if (payload.gpa && payload.gpa >= 3.5) context.push({ label: "Strong GPA — merit indicator" });
    if (context.length === 0) context.push({ label: "General financial aid guidance" });

    // Income-based federal aid signal (rough heuristic, not the real Pell formula)
    const perCapitaIncome = payload.householdIncome / Math.max(1, payload.familySize);
    const lowIncomeSignal = perCapitaIncome < 15000;

    if (mentionsIncomeChange) {
      pathways.push({
        id: "pj-appeal",
        name: "Professional Judgment Appeal",
        confidence: "high",
        whyItMayHelp: "Financial aid offices can adjust your aid package when your family's financial circumstances change significantly after you filed the FAFSA.",
        whySuggested: "You mentioned a change in income or job loss after filing — this is exactly the kind of circumstance schools consider for an appeal.",
        eligibilityNote: "You may qualify to request a review — the financial aid office makes the final call."
      });
    }

    if (lowIncomeSignal || mentionsAfford) {
      pathways.push({
        id: "pell-grant",
        name: "Federal Pell Grant",
        confidence: lowIncomeSignal ? "high" : "medium",
        whyItMayHelp: "The Pell Grant is need-based federal aid that doesn't need to be repaid, and can significantly reduce what you owe out of pocket.",
        whySuggested: "Based on the household income and family size you shared, you're in a range where Pell eligibility is common.",
        eligibilityNote: "You may qualify based on your FAFSA-calculated Student Aid Index — the Department of Education determines the final amount."
      });
    }

    if (payload.state === "TX") {
      pathways.push({
        id: "texas-grant",
        name: "TEXAS Grant",
        confidence: lowIncomeSignal ? "high" : "medium",
        whyItMayHelp: "The TEXAS Grant covers tuition and fees for eligible students attending Texas public colleges, on top of federal aid.",
        whySuggested: "You listed Texas as your state of residence, and this grant is specific to Texas residents with financial need.",
        eligibilityNote: "You may qualify if you meet income and enrollment requirements — your school's aid office confirms final eligibility."
      });
    }

    if (mentionsGuardian) {
      pathways.push({
        id: "dependency-override",
        name: "Dependency Override Information",
        confidence: "medium",
        whyItMayHelp: "If you don't live with a parent and they aren't supporting you, a dependency override can change how your aid is calculated — often increasing eligibility.",
        whySuggested: "You mentioned living with a guardian other than a parent, which is one of the situations schools review for a dependency override.",
        eligibilityNote: "You may qualify for a review — this requires documentation and a financial aid office decision, not an automatic change."
      });
    }

    if (mentionsEmergency) {
      pathways.push({
        id: "emergency-aid",
        name: "Emergency Aid",
        confidence: "medium",
        whyItMayHelp: "Many schools have emergency funds for students facing an urgent, unexpected financial crisis that threatens their ability to stay enrolled.",
        whySuggested: "What you described sounds urgent — emergency aid exists specifically for situations like this.",
        eligibilityNote: "You may qualify — contact your school's financial aid or dean of students office directly, since funds are limited and offices manage applications themselves."
      });
    }

    if (payload.gpa && payload.gpa >= 3.5) {
      pathways.push({
        id: "merit-scholarships",
        name: "Merit Scholarships",
        confidence: "medium",
        whyItMayHelp: "Merit scholarships are awarded based on academic performance and don't depend on financial need, so they can stack with need-based aid.",
        whySuggested: "Your GPA is in a range that's competitive for many merit-based scholarship programs.",
        eligibilityNote: "You may qualify — each scholarship sets its own criteria and selection process."
      });
      pathways.push({
        id: "dept-scholarships",
        name: "Department Scholarships",
        confidence: "low",
        whyItMayHelp: "Academic departments often have smaller, less competitive scholarships specific to a major or program.",
        whySuggested: "Strong academics make these worth checking, though they vary a lot by school and department.",
        eligibilityNote: "You may qualify — check directly with the academic department at your school."
      });
    }

    // Always include Work Study as a general-purpose pathway if nothing else strongly matched
    if (pathways.length === 0 || mentionsAfford) {
      pathways.push({
        id: "work-study",
        name: "Work Study",
        confidence: pathways.length === 0 ? "medium" : "low",
        whyItMayHelp: "Federal Work-Study provides part-time campus jobs that help cover costs without adding debt.",
        whySuggested: "This is a general option worth exploring alongside whatever else applies to your situation.",
        eligibilityNote: "You may qualify based on your FAFSA results and your school's available work-study funding."
      });
    }

    const requiredDocuments = buildDocumentList(pathways);
    const actionSteps = buildActionSteps(pathways);

    return { extractedContext: context, pathways, requiredDocuments, actionSteps };
  }

  function buildDocumentList(pathways) {
    const docs = [
      { name: "FAFSA Submission Summary", note: "Confirms what you originally reported." }
    ];
    const ids = pathways.map(p => p.id);

    if (ids.includes("pj-appeal") || ids.includes("dependency-override")) {
      docs.push({ name: "Tax returns", note: "Most recent year, for you and/or your parents." });
      docs.push({ name: "Pay stubs", note: "Recent pay stubs showing current (or former) income." });
    }
    if (ids.includes("pj-appeal")) {
      docs.push({ name: "Termination or layoff letter", note: "Documentation of the job loss or income change, if available." });
    }
    if (ids.includes("emergency-aid")) {
      docs.push({ name: "Proof of the emergency", note: "Eviction notice, utility shutoff notice, or similar documentation, if you have it." });
    }
    if (ids.includes("dependency-override")) {
      docs.push({ name: "Written explanation of your living situation", note: "A short statement describing why you don't live with or receive support from a parent." });
    }
    return docs;
  }

  function buildActionSteps(pathways) {
    const ids = pathways.map(p => p.id);
    const steps = [];

    if (ids.includes("pj-appeal")) {
      steps.push({ title: "Contact your financial aid office", detail: "Call or email and ask specifically about a Professional Judgment review." });
      steps.push({ title: "Explain your changed circumstances", detail: "Briefly describe what changed and when, in writing if possible." });
      steps.push({ title: "Prepare supporting documentation", detail: "Gather the documents listed in the previous step." });
      steps.push({ title: "Submit your appeal paperwork", detail: "Follow your school's specific appeal process and deadlines." });
    } else {
      steps.push({ title: "Contact your financial aid office", detail: "Ask which of the pathways above apply to your specific school." });
      steps.push({ title: "Gather your documents", detail: "Have the items from the previous step ready before you reach out." });
    }

    if (ids.includes("emergency-aid")) {
      steps.push({ title: "Ask about emergency aid directly", detail: "Emergency funds are often first-come, first-served — don't wait to ask." });
    }
    if (ids.includes("merit-scholarships") || ids.includes("dept-scholarships")) {
      steps.push({ title: "Check scholarship deadlines", detail: "Merit and department scholarships often have earlier deadlines than need-based aid." });
    }

    steps.push({ title: "Follow up in writing", detail: "Keep a written record of who you spoke with and what they told you." });
    return steps;
  }

  /* ----------------------------------------------------------------------
   * Rendering: Context + Pathways (Features 2, 3, 4, 7, 8)
   * -------------------------------------------------------------------- */
  function renderExtractedContext(context) {
    const el = document.getElementById("extractedContext");
    el.innerHTML = `
      <p class="extracted-context-label">What we picked up from your situation</p>
      <div class="context-chips">
        ${context.map(c => `<span class="context-chip">${escapeHtml(c.label)}</span>`).join("")}
      </div>
    `;
  }

  function confidenceLabel(level) {
    return { high: "High", medium: "Medium", low: "Low" }[level] || "Medium";
  }

  function renderPathways(pathways, source) {
    const list = document.getElementById("pathwaysList");
    const banner = source === "mock"
      ? `<div class="disclaimer-banner is-muted">
           <strong>Demo data:</strong> /api/interpret isn't connected yet, so these pathways come from
           simple rule-based keyword matching on your story — not a real AI model. Once the backend
           endpoint is live, real AI-generated pathways will appear here automatically.
         </div>`
      : "";

    if (!pathways.length) {
      list.innerHTML = banner + `<p>We couldn't identify specific pathways from what you shared — try adding more detail to your situation in Step 1.</p>`;
      return;
    }

    list.innerHTML = banner + pathways.map(p => `
      <article class="pathway-card">
        <div class="pathway-card-head">
          <h3 class="pathway-name">${escapeHtml(p.name)}</h3>
          <span class="confidence-badge is-${p.confidence}">${confidenceLabel(p.confidence)} confidence</span>
        </div>
        <div class="pathway-row">
          <span class="pathway-row-label">Why it may help</span>
          ${escapeHtml(p.whyItMayHelp)}
        </div>
        <div class="pathway-row">
          <span class="pathway-row-label">Why it was suggested</span>
          ${escapeHtml(p.whySuggested)}
        </div>
        <span class="pathway-eligibility">${escapeHtml(p.eligibilityNote)}</span>
      </article>
    `).join("");
  }

  /* ----------------------------------------------------------------------
   * Rendering: Required Documents (Feature 5)
   * -------------------------------------------------------------------- */
  function renderDocuments(docs) {
    const el = document.getElementById("docChecklist");
    el.innerHTML = docs.map((d, i) => `
      <div class="doc-item">
        <input type="checkbox" class="doc-checkbox" id="doc-${i}">
        <label class="doc-item-text" for="doc-${i}">
          <span class="doc-item-name">${escapeHtml(d.name)}</span>
          <span class="doc-item-note">${escapeHtml(d.note)}</span>
        </label>
      </div>
    `).join("");
  }

  /* ----------------------------------------------------------------------
   * Rendering: Action Plan (Feature 6)
   * -------------------------------------------------------------------- */
  function renderActionPlan(steps) {
    const el = document.getElementById("actionSteps");
    el.innerHTML = steps.map((s, i) => `
      <li class="action-step">
        <span class="action-step-num">${i + 1}</span>
        <div class="action-step-body">
          <h3>${escapeHtml(s.title)}</h3>
          <p>${escapeHtml(s.detail)}</p>
        </div>
      </li>
    `).join("");
  }

  /* ----------------------------------------------------------------------
   * SCHOLARSHIP API CONTRACT (supplementary feature, same as before)
   * ------------------------------------------------------------------
   * Endpoint: GET /api/scholarships
   * Params: major, gpa, state, identity, dependency
   * Response: array of { id, name, amount, deadline, eligibility,
   *                       description, tags, applyUrl }
   * Falls back to local mock data when the endpoint isn't live yet.
   * -------------------------------------------------------------------- */
  async function fetchScholarships(params) {
    const qs = new URLSearchParams(params).toString();
    try {
      const res = await fetch(`/api/scholarships?${qs}`);
      if (!res.ok) throw new Error(`Scholarship API returned ${res.status}`);
      const data = await res.json();
      return { source: "live", scholarships: data };
    } catch (err) {
      console.warn("[scholarships] Live API not available yet, using mock data.", err.message);
      return { source: "mock", scholarships: getMockScholarships(params) };
    }
  }

  function getMockScholarships(params) {
    const all = [
      {
        id: "fgli-bridge",
        name: "First-Gen Bridge Scholarship",
        amount: 4000,
        deadline: "2026-09-15",
        eligibility: "First-generation college students with demonstrated financial need",
        description: "Renewable award for first-generation students transitioning into a 4-year program, with priority given to applicants with high unmet need.",
        tags: ["first-gen", "need-based"],
        applyUrl: "https://studentaid.gov/understand-aid/types/scholarships"
      },
      {
        id: "state-need-grant",
        name: `${params.state || "State"} Need-Based Grant`,
        amount: 2500,
        deadline: "2026-08-01",
        eligibility: "Residents with FAFSA-determined financial need",
        description: "State-funded grant for residents enrolling in an in-state public or private nonprofit institution.",
        tags: ["state", "need-based"],
        applyUrl: "https://studentaid.gov/understand-aid/types/grants"
      },
      {
        id: "stem-access",
        name: "STEM Access Award",
        amount: 3000,
        deadline: "2026-10-01",
        eligibility: "Students pursuing STEM majors with a 3.0+ GPA",
        description: "Supports students entering engineering, computer science, or health sciences programs who show strong academic potential despite financial barriers.",
        tags: ["stem", "merit"],
        applyUrl: "https://www.aauw.org/resources/programs/fellowships-grants/"
      },
      {
        id: "community-impact",
        name: "Community Impact Scholarship",
        amount: 2000,
        deadline: "2026-11-15",
        eligibility: "Open to all students with an essay on community involvement",
        description: "General-eligibility award for students who can demonstrate meaningful involvement in their community.",
        tags: ["general"],
        applyUrl: "https://bigfuture.collegeboard.org/scholarship-search"
      }
    ];
    return all.filter(s => {
      if (params.identity === "first-gen" && s.tags.includes("first-gen")) return true;
      return true;
    });
  }

  function formatMoney(n) {
    return "$" + Math.round(n).toLocaleString("en-US");
  }

  function formatDate(iso) {
    const d = new Date(iso + "T00:00:00");
    if (isNaN(d)) return iso;
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  function renderScholarships(result) {
    const list = document.getElementById("scholarshipList");
    const banner = result.source === "mock"
      ? `<div class="disclaimer-banner is-muted">
           <strong>Demo data:</strong> /api/scholarships isn't connected yet, so these are sample matches.
         </div>`
      : `<div class="disclaimer-banner">Live results from the scholarship database.</div>`;

    if (!result.scholarships.length) {
      list.innerHTML = banner + `<p>No matches found yet.</p>`;
      return;
    }

    list.innerHTML = banner + result.scholarships.map(s => `
      <article class="scholarship-card">
        <div class="scholarship-card-head">
          <h3 class="scholarship-name">${escapeHtml(s.name)}</h3>
          <span class="scholarship-amount">${formatMoney(s.amount)}</span>
        </div>
        <p class="scholarship-meta">Deadline: ${formatDate(s.deadline)} &nbsp;·&nbsp; ${escapeHtml(s.eligibility)}</p>
        <p class="scholarship-desc">${escapeHtml(s.description)}</p>
        <div class="scholarship-tags">
          ${s.tags.map(t => `<span class="tag">${escapeHtml(t)}</span>`).join("")}
        </div>
        <a class="btn btn-primary" href="${s.applyUrl}" target="_blank" rel="noopener">View scholarship</a>
      </article>
    `).join("");
  }

  /* ----------------------------------------------------------------------
   * Wire-up
   * -------------------------------------------------------------------- */
  let lastPayload = null;
  let lastResult = null;

  function readForm() {
    const f = document.getElementById("intakeForm");
    return {
      narrative: f.narrative.value.trim(),
      householdIncome: Number(f.householdIncome.value) || 0,
      familySize: Number(f.familySize.value) || 1,
      state: f.state.value,
      gpa: f.gpa.value ? Number(f.gpa.value) : null,
      firstGen: f.firstGen.value
    };
  }

  document.addEventListener("DOMContentLoaded", () => {
    populateStates();

    document.getElementById("intakeForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      lastPayload = readForm();

      goToScreen(2);
      document.getElementById("extractedContext").innerHTML = "";
      document.getElementById("pathwaysList").innerHTML = "<p>Reading your situation…</p>";

      lastResult = await interpretSituation(lastPayload);
      renderExtractedContext(lastResult.extractedContext);
      renderPathways(lastResult.pathways, lastResult.source);
    });

    document.getElementById("backToIntake").addEventListener("click", () => goToScreen(1));

    document.getElementById("toDocuments").addEventListener("click", () => {
      renderDocuments(lastResult.requiredDocuments);
      goToScreen(3);
    });
    document.getElementById("backToPathways").addEventListener("click", () => goToScreen(2));

    document.getElementById("toActionPlan").addEventListener("click", () => {
      renderActionPlan(lastResult.actionSteps);
      goToScreen(4);
    });
    document.getElementById("backToDocuments").addEventListener("click", () => goToScreen(3));

    document.getElementById("toScholarships").addEventListener("click", async () => {
      goToScreen(5);
      document.getElementById("scholarshipList").innerHTML = "<p>Looking for matches…</p>";
      const params = {
        major: "",
        gpa: lastPayload.gpa ?? "",
        state: lastPayload.state,
        identity: lastPayload.firstGen === "yes" ? "first-gen" : "",
        dependency: ""
      };
      const result = await fetchScholarships(params);
      renderScholarships(result);
    });
    document.getElementById("backToActionPlan").addEventListener("click", () => goToScreen(4));
  });
})();
