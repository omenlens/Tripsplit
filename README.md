# TripSplit — Collaborative Group Trip Planner & Smart Expense Settlement

[Open the live TripSplit demo](https://tripsplit-silk.vercel.app/)

A mobile-first collaborative trip planner built with **React + TypeScript + Vite**, featuring multi-stop route planning, mid-trip join/leave membership tracking, deterministic late-joiner & exact/equal expense splitting, multi-person debt simplification, and end-of-trip analytics.

## Core Features

- **Trip & Crew Management**
  - Create trips with origin, destination, dates, capacity, and base currency; invite via generated join code or shareable `/join/<CODE>` link.
  - **Admin & Member Roles:** Admin manages capacity, removes members, and closes the trip.
  - **Mid-Trip Join & Leave:** Members can join anytime (`joinedAt` recorded), **Leave trip** (preserving a read-only snapshot up to `leftAt`), and rejoin later with full **Crew History** (`By Time` and `By Member` views).
- **Multi-Stop Route Planning (`Journey` & `Destination`)**
  - Add intermediate stops anywhere along the route, change per-leg travel modes (`car`, `bus`, `train`, `plane`, `two-wheeler`, `walking`), and set planned **Arrival**, **Departure** (with automatic stay duration), and **Stop Notes**.
  - Interactive parchment route map with pan/zoom and optional Google Maps integration.
- **Expense Tracking & Deterministic Splitting (`Spending`)**
  - **Group Expenses** (Stay, Food, Transport, Activities, Shopping, Lend, Other) with **Equal** or **Exact** splits, multi-payer support, and **integer minor-unit rounding** so splits always sum exactly to the bill total.
  - **Late-Joiner & Early-Exit Rule:** Members are automatically excluded from expenses dated before their `joinedAt` or after their `leftAt` (with Admin override option when editing).
  - **Private Expenses & Notes:** Personal expenses and private Notepad entries remain visible only to their owner.
- **Smart Settlement & End-of-Trip Analysis (`Settlement`)**
  - **Two-Sided Payment Confirmation:** Pending payments do not reduce outstanding balances until confirmed by the recipient.
  - **Minimised Settlement Plan (Debt Simplification):** Collapses circular debts (`A → B → C → A`) and reduces transfers using greedy net-balance matching.
  - **Close Trip & Trip Analysis:** Closing a trip locks new joins/expenses and displays Total Cost, Avg/Traveller, Category-wise Breakdown chart, Day-wise Spending Trend chart, Paid vs. Consumed comparison, and the Simplified Settlement Plan.

## Extra Features Implemented

- **Crew History (`By Time` & `By Member`)** — Full chronological audit of joins, leaves, rejoins, and removals.
- **Leave Trip Snapshot & Rejoin** — Departed members keep the trip saved in My Trips up to their departure timestamp and can rejoin anytime.
- **1-Click Copy Summary & CSV Export** — Export the final trip summary, expenses, and simplified settlement plan.
- **Borrowed & Lended (`Lend`) Tracking** — Direct peer-to-peer loans surfaced clearly in both **My Expense** (`Lent to` / `Borrowed from`) and **Settlement**.
- **Bulletin Board & Shared To-Do List** — Group announcements and collaborative checklist per trip.
- **Multi-Currency View & Dark/Light Theme** — Toggle between original currencies and live converted totals.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Lucide Icons
- **Authentication:** Clerk (`@clerk/react`, username + password)
- **Database and live updates:** Supabase (`supabase/schema.sql` with RLS + atomic RPCs)

## Local setup

1. In a fresh Supabase project, run [`supabase/schema.sql`](supabase/schema.sql) once in the SQL Editor. This is the initial-install schema.
2. In Clerk, configure username and password sign-up. Enable the Supabase integration for the Clerk instance you are using, then add Clerk as a third-party auth provider in Supabase using that instance's domain.
3. Copy `.env.example` to `.env.local` and fill in the following values.

   | Variable | Value |
   | --- | --- |
   | `VITE_CLERK_PUBLISHABLE_KEY` | Clerk publishable key for the linked instance |
   | `VITE_SUPABASE_URL` | Supabase project URL |
   | `VITE_SUPABASE_ANON_KEY` | Supabase browser publishable key or legacy anon public key |
   | `VITE_GOOGLE_MAPS_API_KEY` | Optional browser key for Google Maps |

   Keep `.env.local` and all private credentials out of Git.

4. Install dependencies and run the Vite development server.

   ```bash
   npm ci
   npm run dev
   ```

5. Run `npm run build` for a production build. For Vercel, import the repository with the Vite preset and configure the same frontend environment variables before deploying.

## How expense eligibility and settlement work

An expense date is compared with each selected traveler's membership window. By default a traveler is eligible from their join time through their departure time, if they have left. An admin can explicitly include travelers for an exception. Equal splits use integer minor units so any rounding remainder is distributed without losing money. Exact splits must add up to the expense total.

TripSplit subtracts each person's allocated spend from what they paid. It matches people with negative balances to people with positive balances and suggests transfers to settle those balances. The close-trip summary also shows spend by category and day, and paid versus consumed totals.

## Try the live demo

Create two test accounts. With the first, create a trip and add a stop and an expense. Join that trip using its invite code with the second account. Add an expense dated after the second account joined, then compare the earlier and later expense splits. Close the trip as the admin to see the settlement and spend summary.

## Screenshots

| Welcome | Create account |
| --- | --- |
| ![TripSplit welcome screen](docs/screenshots/welcome.jpg) | ![TripSplit account creation form](docs/screenshots/signup.jpg) |
