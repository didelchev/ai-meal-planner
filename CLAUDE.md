# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

AI meal planner (in active development): users register, fill in a body/diet profile, get calculated daily macro targets, and (in progress) an AI-generated 7-day meal plan from Google Gemini. It is a monorepo with two independent npm packages and no root `package.json`:

- `client/`: React 19 + TypeScript + Vite + React Router 7, plain CSS (one `.css` file per page or component)
- `server/`: Express 5 + TypeScript run with `ts-node`, PostgreSQL via `pg`, JWT auth, `@google/genai`

## Commands

Run each command from inside its package directory.

**client/**
- `npm run dev`: Vite dev server
- `npm run build`: type-check (`tsc -b`) and build
- `npm run lint`: ESLint (flat config in `eslint.config.js`)

**server/**
- `npm run dev`: `nodemon --exec ts-node src/index.ts`, listens on `PORT` (default 5000)
- Type-check: `npx tsc --noEmit`
- Run a standalone script: `npx ts-node src/services/testAiService.ts`

There is no test framework in either package.

## Environment

`server/.env` (gitignored) needs:
- `DATABASE_URL`: Postgres connection string. `db/pool.ts` always enables SSL with `rejectUnauthorized: false`, so a hosted DB is assumed.
- `JWT_SECRET`
- `GEMINI_API_KEY`
- `PORT` (optional)

The repo has no schema or migration files. The code expects these tables:
- `users`: `id`, `email`, `username`, `password_hash`, `created_at`
- `profiles`: `user_id`, `age`, `weight_kg`, `height_cm`, `sex`, `activity_level`, `goal`, `dietary_restrictions` (array), `food_dislikes`, `meals_per_day`, `updated_at`

## Architecture

### Server (`server/src`)

Requests go through these layers: `routes.ts` → `controllers/` (each is an Express `Router`) → `services/` (business logic) → `db/queries/` (raw parameterized SQL through the shared `pool`).

- **Routes:** `/auth` (register, login, logout), `/profile` (GET and POST, behind `authMiddleware`), plus the debug routes `/` and `/test-tdee`.
- **Auth:** `authService` hashes passwords with bcrypt and returns `{ _id, email, username, accessToken }`. The client sends the token as `Authorization: Bearer <token>`. `authMiddleware` verifies it and sets `req.user` on `AuthRequest`. Login also sets a `jwt` cookie, but nothing reads it.
- **Naming:** the DB uses snake_case. Profile queries convert rows to camelCase with `camelcase-keys`, so profile API payloads are camelCase (`weightKg`, `activityLevel`, ...). User queries return raw snake_case rows.
- **Profile POST is an upsert:** it updates an existing profile or creates one, then responds `{ profile, macros }`. GET returns the same shape.
- **Macros:** `tdeeService.calculateMacros` uses Mifflin-St Jeor BMR × an activity multiplier, then −400 kcal for `lose` or +250 kcal for `gain`. Protein is 2 g/kg, fat is 25% of calories, and carbs are the remainder.
- **AI meal plan (in progress, not wired to a route):**
  - `promptBuilderService.buildMealPlanPrompt` builds the prompt from the profile and macros.
  - `aiService.generateFullMealPlan` calls Gemini in JSON mode and validates the response with Zod (`FullMealPlanSchema`: days → meals → ingredients and instructions).
  - `aiService.ts` currently ends with a top-level `console.log(await generateFullMealPlan(...))` on sample data. Importing the module triggers a real API call, so remove that line before wiring it into a controller.
  - `testAiService.ts` is a scratch experiment that uses `responseJsonSchema`.
- **Validation:** controllers do not validate input. Email and password checks live in `utils/validators.ts`, which throws errors. They are called from `authService` and marked TODO to move out.
- **Errors:** errors are plain `Error`s thrown from services. Controllers catch them and send `{ message }` with status 400 or 500.

### Client (`client/src`)

- **Requests:**
  - Every request goes through `utils/fetcher.ts` (`API.get`, `API.post`, ...).
  - The fetcher attaches the JWT from `localStorage['jwt']`.
  - When the response is not OK, it throws `Error(body.message)`.
  - Endpoint base URLs are hardcoded as `http://localhost:5000/...` in `api/*.ts`. There is no Vite proxy and no env variable for them.
- **Session:** `contexts/AuthContext.tsx` keeps the user in `localStorage` (`jwt`, `user`) and exposes `saveSession`, `clearSession` and `isAuthenticated`. `guards/ProtectedRoutes.tsx` redirects to `/login` when the user is not authenticated.
- **Hooks:** `hooks/` wraps the API calls with loading and error state (`useLogin`, `useRegister`, `useGetProfile`, `useCreateProfile`, ...). The generic `useForm<T>(initialValues, onSubmit)` hook drives the forms (onboarding and profile). It returns `changeHandler` for inputs and checkboxes, `setField` for programmatic updates, and `submitHandler`. It also resets the form whenever `initialValues` changes deeply.
- **Pages:** user flow is register → `/onboarding` (create profile) → `/dashboard`, with `/profile` for editing.
- **Shared types:** `client/src/types/user.types.ts` mirrors `server/src/types/user.types.ts`, with nothing generating one from the other. When you change an API shape, update both files. The server names the macro type `MarcoTargets` (sic) and the client names it `MacroTargets`.

### Server module-resolution quirk

`server/package.json` sets `"type": "module"` and tsconfig uses `module: node20`, but imports are inconsistent: some use `.js` extensions and some have none. Check that `npm run dev` still starts after you add or change imports.
