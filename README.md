# n8n AI Lead Scoring and Follow Up

Two ready to import n8n workflows that score every new lead with AI, save it to Google Sheets,
alert you about hot leads, and send a personal first reply with a reminder if the lead does not answer.

```mermaid
flowchart TB
    F[Website form] --> W[n8n webhook]
    W --> S[AI score from 0 to 100<br/>with a one line reason]
    S --> G[(Google Sheets)]
    S --> H{Hot?}
    S --> U{Hot or warm?}
    H -->|yes| A[Email alert to you]
    U -->|yes| E[AI written follow up]
    E --> R[Reminder if no reply]
```

## The workflows

| File | What it does |
|---|---|
| [`workflows/01-ai-lead-scoring.json`](workflows/01-ai-lead-scoring.json) | Webhook, clean the lead, AI score with a reason, save to Google Sheets, Gmail alert for hot leads. |
| [`workflows/02-ai-lead-follow-up.json`](workflows/02-ai-lead-follow-up.json) | Everything in 01, plus an AI written first reply to hot and warm leads, a wait, a reply check and a polite reminder in the same Gmail thread. |

## How it works

- **New lead** answers the form right away, so your website never waits for the AI.
- **Normalize lead** maps common field names (`name`, `full_name`, `your-name`, `email`, `phone`, `message`, `budget`, `timeline`) to one clean lead. It works with plain JSON posts and most form tools.
- **Score lead with AI** calls the OpenAI Chat Completions API with Structured Outputs, so the answer is always `score`, `label` and `reason`.
- The final label comes from the score and your thresholds in **Config** (70 and up is hot, 40 to 69 is warm by default), so the alert rule is predictable.
- The AI call is tried up to 3 times. If it still fails, the lead is saved with the label `review` and the error as the reason. No lead is lost.
- Workflow 02 only writes to hot and warm leads that left an email. If the AI email fails, a short safe template goes out instead.
- The reminder is a reply in the same Gmail thread and is only sent if the lead has not written back.

## Setup

You need n8n (Cloud or self hosted), an OpenAI API key, and a Google account for Sheets and Gmail.

1. In n8n open **Workflows**, choose **Import from file** and pick one of the files in `workflows/`.
2. Open the **Config** node and fill in:

   | Field | Example |
   |---|---|
   | `business_name` | Brightline Dental |
   | `business_description` | Family dental clinic in Austin. Implants, Invisalign and emergency visits. |
   | `hot_lead_rules` | Wants a specific treatment, gives a time frame, lives near Austin. |
   | `hot_threshold` / `warm_threshold` | 70 / 40 |
   | `alert_email` | where hot lead alerts should go |
   | `sheet_url` / `sheet_tab` | link to your Google Sheet and the tab name |
   | `openai_model` / `reasoning_effort` | `gpt-6-luna` / `low` |
   | `booking_link`, `sender_name`, `reminder_after_days` | workflow 02 only |

3. Add credentials: OpenAI on **Score lead with AI** (and **Write follow up with AI** in 02), Google Sheets OAuth2 on **Save to Google Sheets**, Gmail OAuth2 on the Gmail nodes.
4. Give the sheet this header row:

   `received_at | name | email | company | phone | source | message | score | label | reason`

5. Publish the workflow and paste the production URL of **New lead** into your form's webhook setting. It ends in `/webhook/new-lead`.
6. Send the five sample leads and watch them arrive in the sheet:

   ```bash
   bash scripts/send-test-leads.sh https://YOUR-N8N-HOST/webhook/new-lead
   ```

## Customize

- **What counts as hot**: edit `hot_lead_rules` in plain English. See [`prompts/lead-scoring.md`](prompts/lead-scoring.md) for examples by industry.
- **Model**: `openai_model` is a plain text field. If you pick a model without reasoning, clear `reasoning_effort`.
- **CRM instead of Sheets**: replace **Save to Google Sheets** with the HubSpot, Pipedrive or Zoho CRM node. The lead fields stay the same.
- **Other lead sources**: point Typeform, Tally, Webflow, WordPress or any tool that can send a webhook at **New lead**, or swap the webhook for the Facebook Lead Ads trigger.
- **Alerts in Slack**: add a Slack node next to **Alert me about hot lead**.

## Tests

```bash
node --test             # 17 offline tests, no n8n or API key needed
bash tests/e2e/run.sh   # end to end run in a throwaway n8n with a mock OpenAI API
```

The offline tests check the workflow structure, run the Code nodes against the sample leads, and feed the parser
good answers, out of range scores, refusals, rate limit errors and broken JSON.

The end to end test imports both workflows into a real n8n, sends the sample leads plus one lead that makes the AI
call fail, and checks every step: the labels, the hot lead alerts, the sheet, the follow up and the reminder after the
wait. Sheets and Gmail are switched off in the test copies, so no Google account is needed. Last run on n8n 2.35.7 and Node 22.

## Data and privacy

Lead data goes from your form to your n8n, then to OpenAI for scoring and writing, and to your own Google account.
Nothing is sent anywhere else, and every key stays in your n8n credentials.

## Need it set up on your account?

I set this up on your own n8n, connect your form and CRM, and tune the scoring on your real leads.
Reach me on [Upwork](https://www.upwork.com/freelancers/~01ce9cdccec9e1b9da).

## License

[MIT](LICENSE)
