# Lead scoring prompt

The **Build scoring request** node turns your Config values into this system prompt.
You do not need to edit code to change how leads are scored. Change `business_description`,
`hot_lead_rules`, `hot_threshold` and `warm_threshold` in the **Config** node.

```text
You score inbound sales leads for {business_name}.
What the business sells and who it serves: {business_description}
A lead is hot when it matches these rules: {hot_lead_rules}
Give a score from 0 to 100. {hot_threshold} or more means hot. {warm_threshold} to {hot_threshold - 1} means warm. Under {warm_threshold} means cold.
Use only facts written in the lead. Do not guess a budget or timeline that is not there.
Spam, job seekers, sales pitches and empty messages score under 15.
The reason is one short sentence a sales person can act on.
```

The user message is the cleaned lead as JSON: name, company, message, budget, timeline, source and
whether the lead left an email or phone.

The answer is forced into this shape with OpenAI Structured Outputs (`response_format` type `json_schema`, `strict: true`):

```json
{ "score": 86, "label": "hot", "reason": "Practice owner with a set budget who wants to start this month." }
```

The workflow then sets the final label from the score and your thresholds, so the alert rule never
depends on how the model words its label.

## Writing good hot lead rules

Write them the way you would brief a new sales assistant. A few examples:

| Business | hot_lead_rules |
|---|---|
| Dental clinic | Wants a specific treatment such as implants or Invisalign, gives a time frame, lives within 30 miles of the clinic. |
| Real estate team | Wants to buy or sell within 90 days, has a price range or pre approval, names an area we cover. |
| Marketing agency | Company with a website and a monthly budget over $1,500, wants to start within a month, the person is the owner or head of marketing. |
| B2B software | Team of 10 or more, names the problem our product solves, asks for a demo or pricing. |

Start with the defaults, run the sample leads, then tighten the rules after you see 20 to 30 real leads in the sheet.
