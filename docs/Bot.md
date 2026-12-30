# NSE Signal Lab · Telegram bot

**Unfinished, for paper research only.** The public source does not include a Telegram account, chat history or an Apps Script deployment. Keep each running project private.

## Offline checks

Copy the entire [Code.gs](../bot/Code.gs) into an isolated Apps Script project and run `testV18`. It also checks the earlier model and tracking logic. The public source uses frozen synthetic test candles in the V16 and V17 regression checks. Expected values were generated with the archived implementation. They detect changes in its behaviour and cannot independently validate model accuracy.

## Optional new test bot

1. Create a separate test bot in Telegram using BotFather. Set its display name to **NSE Signal Lab** if desired. Telegram manages that name separately from the source.
2. In the private Apps Script project, open **Project Settings → Script properties**. Save the Telegram credential as `BOT_TOKEN`. Never paste it into source code, screenshots, issues or notebook outputs.
3. Run `setup` once. This starts polling. Send the one-time pairing command from the execution log to the new bot in a private chat. Treat that log as sensitive.
4. Verify `/status`, `/help`, `/runtime` and `/v18`. The timer function is `v14Tick`. Its polling frequency changes with market hours and replay activity. Stock scans use 30-minute intervals.
5. Optional owner-only paper reviews use a separate read-only `UPSTOX_ANALYTICS_TOKEN` Script property. After any bulk download ends, use `/reversal on`. Check `/v18` for coverage and `/updates` for timestamps. Use `/reversal off` to stop these reviews.
6. Run `stopTimer` to stop polling and scheduled scans. Remove old credentials from the private project when retiring it.

For an existing paired project, back up the code first. Preserve the existing properties and single timer. Do not run two polling instances with the same token. This archive does not include an optional V15 candle model.

## Reading the commands

- `/tracked` shows original signals. `/view SYMBOL` explains the latest owner review when available. A WAIT means insufficient confirmation. It does not establish a reversal.
- `/ml` and `/accuracy` describe observational learning. Revised views and original picks have separate outcomes.
- `/backtest` starts the owner's daily replay. Its next-open approximation differs from intraday candle studies. Use `/results` for the saved table.
- `/quiet on` mutes scheduled tables. Guest access requires the owner's explicit invitation.

Offline tests cannot establish feed access, message delivery, trigger timing or current account quotas.
