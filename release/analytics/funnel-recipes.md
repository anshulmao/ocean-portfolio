# Privacy-conscious event and journey reporting

Use the private PostHog Ocean Portfolio project. All examples use canonical production and a rolling 7-day window; change the window explicitly for a monthly or historical report. Filter suspected bots from base event counts. Journeys are **tab-sessions**, not people, and each milestone is the first observed action per stage/action/surface. Do not join journey IDs to persons or private Supabase intake. No free text or response payload is captured in these new events.

## Funnel definitions

| Question | Stage/action pairs (in order) |
| --- | --- |
| Project discovery → case → external link | projects/viewed → case_rae/clicked → case_rae/entered → project_link/clicked |
| Writing discovery → article → real narration | writing/clicked → writing/entered → article/clicked → article/entered → article_audio/clicked → article_audio/started |
| Reef exploration | ocean/clicked → ocean/entered → dive/started → dive/completed |
| FAQ success | faq/submitted → faq/completed (failure and stop are separate outcomes) |
| Feedback conversion | feedback/opened → feedback/started → feedback/submitted (failure is separate) |

Replace the example project stage for each approved project. A generic project-link click is not proof that the linked service loaded; use base event project_id for case-specific outbound clicks. Likewise, audio “started” means native playback started, not that somebody heard or finished an article. Journey filters use finite properties, not raw paths. Cases entered directly need a separate direct-entry cohort instead of being labelled as navigation failures. Separate stage outcomes are not mutually exclusive across retries.

## HogQL: ordered tab-session funnel

Paste into a private SQL insight, then replace the pairs in the first SELECT with those for each funnel. The sample three-stage funnel measures Writing navigation to article entry. Extend the same first-sequence pattern for additional stages. A missing milestone uses sentinel 1000000 (the real sequence is bounded to 128); later steps must strictly follow earlier ones.

```sql
WITH journeys AS (
  SELECT properties.journey_id AS j,
    min(if(properties.stage='writing' AND properties.action='clicked', toInt64(properties.sequence), 1000000)) AS s1,
    min(if(properties.stage='writing' AND properties.action='entered', toInt64(properties.sequence), 1000000)) AS s2,
    min(if(properties.stage='article' AND properties.action='entered', toInt64(properties.sequence), 1000000)) AS s3
  FROM events
  WHERE event='journey_step' AND timestamp >= now()-INTERVAL 7 DAY
    AND properties.$host='anshulramprasad-portfolio.vercel.app'
    AND properties.schema_version=1 AND notEmpty(properties.journey_id) AND NOT isLikelyBot(properties.$raw_user_agent)
  GROUP BY j
)
SELECT countIf(s1<1000000) AS clicked_writing,
  countIf(s1<s2 AND s2<1000000) AS arrived_writing,
  countIf(s1<s2 AND s2<s3 AND s3<1000000) AS arrived_article
FROM journeys
```

## HogQL: deliberate CTA volumes

Counts event actions, not successful destinations. For historical reporting include the exact production aliases in analytics-privacy.js when appropriate, and exclude preview hosts. Distinguish event volume from sessions. Missing or older event properties mean uninstrumented, not zero activity.

```sql
SELECT properties.action AS action, properties.target_project AS target_project,
  count() AS clicks, uniqExact($session_id) AS sdk_sessions
FROM events
WHERE event='reading_cta_clicked' AND timestamp >= now()-INTERVAL 7 DAY
  AND properties.$host='anshulramprasad-portfolio.vercel.app'
  AND NOT isLikelyBot(properties.$raw_user_agent)
GROUP BY action,target_project ORDER BY clicks DESC
```

## HogQL: engagement and intake event volumes

```sql
SELECT event, count() AS observations, uniqExact($session_id) AS sdk_sessions
FROM events
WHERE event IN ('article_audio_clicked','article_audio_started',
  'faq_question_submitted','faq_answer_completed','faq_answer_failed','faq_answer_cancelled',
  'feedback_started','feedback_submit_attempted','feedback_saved','feedback_submit_failed')
  AND timestamp >= now()-INTERVAL 7 DAY
  AND properties.$host='anshulramprasad-portfolio.vercel.app'
  AND NOT isLikelyBot(properties.$raw_user_agent)
GROUP BY event ORDER BY event
```

## HogQL: adjacent journey milestones (aggregate-only paths)

```sql
WITH ordered AS (
  SELECT properties.journey_id AS j, properties.stage AS stage, properties.action AS action,
    lagInFrame(properties.stage,1,'') OVER (PARTITION BY properties.journey_id ORDER BY toInt64(properties.sequence) ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS previous_stage,
    lagInFrame(properties.action,1,'') OVER (PARTITION BY properties.journey_id ORDER BY toInt64(properties.sequence) ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS previous_action
  FROM events
  WHERE event='journey_step' AND timestamp >= now()-INTERVAL 7 DAY
    AND properties.$host='anshulramprasad-portfolio.vercel.app' AND properties.schema_version=1 AND notEmpty(properties.journey_id) AND NOT isLikelyBot(properties.$raw_user_agent)
)
SELECT previous_stage,previous_action,stage,action,uniqExact(j) AS tab_sessions
FROM ordered WHERE previous_stage!='' GROUP BY previous_stage,previous_action,stage,action
ORDER BY tab_sessions DESC LIMIT 20
```

Show path transitions as an aggregate table or Sankey with counts, not as a replay of individual sessions. Do not treat these as every user action. For session-based funnels the measured denominator is the first stage, not the whole site population. Compare historical and post-release instrumentation separately; telemetry can be lost, filtered or blocked.
