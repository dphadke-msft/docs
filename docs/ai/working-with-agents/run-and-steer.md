# Run and steer an agent workflow

*Last updated: December 7, 2026.*

Start with a single-model baseline. Trim unnecessary work before adding a router, then decide when the workflow can continue and when it must stop.

Related pages: [Working with agents](../working-with-agents.md), [Compose an agent workflow](compose.md), [Observing AI systems](../observability.md#195-cost-and-energy-per-request).

## Cut cost without cutting evidence

| What costs you | What to try | What to check |
|---|---|---|
| Instructions and tool descriptions on repeated calls | Keep shared rules short; scope repository rules and load skills, references, and tools only when needed. | Trace what was actually sent. Unused installed components are not necessarily free or necessarily loaded. |
| Long diffs, logs, and tool outputs | Run deterministic checks once. Pass failures and source locations. Retrieve the surrounding excerpt only when needed. | Keep provenance and distinctions such as “not checked” versus “checked and passed.” Never drop evidence just to hit a token target. |
| Old conversation turns | Save a checkpoint with the goal, constraints, findings, and open questions. Use [compaction](../quality-and-agents.md#143-context-engineering-and-retrieval) if old turns crowd out evidence. | Confirm that approvals, required evidence, and unresolved work survived. Do not put credentials in the checkpoint. |
| Recomputing a stable prefix | Keep stable content before varying inputs if the provider supports [prefix caching](../quality-and-agents.md#141-the-agent-loop). | Measure actual hits and prices. Apply your [retention and isolation rules](../security.md#156-serving-tenant-isolation-and-data-leakage) even when caching is available. |
| Long answers, retries, or extra reviewers | Use a compact output schema and a bounded retry policy. Call a reviewer only where it improves the result. | Follow [usage accounting](../observability.md#195-cost-and-energy-per-request) and reconcile the workflow's spend with billed usage. |

See [observability](../observability.md#195-cost-and-energy-per-request) for counters and tracing. Measure the whole workflow, including subagents, repeated context, retries, paid tool calls, and final review.

## Route models by task, not by a global ranking

For the [documentation review](compose.md#build-up-one-documentation-review), first run one model and the same link checker over the full diff. A routed variant can use a less expensive model to organize confirmed link failures and extract candidate claims. Route ambiguous or high-impact claims to a stronger model with the relevant evidence. High-confidence wording from a small model is not a release gate. Prefer observable signals such as a missing citation, conflicting sources, or a failed check.

Compare configurations on the **same fixed set** of revisions with the same available evidence and acceptance rules. Include easy cases, ambiguous claims, and known misses. Don't compare the cheap stage's score against the reviewer stage's score: the reviewer sees a harder subset. A larger model or an additional agent is a change to test, not a guarantee of higher quality [[154]](#ref-154).

For framework wiring, compare [OpenAI handoffs and models](https://openai.github.io/openai-agents-python/handoffs/), [Claude Agent SDK subagents](https://code.claude.com/docs/en/agent-sdk/subagents), and [Google ADK multi-agent systems](https://adk.dev/agents/multi-agents/). These are different patterns: transferring control isn't the same as delegating a scoped task and keeping the original owner. Use the [model selection guide](../models.md#112-trade-offs) to decide which models are eligible for either role.

| Report | How to count it |
|---|---|
| Cost per accepted task | Divide the total bill for all attempted tasks by the number independently accepted. Include failed attempts, escalations, and paid review in the numerator; report human review time separately if it is not priced. If none pass, report spend and zero accepted, not a ratio. |
| Quality and false acceptance | Use reference findings or a blinded human sample to check unsupported claims and missed material issues. Count outputs that the workflow marked done but the independent check rejected. The link checker must not score factual quality. |
| Latency and routing | Record end-to-end latency, including waits and review, alongside retries, escalation rate, and the number stopped incomplete. Report the task mix and the sample size. |

A run can be **completed** without being **accepted**. Report both counts. If routing saves money only by missing more material issues, the comparison should make that visible.

For example, suppose both configurations return 20 reviews. Independent review accepts 19 single-model results at a total cost of $4.00 and 16 routed results at $1.20. The routed run costs about $0.08 per accepted review versus $0.21, but it produces four incorrect completions instead of one. If the requirement is at least 19 accepted reviews out of 20, the routed run fails. These are illustrative numbers, not a model benchmark.

## Steer with checks and budgets

**Automatic steering** is a host decision about what happens next. The model can suggest a step, but the workflow checks permissions, remaining budget, and the acceptance rules before dispatch. Set a shared spend, time, and attempt budget across the parent and delegated roles. Reserve an upper estimate for each proposed call against the remaining spend before it starts, including in-flight work. Track actual usage when it returns. If the host cannot bound spend, describe the threshold as a best-effort stop, not a hard cap.

| Signal | Allowed response |
|---|---|
| Checker fails and the cause is actionable | Retry a bounded number of times using the failure details, if budget remains. For a read-only review, report the finding; do not fix, remove, or publish anything. |
| Evidence conflicts or a material claim is unresolved | Escalate once if the configured route, budget, and data policy permit it. Otherwise pause or hand off. Before sending the brief to another provider, verify data residency, retention, access, and consent requirements. |
| Budget, deadline, or attempt limit reached | Stop starting new work. Cancel in-flight work where supported and report partial results plus what remains. Don't “retry once more” or send the task to a more expensive model. |
| Permission denied, or the requested scope changes | Stop and obtain authorization through the host or hand off to a human. Don't switch tools, models, or identities to work around the denial. |
| All checks pass | Return the result with evidence and unresolved caveats. Only call it accepted if it meets the independent acceptance rules. |

Check that the result still serves the original goal. In the example, hold the diff fixed and account for each required link and material claim. Deleting a broken link or dropping an uncertain claim can make one check green while making the review worse. A handoff should state the original goal and limits, what was checked, the evidence, what failed, and the next allowed action. Persist policy changes only after review and regression tests; an in-run correction is not a new repository rule.

With a $1.00 task cap and $0.95 already spent, a proposed review call reserved at $0.20 cannot start. Return the confirmed findings, mark the unresolved claims, and hand off rather than asking a second model to finish.

**One escalation in the documentation review.** The link checker passes, but the first model cannot resolve which version of a source supports a material claim. If the route is allowed and the budget covers it, pass the reviewer only the claim, file and line, relevant excerpt and source revision, and the required verdict format. Don't pass the whole chat or give the reviewer publishing rights. Record the route reason, elapsed time, and billable usage, then apply the same acceptance rule as in the single-model baseline. If the reviewer still cannot resolve the claim, report it as unresolved rather than passing it on the strength of the link check.

Framework hooks can enforce parts of this policy: see [OpenAI Agents SDK guardrails](https://openai.github.io/openai-agents-python/guardrails/), [Claude Agent SDK hooks](https://code.claude.com/docs/en/agent-sdk/hooks), and [ADK callbacks](https://adk.dev/callbacks/). Check when the callback runs and what it can block; none of these features sets a workflow budget by itself.

## References

<a id="ref-153"></a>

For the former prompt-caching reference, see [the source in Quality and Agents](../quality-and-agents.md#ref-129).

<a id="ref-154"></a>[154] Anthropic, "Building effective agents." <https://www.anthropic.com/research/building-effective-agents>
