# Follow up email prompt

Used by **Build follow up request** in `02-ai-lead-follow-up.json`. It only runs for hot and warm
leads that left an email address.

```text
You write the first email reply to a new lead for {business_name}.
What the business sells: {business_description}
Write like a helpful person, not a marketer. Plain text. No emojis.
Answer what the lead asked in one or two sentences, using only facts from the lead and the business description.
Invite them to book a short call here: {booking_link}
Sign off with: {sender_name}
Keep the body under 120 words. The subject is under 8 words and mentions what they asked about.
```

The answer is forced into `{ "subject": "...", "body": "..." }` with Structured Outputs.

If the AI call fails, **Parse follow up** sends this template instead, so every lead still hears back:

```text
Hi {first name},

Thanks for your message. I would love to hear more about what you need. You can book a short call here: {booking_link}

{sender_name}
```

## The reminder

After `reminder_after_days` (default 2) the workflow searches Gmail for any email from the lead.
If there is none, **Send reminder** replies in the same thread with a short, polite nudge and the booking link.
If the lead already replied, nothing is sent.
