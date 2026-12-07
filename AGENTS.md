# AGENTS.md — BreatheWise Development Instructions

Persistent engineering instructions for maintaining **BreatheWise**.

## Project Stack & Layout
- **Frontend (`client/`)**: React 18, Vite 5, TypeScript, Tailwind CSS (port `3000`)
- **Backend (`server/`)**: Node.js, Express 4, TypeScript, Google Gemini SDK (`@google/genai`, port `5000`)
- **Data & Storage**: Open-Meteo APIs (Copernicus CAMS & NOAA GFS atmospheric models), browser `localStorage` and `sessionStorage`
- **Key Scripts (from project root containing `package.json`)**:
  - Dev: `npm run dev` (`npm run dev:client`, `npm run dev:server`)
  - Build & Typecheck: `npm run build` (`npm run build:client` runs `tsc && vite build`; `npm run build:server` runs `tsc`)
- **Environment**: Secrets live only in `server/.env` (see `.env.example`: `PORT`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `VITE_API_URL`). When `GEMINI_API_KEY` is unset, preserve Grounded Demo Mode fallback behavior.

## Credit and Token Optimization
- Inspect only files directly relevant to the requested task.
- Use targeted searches instead of repeatedly scanning the entire repository.
- Check whether requested functionality already exists before implementing it.
- Reuse existing components, utilities, types, services, and dependencies.
- Make minimal, targeted code changes.
- Do not rewrite working modules.
- Do not generate unnecessary documentation or verbose explanations.
- Avoid unnecessary dependencies, external APIs, and browser automation.
- Prefer deterministic TypeScript logic over Gemini calls whenever possible.
- Run targeted tests first and appropriate build checks before completion.
- Do not repeat failed commands without diagnosing the cause.
- Never implement unrelated features.

## Development & Domain Rules
- Preserve the existing UI design, routing, and working functionality.
- Maintain backward compatibility with existing browser storage (`localStorage` and `sessionStorage` keys/schemas).
- Handle loading, empty, error, offline, and stale-data states where relevant.
- Never hardcode API keys or expose secrets; keep `GEMINI_API_KEY` strictly server-side and never commit `.env` files.
- Never present simulated, modeled, or cached pollution data as live ground-sensor measurements:
  - Clearly distinguish Open-Meteo regional model estimates (CAMS/NOAA GFS) and Demo Scenario data from official ground sensors (e.g., CPCB CAAQMS).
  - Keep European AQI (EAQI) and US EPA AQI explicitly labeled; never conflate them with India's National AQI (NAQI).
- Never invent medical benefits, pollution measurements, arbitrary emission/health percentages, or scientific citations; frame guidance as environmental exposure mitigation rather than clinical medical diagnosis or treatment.
- Avoid calling a relatively lower pollution period completely safe.
- Maintain core domain distinctions from `CONTRIBUTING.md`:
  - Separate **Personal Exposure Reduction** (N95 masks, HEPA filtration) from **Community Emission Reduction** (clean transit, zero waste burning); never claim personal protective equipment cleans outdoor ambient air.
  - Never claim indoor houseplants substitute for mechanical HEPA filtration during smog events (cite empirical findings such as Waring et al., 2019 where relevant).

## GitHub Workflow for Every Implementation Task
1. Check `git status --short`, current branch, and configured remote.
2. Preserve existing user changes; never reset, overwrite, or discard them.
3. Implement only the requested feature.
4. Run relevant tests, type checks, and build validation (`npm run build`).
5. Review `git diff --stat` and changed files.
6. Stage all task-related source, test, and configuration changes, including necessary new files.
7. Never stage secrets, `node_modules`, build artifacts, or unrelated user changes.
8. Commit with a concise conventional commit message.
9. Push the commit to the current branch's configured GitHub remote.
10. Verify the push result and report the commit hash.
11. Never force-push or bypass branch protection.
12. If validation or pushing fails, report the actual blocker without claiming success.

## Required Output Format
- **Implemented changes**: maximum 5 bullets.
- **Tests/build**: pass or fail.
- **GitHub commit hash and push status**.
- **Remaining blockers**, if any.

Do not provide an extensive implementation plan or request approval for routine development steps.
