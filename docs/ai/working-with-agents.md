# Working with Agents

*Last updated: December 7, 2026.*

Choose how to give an agent a task, turn repeated work into a workflow, and test whether the result improves.

Related pages: [AI fundamentals](basics.md), [History of AI](history.md), [Hardware and scaling](hardware-and-scaling.md), [Models](models.md), [Serving and post-training](serving-and-post-training.md), [Quality and agents](quality-and-agents.md), [Securing AI systems](security.md), [Observing AI systems](observability.md), [Glossary](glossary.md).

<details markdown="1">
<summary>Contents</summary>

- [Appendix D. Writing effective prompts, instructions and skills](#appendix-d-writing-effective-prompts-instructions-and-skills)
  - [D.1 Define what good looks like](#d1-define-what-good-looks-like)
  - [D.2 Write a prompt](#d2-write-a-prompt)
  - [D.3 Write repository instructions](#d3-write-repository-instructions)
  - [D.4 Write a skill](#d4-write-a-skill)
  - [D.5 Test and revise](#d5-test-and-revise)
  - [D.6 Fix common failures](#d6-fix-common-failures)
- [References](#references)

</details>

Use the smallest component that solves the problem:

| If you need… | Use… |
|---|---|
| An answer or action for this request | A task prompt |
| A rule that applies across tasks or files | Scoped instructions |
| A procedure the agent should reuse | A skill |
| A distinct role with its own brief, context, or tool permissions | A configured agent |
| A way to install and update a set of components together | A plugin |

[Compose an agent workflow](working-with-agents/compose.md) follows one documentation review from a prompt to a reusable workflow and explains who calls and authorizes MCP tools. [Run and steer an agent workflow](working-with-agents/run-and-steer.md) uses the same example to compare models, reduce token cost, and decide when to retry, escalate, or stop.

## Appendix D. Writing effective prompts, instructions and skills

This appendix explains how to write and test the individual components. Read [What goes where](working-with-agents/compose.md#what-goes-where) if you are deciding which component to use. Check your host's documentation for file names, loading rules, and precedence.

### D.1 Define what good looks like

Write the test before the text. Prompt guidance from Anthropic assumes you already have success criteria, a way to test against them, and a first draft [[80]](#ref-80).

1. List three to five tasks that represent the work. Include at least one that has failed before.
2. For each task, write what a correct result contains. Use checks that you can repeat, such as "the commit message names the changed module" or "the test command exits with status 0".
3. Run the tasks without your new text. That result is the baseline. Anthropic recommends this order for skills: find the gaps first, then write just enough to close them [[74]](#ref-74).

The same request can give different results on different runs, because generation is probabilistic [[79]](#ref-79). Run each task more than once before you decide that a change helped.

### D.2 Write a prompt

A prompt is the request for one task. Apply these steps in order.

1. **State the task, the inputs, and the form of the output.** Anthropic suggests a test: give the prompt to a colleague who lacks the context. If that colleague would be confused, the model will be too [[78]](#ref-78).
2. **Give the reason behind a constraint.** "Never use ellipses" is a rule. "A text-to-speech engine will read this aloud and cannot pronounce ellipses" is a rule with a reason, and the model can apply the reason to cases you did not list [[78]](#ref-78).
3. **Number the steps when order or completeness matters.** Use a plain list for anything else [[78]](#ref-78).
4. **Show examples.** Anthropic recommends three to five that are relevant to the real task and varied enough that the model does not copy an unintended pattern. Mark them so the model can tell them from instructions [[78]](#ref-78).
5. **Separate instructions from data.** Put documents, tool results, and user input in clearly labeled blocks [[78]](#ref-78). Labels help the model read the prompt. They do not make untrusted text safe (section [15.3](security.md#153-applications-and-agents-prompt-injection-and-excessive-agency)).
6. **Retest when the model changes.** A technique measured on one model may not hold on another [[78]](#ref-78), and equivalent formats can change results (section [12.3](quality-and-agents.md#123-input-time-determinants-prompt-and-context)).

### D.3 Write repository instructions

Repository instructions tell an agent what it cannot infer from the code. GitHub suggests covering the project overview, the tech stack, coding guidelines, and the project structure [[79]](#ref-79). A file for a firmware repository might begin like this:

```markdown
# Build and test

- Build: `make -j8`. Run it before every commit.
- Test: `make test`. All tests must pass.
- Lint: `make lint`. Do not edit files in `build/`.

# Layout

- `src/`: C sources. One directory per subsystem.
- `tests/`: unit tests. Add a test for every bug fix.
```

Use these rules:

- **Write exact commands.** The `AGENTS.md` examples list setup, test, and code-style commands directly [[77]](#ref-77). GitHub's sample prompt for generating a file asks for commands that were validated by running them [[76]](#ref-76).
- **Keep the file short and general.** GitHub's sample prompt limits the file to two pages and asks that it not be specific to one task [[76]](#ref-76). Instructions add tokens to each model request that includes them. Inspect what your host sends, and delete a line if the agent gets the behavior right without it.
- **Scope rules to the files they govern.** GitHub supports path-specific instruction files in addition to a repository-wide file. For `AGENTS.md`, the nearest file in the directory tree takes precedence [[76]](#ref-76).
- **Prefer scripts to prose.** GitHub's example guidelines include "use scripts to perform actions when available" [[79]](#ref-79). For a rule that a linter already enforces, name the lint command instead of restating the rule.
- **Ship an imperfect file and revise it.** GitHub's advice is that an imperfect file delivers more than none, and that the file should change over time like documentation [[79]](#ref-79).
- **Keep secrets out.** The file is read by the model and stored with the repository (section [15.2](security.md#152-model-alignment-jailbreaks-and-poisoning)).

### D.4 Write a skill

A skill is a folder with a `SKILL.md` file [[75]](#ref-75). Two parts matter most: the description, which decides whether the skill is used, and the body, which decides whether it works.

**Description.** The description must say what the skill does and when to use it. The model uses it to pick one skill from many [[74]](#ref-74). Write it in the third person, because it is injected into the system prompt [[74]](#ref-74). The specification limits it to 1,024 characters [[75]](#ref-75).

```yaml
# Weak
description: Helps with PDFs.

# Better
description: Extracts text and tables from PDF files, fills forms, and merges documents. Use when the user mentions PDFs, forms, or document extraction.
```

**Body.** Follow these rules:

1. **Add only what the model does not already know.** Ask of each paragraph whether it justifies its token cost [[74]](#ref-74).
2. **Keep `SKILL.md` under 500 lines.** The specification recommends fewer than 5,000 tokens for the body [[75]](#ref-75). Move detail into reference files that the model opens when needed.
3. **Keep references one level deep.** When files link to other files, the model may read only part of the last one. Add a table of contents to reference files longer than 100 lines [[74]](#ref-74).
4. **Match the freedom to the risk.** Give exact commands for fragile operations. Give goals and heuristics where several approaches work [[74]](#ref-74).
5. **Put deterministic work in scripts.** Anthropic's example skill layout marks scripts as run, not loaded, so the script code does not enter the context [[74]](#ref-74). Give scripts clear error messages [[75]](#ref-75).
6. **Use a checklist and a validation loop for multistep work.** The pattern is: run the validator, fix the errors, and repeat until it passes [[74]](#ref-74).
7. **Use one term for each thing, and leave out dates.** Text such as "before August 2025, use the old API" becomes wrong. Move legacy details to a clearly labeled section [[74]](#ref-74).
8. **Validate the format.** The specification's reference library checks the frontmatter with `skills-ref validate ./my-skill` [[75]](#ref-75).

Test the skill on every model you plan to use. A skill that works on a larger model may need more detail for a smaller one, and may over-explain for the larger one [[74]](#ref-74).

### D.5 Test and revise

Treat each edit as a change that needs a regression test.

1. Run the tasks from [D.1](#d1-define-what-good-looks-like) with your text in place. Run each one more than once.
2. For each failure, inspect the context before you edit anything. Which instruction files loaded? Which skill did the model choose? What did each tool return? The cause is often in an item the model should not have seen, or in one that never loaded (section [12.5](quality-and-agents.md#125-degradation-modes)).
3. Change one thing.
4. Rerun every task, not only the one that failed. A fix for one task can break another.
5. Keep the change only if results beat the baseline. Remove text that does not change them.
6. Pin the model version, and rerun the tasks whenever the model, the skill, or the instructions change (section [12.6](quality-and-agents.md#126-measuring-and-controlling-quality)).

### D.6 Fix common failures

| **Symptom** | **Likely cause** | **Fix** |
|----|----|----|
| The agent ignores a rule | The rule is buried in a long file, or two rules conflict | Shorten the file, state the rule as an exact command, and scope it to the files it governs [[76]](#ref-76) |
| A skill never activates | The host did not discover it, or it was discovered but not selected | Check that it is enabled, discovered, selected, and loaded in that order. Rewrite its description only if selection is the problem [[74]](#ref-74). See [the workflow example](working-with-agents/compose.md#build-up-one-documentation-review). |
| A skill activates on the wrong task | The description is too broad | Narrow it with specific contexts and terms [[74]](#ref-74) |
| The agent reads only part of a reference | References are nested, or the file is long | Link every reference from `SKILL.md` and add a table of contents [[74]](#ref-74) |
| Output format varies between runs | The prompt describes the format but shows none | Add a template or three to five examples [[74]](#ref-74) [[78]](#ref-78) |
| A prompt works on one model and fails on another | The wording was tuned to one model | Retest on each model you use [[74]](#ref-74) [[78]](#ref-78) |

## References

<a id="ref-74"></a>[74] Anthropic, "Skill authoring best practices." <https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices>

<a id="ref-75"></a>[75] Agent Skills, "Specification." <https://agentskills.io/specification>

<a id="ref-76"></a>[76] GitHub Docs, "Adding repository custom instructions for GitHub Copilot." <https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/add-custom-instructions/add-repository-instructions>

<a id="ref-77"></a>[77] "AGENTS.md: a simple, open format for guiding coding agents." <https://agents.md>

<a id="ref-78"></a>[78] Anthropic, "Prompting best practices." <https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices>

<a id="ref-79"></a>[79] Harrison, "5 tips for writing better custom instructions for Copilot," GitHub Blog, September 2025 (updated June 2026). <https://github.blog/ai-and-ml/github-copilot/5-tips-for-writing-better-custom-instructions-for-copilot/>

<a id="ref-80"></a>[80] Anthropic, "Prompt engineering overview." <https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/overview>
