# @deepseek-ai/dsh-client-ui-question-rail

English | [中文](README.zh.md)

Web question-navigation overlay. The client plugin registers one `shell.overlay` entry and derives the current session's user questions from the conversation snapshot. It renders a compact pill rail at the right edge, highlights the question nearest the current scroll fraction, exposes each question through the native button tooltip, and scrolls the conversation to the corresponding proportional position when activated.

The plugin reads the current session through `ctx.sessions` and subscribes only while that session is bound. It locates the conversation scrollport through the shared `[data-conversation-scroll]` attribute and owns no durable state, RPC, or message mutation. Removing the plugin withdraws its slot registration; component effects remove their scroll listener when the rendered rail unmounts.

## Model Experience

None, as this browser-side navigation overlay registers nothing model-facing.

#### KV Cache effect

None; the package never assembles model input.

## Known Limitations and Deferred Work

- Navigation maps each question index to an even fraction of the whole scroll range; it does not measure the corresponding message element, so variable-height turns can make a jump approximate.
- The rail depends on the conversation scrollport attribute and the `shell.overlay` slot. A composition that replaces either integration point must provide an equivalent contract.
- Question previews use the browser's native `title` tooltip and have no keyboard-controlled expanded list or localized heading yet.
