# TripSplit — Collaborative Group Trip Planner & Smart Expense Settlement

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
  - **Minimised Settlement Plan (Debt Simplification):** Collapses circular debts (`A → B → C → A`) into the minimum number of transfers using greedy net-balance matching.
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
- **Auth (Optional / Ready):** Clerk (`@clerk/react`, username + password)
- **Backend / Realtime (Optional / Ready):** Supabase (`supabase/schema.sql` with RLS + atomic RPCs)

## Setup & Environment Variables

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in your keys as needed:
   - `VITE_CLERK_PUBLISHABLE_KEY` — Clerk publishable key
   - `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` — Supabase project credentials (run `supabase/schema.sql` in Supabase SQL Editor)
   - `VITE_GOOGLE_MAPS_API_KEY` — Optional Google Maps API key
3. Start development server:
   ```bash
   npm run dev
   ```
4. Build for production:
   ```bash
   npm run build
   ```
