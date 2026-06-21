# CollegePath AI — Frontend

Plain HTML/CSS/JS, no build step. Open `index.html` in a browser, or serve the
folder with any static server (e.g. `npx serve .`).

This build follows the **CollegePath AI MVP Feature Outline** PDF. Screen and
function names below map directly to that document's feature list.

## Feature → implementation map

| PDF Feature | Where it lives |
|---|---|
| 1. Situation Intake | `#screen-1` — free-text narrative + structured fields (income, family size, state, GPA, first-gen) |
| 2. Context Extraction | `extractedContext` chips on `#screen-2`, populated by `interpretSituation()` |
| 3. Recommendation Engine | `pathways` array, populated by `interpretSituation()` |
| 4. AI Explanation Layer | Each pathway card shows "why it may help," "why it was suggested," and a confidence badge |
| 5. Required Documents | `#screen-3`, checklist format, `renderDocuments()` |
| 6. Action Plan | `#screen-4`, numbered steps, `renderActionPlan()` |
| 7. Confidence Indicators | `.confidence-badge` (High / Medium / Low) on every pathway card |
| 8. Responsible AI Disclaimer | Persistent in the left rail on every screen, repeated on the pathways and action-plan screens |

Scholarships (`#screen-5`) are kept as a **supplementary** step after the
action plan, per your direction — they aren't one of the 8 core features but
carry over from the earlier build.

## "May qualify," never "you qualify"

Per the spec, all eligibility copy must use "may qualify" language. This is
enforced in the mock data (`mockInterpret()` in `script.js`) but **is not
re-validated by the frontend** if a real backend is wired up — the backend/
prompt is responsible for following this rule, since the frontend renders
whatever `eligibilityNote` text it receives.

## What's out of scope (per the PDF, and respected here)

No authentication, no user accounts, no database, no file uploads, no
payment systems, no mobile app, no ML training, no vector databases, no
fine-tuning. Everything runs client-side in a single session; nothing is
persisted between page loads.

## Two stubbed backend endpoints

### 1. `POST /api/interpret` — Context Extraction + Recommendation Engine

Request body:
```json
{
  "narrative": "My dad lost his job after I filed FAFSA...",
  "householdIncome": 45000,
  "familySize": 3,
  "state": "TX",
  "gpa": 3.5,
  "firstGen": "yes"
}
```

Expected response:
```json
{
  "extractedContext": [{ "label": "Income change detected" }],
  "pathways": [
    {
      "id": "pj-appeal",
      "name": "Professional Judgment Appeal",
      "confidence": "high",
      "whyItMayHelp": "string",
      "whySuggested": "string",
      "eligibilityNote": "You may qualify... (never 'you qualify')"
    }
  ],
  "requiredDocuments": [{ "name": "Tax returns", "note": "string" }],
  "actionSteps": [{ "title": "string", "detail": "string" }]
}
```

Until this is live, `interpretSituation()` in `script.js` falls back to
`mockInterpret()` — simple keyword/regex matching on the narrative text
(job loss, affordability concerns, guardian situations, emergencies) plus
the structured fields. **This mock is not AI** and is clearly labeled as
demo data in the UI. It exists only so the frontend is demoable standalone.

### 2. `GET /api/scholarships` — supplementary

Same contract as the previous build: query params `major`, `gpa`, `state`,
`identity`, `dependency` → JSON array of scholarship objects. See inline
comments in `script.js` for the exact shape. Falls back to local mock data
when the endpoint doesn't exist yet.

## Suggested real AI architecture for `/api/interpret`

For the actual submission, this endpoint would likely call an LLM (e.g. the
Claude API) with a system prompt that:
- Extracts structured facts from the narrative (income change, job loss,
  guardian situation, urgency) — this is Feature 2
- Maps extracted facts + structured fields to a fixed list of pathways
  (Pell, TEXAS Grant, Work Study, PJ Appeal, Emergency Aid, Merit/Dept
  Scholarships, Dependency Override) — this is Feature 3
- Is instructed to always use "may qualify" framing and assign a
  high/medium/low confidence per pathway — this is Features 4 and 7
- Never claims to determine awards, calculate exact amounts, or make
  admissions decisions — this is the Human-in-the-Loop requirement

This is a backend/prompt-engineering task, not a frontend one — happy to
help draft that system prompt when you're ready to build it.

## Files

- `index.html` — markup for all 5 screens
- `style.css` — design tokens + layout (clean/minimal, neutral palette)
- `script.js` — screen navigation, interpretation logic, document/action-plan
  rendering, scholarship fetch + render
