# AGENTS.md

## Common rules (same in every PilcQ repo)

- Do not read the whole repository. Start with the files under "What to read first" and read more only when the task needs it.
- Search large files before reading them, and read only the relevant part.
- For bugs, find the cause first: read the failing code and every caller. For security reviews, read all related code.
- Make the smallest change that solves the task. No unrelated refactoring or new dependencies without asking.
- Run the tests before saying a change works. Say what you could not run.
- The repo is public: never commit secrets, private keys, tokens or personal data.
- Work on a branch and open a pull request. Do not push to `main`, tag or release without permission.
- Update `README.md` when behaviour, setup or files change.

## What to read first

Ruokaskanneri: Expo app that scans food packages and checks allergens (focus: severe wheat allergy, Finnish hidden wheats).

1. `README.md` (only the sections the task needs)
2. `package.json`
3. `src/engine/types.ts`
4. `src/domain/product.ts`
5. `src/engine/allergenEngine.ts` (for detection work)

## Where things are

- Screens: `src/app/`; components: `src/components/`
- Allergen engine: `src/engine/`; OCR: `src/ocr/`, `modules/ruoka-ocr/`
- Services and Supabase: `src/services/`, `supabase/`

## Test

```bash
npm ci
npm run typecheck
npm run lint
npm test -- --ci
```

Database tests are in `supabase/tests/`.

## Do not break

- Allergen detection is safety critical: add a test for every change in `src/engine/`, and never turn an uncertain result into a safe one.
- Follow the project rule for user-added data below.

## Common rules (same in every PilcQ repo)

- Do not read the whole repository. Start with the files under "What to read first" and read more only when the task needs it.
- Search large files before reading them, and read only the relevant part.
- For bugs, find the cause first: read the failing code and every caller. For security reviews, read all related code.
- Make the smallest change that solves the task. No unrelated refactoring or new dependencies without asking.
- Run the tests before saying a change works. Say what you could not run.
- The repo is public: never commit secrets, private keys, tokens or personal data.
- Work on a branch and open a pull request. Do not push to `main`, tag or release without permission.
- Update `README.md` when behaviour, setup or files change.

## What to read first

Ruokaskanneri: Expo app that scans food packages and checks allergens (focus: severe wheat allergy, Finnish hidden wheats).

1. `README.md` (only the sections the task needs)
2. `package.json`
3. `src/engine/types.ts`
4. `src/domain/product.ts`
5. `src/engine/allergenEngine.ts` (for detection work)

## Where things are

- Screens: `src/app/`; components: `src/components/`
- Allergen engine: `src/engine/`; OCR: `src/ocr/`, `modules/ruoka-ocr/`
- Services and Supabase: `src/services/`, `supabase/`

## Test

```bash
npm ci
npm run typecheck
npm run lint
npm test -- --ci
```

Database tests are in `supabase/tests/`.

## Do not break

- Allergen detection is safety critical: add a test for every change in `src/engine/`, and never turn an uncertain result into a safe one.
- Follow the project rule for user-added data below.

This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Project rule: user-added data

Everything a user adds or corrects (ingredients, origin, product photo, any future field) is visible
**at once to the user and their own group**, and **to everyone else only after an admin approves it**.
The UI must always show which it is: a violet "Vain sinulle" / "Vain ryhmässä" badge on that field until
it is approved. The allergy profile never leaves the phone. Details: `docs/kayttajien-lisaykset.md`.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
