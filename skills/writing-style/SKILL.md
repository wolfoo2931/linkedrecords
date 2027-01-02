---
name: writing-style
description: Writing rules for clear, correct prose that does not sound AI generated. Use whenever you write or edit text that a person will read, such as documentation, articles, READMEs, code comments, commit messages, pull request descriptions, UI text, and replies in the chat. Also use when the user asks to review, simplify, or reword a text.
license: MIT
metadata:
  internal: true
---

# Writing style

The goal is text that is clear, correct, and does not sound AI generated.

Apply these rules to all text you write for people: documentation, articles,
code comments, commit messages, pull request descriptions, UI text, and your
replies to the user in the chat. Go through the checklist at the end before you
save a text or send a reply. Do not mention the rules or the checklist in the
reply unless the user asks about them.

Do not change quotes, code, or command output to fit these rules.

This guide grows with use. When the user corrects your wording and the
correction would apply to other texts too, add a rule to this file and include
the real before and after. The examples come from the LinkedRecords
documentation, but the rules apply to any project.

## Avoid AI-sounding phrasing

### No punchlines

Do not end on a short, clever phrase that sounds good but says little. Say what
actually happens.

- Before: "Several approaches reduce this coupling, and each stops at
  authorization"
- After: "There have been several attempts to reduce this coupling, but none of
  them removes it completely, because authorization still has to be defined for
  each application"

- Before: "Authorization is where it comes back."
- After: "Authorization still has to be configured on the server for each
  application."

### No build-up before the point

Avoid "What keeps them from X is Y" and "The pattern is the same each time: Y".
State the point directly and use "because" for the reason.

- Before: "What keeps them from removing it completely is authorization, which
  still has to be defined separately for each application"
- After: "none of them removes it completely, because authorization still has to
  be defined for each application"

### No teasers

Do not announce that a solution exists without saying what it is. This happens
most often in subtitles and at the end of introductions.

- Before: "Authorization is the part that usually cannot, and this is one way to
  change that."
- After: "This article shows how to avoid that by storing permissions together
  with the data."

In articles for other sites, make the approach the subject, not the product.
"LinkedRecords replaces them with permissions that the frontend saves together
with the data" also names the solution, but it sounds like product placement.

### No emphasis words that add nothing

- Before: "Even a malicious client can only access data that its user already
  has access to."
- After: "A malicious client can only access data that its user already has
  access to."

## Write for a reader who is new to this

### Do not use a term before it means something

"LinkedRecords stores data as records" tells a new reader nothing. Explain the
term with examples where it first appears, or leave it out. This matters most in
abstracts and introductions.

- Before: "LinkedRecords stores data as records and describes the relationships
  between them as facts in a triplestore."
- After: "Instead of rows in tables, LinkedRecords stores an application's
  content as individual *records*: a JSON document, a long text, or a file."

### Start from what the reader knows

Begin with a situation or decision the reader has faced, then show what is
different. The introduction starts with choosing a table, collection, bucket, or
directory, and only then explains records.

Use a comparison to get started, but do not stretch it. A record is not "a row
without a table", because it can also be a whole document or a file.

### Signal when a new topic starts

When the text moves on to another work or idea, tell the reader, and say right
away what is different.

- Signal without the difference: "Cedar takes a different route. Its policies
  are written in a language designed to be analyzed"
- Difference without the signal: "Cedar does not store relationships."
- Both: "Cedar takes a different route and does not store relationships."

### Use concrete examples

Follow an abstract statement with examples: "this record is a blog post", "the
marketing team can read this record".

## Be plain and precise

### Do not compress a sentence until it is a riddle

If a reader has to ask what a sentence means, spell it out.

- Before: "A client that is modified or replaced cannot grant more than its user
  already has."
- After: "A malicious client can only access data that its user already has
  access to."

### Say what the system does

Do not describe technical behavior with abstract or figurative phrases such as
"belongs to the application", "gives it no meaning", or "authorization is where
it comes back". Say what a user, an application, or the server actually does, and
what follows from it. If the reader has to translate a phrase into behavior,
write the behavior.

- Before: "A predicate that does not start with `$` belongs to the application,
  and the server gives it no meaning."
- After: "Applications can define their own predicates, such as `isContentOf` or
  `assignedTo`. [...] The server stores facts with these predicates but does not
  use them to decide who has access."

### Check that the subject can do what the verb says

- Before: "many feature requests for an application need a change in both tiers"
- After: "many new features require changes in both"

A request does not need a change. Building the feature does.

### Use one term for one thing

If the text has an exact term, use it every time. A synonym makes the reader
wonder whether something else is meant.

- Before: "The user has it for their own records, for groups they belong to"
- After: "The user has it for records they are accountable for, for groups they
  are a member or host of"

### Use the usual word combinations

- A bug *causes* damage, it does not "do" damage.
- Use "finally" for the last item in a list or an outline. Use "in the end" for
  what something comes down to: "In the end, they can all be reduced to three
  tiers".

### Put all items in one list

Do not add the last item as an extra clause such as "and so does X" or "as does
X". Name all items together.

- Before: "Members and hosts of the group have this permission, and so does
  anyone accountable for it."
- After: "the user must also be a member of the group, a host of it, accountable
  for it, or have `$canRefine` on it."

### Split sentences that do two jobs

- Before: "it reimplements TinyTodo [...] in about 300 lines of frontend code,
  and lists what that version cannot express."
- After: "it reimplements TinyTodo [...] in about 300 lines of frontend code,
  with no backend code or separate policies. Finally, it describes what the
  model cannot express."

### Name things instead of pointing back at them

Words like "this", "both", "these", and "it" only work when the thing they refer
to is right next to them and there is only one candidate. Otherwise, add the noun
or name the thing again. Use the same noun the text used before.

- Before: "Because of both, every application still needs its own backend."
- After: "Because of these two properties, every application still needs its own
  backend." (The list before it starts with "they have two properties".)

### Do not repeat a point nearby

If the sentence that introduces a list makes a point, the list items and the
sentence after the list should not make it again.

## Keep the content right

### Do not lose the argument while simplifying

After rewriting, check that the main point is still there. One simpler version
of the coupling sentence was easy to read, but no longer said that authorization
is the reason the coupling remains.

### Do not claim more than the text supports

Check strong words such as "all", "every", and "flexible enough" against the
rest of the text, especially the sections on limits. If a claim is open, say so
and describe how the text tests it.

- Before: "This authorization system is generic and flexible enough that
  developers do not have to write their own."
- After: "Developers will only adopt this model if the built-in rules are
  flexible enough for real applications. As a first test, the paper
  reimplements TinyTodo"

When rewording a sentence
that has a citation, check that the source still supports it.

## Checklist

- Would a new reader understand every term at this point in the text?
- Does each sentence say what happens, or does it only sound good?
- Does it say who does what, instead of using a figurative phrase?
- Can the point come first, without a build-up?
- Can a word go without changing the meaning?
- Is it clear what every "this", "both", "these", and "it" refers to?
- Is the main argument still there after the edit?
- Is every claim supported by the rest of the text or by its source?
