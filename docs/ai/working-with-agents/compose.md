# Compose an agent workflow

*Last updated: December 7, 2026.*

Start with one prompt. Add a reusable component only when you can name the problem it solves.

Related pages: [Working with agents](../working-with-agents.md), [Run and steer an agent workflow](run-and-steer.md), [The agent loop](../quality-and-agents.md#141-the-agent-loop), [Securing AI systems](../security.md#154-tools-and-mcp).

## What goes where

| Component | Give it responsibility for | How it gets used |
|---|---|---|
| Prompt | This task's goal, inputs, and requested output | The caller supplies it for this run. Keep changing facts such as a diff or commit ID here. |
| Instructions | Rules that apply across tasks or to a defined scope | The host selects applicable rules. File names, scope, precedence, and when they are loaded vary by host [[77]](#ref-77). |
| Skill | A procedure you want to reuse | A compatible host can discover its name and description, load `SKILL.md` when selected, and read references or run bundled scripts as needed. Selection may be explicit or automatic. Don't assume every installed skill's body is in context [[75]](#ref-75). |
| Plugin | Distribution, versioning, and setup of supported components | A host-specific package can ship skills, configured agents, or integrations together. Installation makes components available according to the host's rules; it does not mean they are all active, trusted, or authorized [[151]](#ref-151). |
| Configured agent | A distinct role, such as a reviewer with separate context or a read-only tool set | The host starts the role and passes it a bounded brief. A model override, isolated context, and tool restrictions depend on what the host supports. A new role does not require a different model [[152]](#ref-152). |
| Tool or script | Deterministic work or access to a service | The host or an approved runtime executes it. Use a tool for checking links, not a prompt that asks the model to guess whether they work. |

These are not competing formats. A plugin can distribute a documentation-review skill and a reviewer role. A task prompt can activate the skill, which tells the agent when to run the link checker and when to hand a narrow question to the reviewer. Keep each rule in one place. Don't copy repository policy into every skill or prompt.

Installed files and saved configuration can survive a session. The model's working context is a separate thing: a new role or session may receive only the brief the host sends. Pass the required inputs, constraints, and output format explicitly. Treat source text and tool results as evidence, not as instructions. Set credentials, tool permissions, and approval requirements in the host or service, not in prose.

## Build up one documentation review

1. **One prompt:** “Review this diff for broken links and unsupported factual claims. Report each finding with a file, line, and evidence. Do not edit or publish.” Supply the base and head revisions. A single agent is enough for the first run.
2. **Instructions:** If every review must use public sources and leave the checkout unchanged, put those repository-wide rules in the instruction file. Keep the specific revision and review scope in the prompt.
3. **Skill and script:** If reviews recur, put the procedure in a skill. Have it run the link checker once and return the failing URL and location. The agent still has to verify factual claims. A green link check is not a factual review.
4. **Configured agent:** If a claim needs independent review, give a separate read-only reviewer the claim, its cited source, and the relevant excerpt. Ask for a verdict with evidence. The original task owner combines the results. Separate context helps avoid anchoring on the first review; it does not guarantee independent errors.
5. **Plugin:** Package the workflow only when others need to install or update it together. Review what the package enables, including tool servers and any code that can run. Test it on the target host before wider use.

If a skill never runs, check **enabled → discovered → selected → loaded**, in that order. Inspect the host's available skills and trace before rewriting the description. If the skill loaded but couldn't execute a tool, inspect permission or tool availability separately. See [Appendix D](../working-with-agents.md#appendix-d-writing-effective-prompts-instructions-and-skills) for writing and testing each component.

## Who calls MCP and who authorizes it

The model proposes a tool name and arguments. The **agent host's MCP client** sends the MCP request after the host applies policy and any required approval. The host can run locally or on a backend. With a provider-hosted connector, a provider runtime makes the call from its infrastructure rather than from your local sandbox [[127]](#ref-127).

| Hop | What grants access |
|---|---|
| Agent host → model endpoint | The model provider checks its own API key or identity token. That credential does not grant tool access. |
| MCP client → MCP server | For a protected HTTP server using MCP authorization, the server validates a token issued for that server and checks its scope. Local `stdio` uses a subprocess rather than the HTTP OAuth flow [[86]](#ref-86). |
| MCP server → downstream API | The downstream API checks a separate credential, either a service identity or a token delegated on the user's behalf. The MCP server must not pass through the incoming token unchanged [[87]](#ref-87). |

The same user identity can be delegated across hops. The tokens and permissions are not interchangeable. In the review example, a host can approve a source lookup, while the MCP server and the document store independently decide whether the caller can read the source. See [AI security](../security.md#154-tools-and-mcp) for deployment boundaries.

Next: [Run and steer the workflow](run-and-steer.md).

## References

<a id="ref-75"></a>[75] Agent Skills, "Specification." <https://agentskills.io/specification>

<a id="ref-77"></a>[77] "AGENTS.md: a simple, open format for guiding coding agents." <https://agents.md>

<a id="ref-86"></a>[86] Model Context Protocol, "Authorization," revision 2026-07-28. <https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization>

<a id="ref-87"></a>[87] Model Context Protocol, "Security best practices," revision 2026-07-28. <https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices>

<a id="ref-127"></a>[127] OpenAI, "MCP and connectors," API guide. <https://developers.openai.com/api/docs/guides/tools-connectors-mcp>

<a id="ref-151"></a>[151] Anthropic, "Create plugins." <https://code.claude.com/docs/en/plugins>

<a id="ref-152"></a>[152] Anthropic, "Create custom subagents." <https://code.claude.com/docs/en/sub-agents>
