# Seeker

An open source founder copilot that finds people who need your product and helps you talk to them.

Scout finds high-intent Reddit and HN conversations. Drafter writes a reply in your voice. You review, edit, and post from your own account.

No fake accounts. No unmanaged posting. No opening pitch. Just useful founder replies in conversations where they deserve to exist.

## What is implemented

- Next.js App Router review console for the manual V0 workflow.
- Authenticated API surface for products, voice examples, Reddit connection, signals, drafts, conversations, and analytics.
- Supabase schema with row-level security, audit logs, rate-limit tables, and encrypted platform token storage.
- Provider-neutral LLM interface for Anthropic, OpenAI, Ollama, and a deterministic local test provider.
- Two Scout queues: founder distribution pain and user solution pain.
- Known-products catalog for transparent connector recommendations.
- Draft policy gates that block links, product mentions, banned chatbot phrasing, overlong opening replies, unsupported first-person claims, and other V0 violations.
- Posting safety checks: manual approval, no opening product mentions, max one reply per Reddit thread per day, minimum 10 minutes between Reddit posts, and product-level daily signal limits.

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and fill the values you need.

3. Run the Supabase migration in `supabase/migrations/0001_initial.sql`.

4. For a single-founder V0 deployment, create a strong owner token and store only its hash:

   ```bash
   npm run hash-owner-token -- "replace-with-a-long-random-secret"
   ```

5. Start the app:

   ```bash
   npm run dev
   ```

The review console keeps the owner token in memory only. It is not written to local storage.

## Connector model

Seeker tracks two queues:

- Founder distribution pain: founders asking how to find users, reach communities, launch, or get useful introductions.
- User solution pain: users describing a problem that a known product may solve.

The drafter stores a mode on every draft. Direct recommendations are allowed only for user solution signals with a matched known product, no links in the opening reply, and a relationship disclosure such as "not affiliated" or "I know the founder".

## Verification

```bash
npm run verify
```

This runs TypeScript, ESLint, policy/security tests, and a production build.
