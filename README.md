# LifeLink – Blood Donation Coordination (SDG 3)

**Problem:** In emergencies, hospitals struggle to find compatible, eligible donors quickly; donors don't know where blood is needed.
**Solution:** A web platform where hospitals post blood requests and the system matches compatible, eligible donors in the same city, with an AI assistant for donor questions and auto-drafted outreach messages.
**SDG:** 3 – Good Health and Well-being (target 3.8 / 3.d: access to safe, essential health services).

## Stack (maps to syllabus)
| Unit | Used |
|---|---|
| 1 Foundation | HTML5, CSS3 (responsive, dark mode), JavaScript |
| 2 Application | React (frontend), Node.js, Express, REST APIs |
| 3 Data & Security | MongoDB + Mongoose, CRUD, JWT auth, role-based authorization, bcrypt, helmet, rate limiting, validation |
| 4 GenAI | Claude API: donor eligibility chatbot + hospital outreach-message generator |
| 5 Deployment | Git/GitHub, Render (app) + MongoDB Atlas (DB) |

## Run locally
```bash
npm install
cp .env.example .env     # fill MONGO_URI, JWT_SECRET, ANTHROPIC_API_KEY
npm start                # http://localhost:3000
```

## Key REST endpoints
`POST /api/register`, `POST /api/login`, `GET/PATCH /api/me`, `POST/GET /api/requests`,
`PATCH/DELETE /api/requests/:id`, `POST /api/requests/:id/respond`, `GET /api/requests/:id/matches`,
`GET /api/stats`, `POST /api/ai/chat`, `POST /api/ai/outreach` — test them in Postman.

## Deploy (Week 11–12)
1. Push to GitHub. 2. Create a free MongoDB Atlas cluster, copy the URI.
3. On Render: New → Web Service → connect repo; build `npm install`, start `npm start`;
add env vars (MONGO_URI, JWT_SECRET, ANTHROPIC_API_KEY). 4. Share the live URL for the demo.

## Review plan (aligned to the rubrics)
- **Phase 1 (≈ weeks 1–7):** problem statement, architecture diagram, ER/schema (User, Request), wireframes (Figma), working register/login + request CRUD.
- **Phase 2 (≈ weeks 8–14):** matching, AI features, security hardening, deployment, user testing, Postman test collection, final report.

## Suggested team split (3–4 members)
1. Backend/API + auth 2. Database + matching logic 3. React UI/UX + wireframes 4. AI integration + deployment/testing/report

## Future scope
SMS/WhatsApp notifications, map-based search (geolocation), donation camps calendar, blood-stock inventory, Docker + CI/CD with GitHub Actions.

## Phase-2 additions
- `extras.js`: distance sorting (nearest request first, `?from=<city>`), donor search by radius, city list, `/health`
- `features.js`: admin approval of hospitals, donation history (restarts the 90-day clock), email notifications
- `verification.js`: email verification; `SKIP_EMAIL_VERIFICATION=true` is the demo bypass
- `make-admin.js` / `verify-user.js`: terminal helpers; `render.yaml`: Render blueprint
- `LifeLink.postman_collection.json` + `TESTING.md`: API tests
