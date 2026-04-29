# Gold Scanner Command Centre

This is a separate third/fourth dashboard that combines:

1. XAUUSD Liquidity Sweep Scanner
2. XAUUSD Expansion Continuation Scanner
3. Gold Scanner Referee / Priority Meter

The Command Centre does **not** create trade ideas and it does **not** call Twelve Data. It reads your existing Supabase projects, compares the latest active scanner ideas against the referee, and gives one final decision.

## What it tells you

- TAKE / VALID
- DO NOT TAKE
- WAIT
- CONFLICT
- BOTH AGREE / CONFLUENCE
- ALREADY TRIGGERED / MANAGE ONLY

The rule is simple:

> If a scanner fires, only consider that idea if the referee bias and priority also support that scanner.

Example:

- Liquidity Scanner fires SELL
- Referee bias = BEARISH
- Referee priority = LIQUIDITY_SWEEP
- Command Centre = LIQUIDITY SELL VALID

Example reject:

- Liquidity Scanner fires SELL
- Referee bias = BEARISH
- Referee priority = EXPANSION_CONTINUATION
- Command Centre = DO NOT TAKE LIQUIDITY — REFEREE FAVOURS EXPANSION


## Live screen layout update

The dashboard now separates live trading from audit data:

1. **Top decision box** still gives the main decision.
2. **Approved Trade Only** shows trade details only when the Command Centre approves a trade.
3. **Raw / Rejected Scanner Ideas — Audit Only** is collapsed lower down and is not for trade entry.

If no idea passes the Command Centre, the live trade area displays:

```text
NO APPROVED TRADE RIGHT NOW
```

This prevents old or rejected scanner ideas from looking like trade instructions.

## Supabase setup

Create a new Supabase project for the Command Centre.

Then run this file in Supabase SQL Editor:

```text
supabase/sql/schema.sql
```

This creates:

```text
command_center_settings
command_center_state
command_center_decisions
```

## Netlify variables needed

Add these to the new Command Centre Netlify project.

Use the base Supabase URL only. Do **not** include `/rest/v1/`.

```text
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY

LIQUIDITY_SUPABASE_URL
LIQUIDITY_SUPABASE_SERVICE_ROLE_KEY

EXPANSION_SUPABASE_URL
EXPANSION_SUPABASE_SERVICE_ROLE_KEY

REFEREE_SUPABASE_URL
REFEREE_SUPABASE_SERVICE_ROLE_KEY

APP_TIMEZONE
```

Set:

```text
APP_TIMEZONE = Europe/London
```

Optional dashboard button links:

```text
LIQUIDITY_DASHBOARD_URL
EXPANSION_DASHBOARD_URL
REFEREE_DASHBOARD_URL
```

## What each Supabase variable means

### Command Centre Supabase

```text
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
```

This is the new Supabase project for this Command Centre.

### Liquidity Scanner Supabase

```text
LIQUIDITY_SUPABASE_URL
LIQUIDITY_SUPABASE_SERVICE_ROLE_KEY
```

This is your existing Liquidity Sweep scanner Supabase project.

### Expansion Scanner Supabase

```text
EXPANSION_SUPABASE_URL
EXPANSION_SUPABASE_SERVICE_ROLE_KEY
```

This is your existing Expansion Continuation scanner Supabase project.

### Referee Supabase

```text
REFEREE_SUPABASE_URL
REFEREE_SUPABASE_SERVICE_ROLE_KEY
```

This is your existing Gold Scanner Referee / Priority Meter Supabase project.

## Netlify test links

After deployment, test:

```text
https://YOUR-SITE.netlify.app/api/state
https://YOUR-SITE.netlify.app/api/refresh
```

The dashboard itself is:

```text
https://YOUR-SITE.netlify.app/
```

## Scheduled refresh

Netlify runs:

```text
scheduled-refresh
```

every 5 minutes Monday to Friday.

This does not use Twelve Data. It only reads the scanner/referee Supabase projects and stores an audit row in:

```text
command_center_decisions
```

## Runtime settings

The dashboard lets you change:

- Max idea age minutes
- Max referee age minutes
- Minimum priority score
- Allow balanced high confluence
- Triggered idea warning mode
- Scheduled audit refresh on/off

Default logic:

```text
Max idea age: 90 minutes
Max referee age: 8 minutes
Minimum priority score: 65
Balanced high confluence: ON
Triggered = manage-only warning: ON
Scheduled audit refresh: ON
```

## Important usage rule

The Command Centre is the only screen you act on.

The two scanners can still fire independently.
The referee still updates independently.
The Command Centre decides whether the fired scanner idea is valid, rejected, stale, conflict, or confluence.

Do not double-risk XAUUSD just because both scanners fire in the same direction.
