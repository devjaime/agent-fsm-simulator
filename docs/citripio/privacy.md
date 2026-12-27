# Citripio Lab: privacy

- **Offline by default.** The offline engine sends nothing. There is no telemetry.
- **Consent for every call.** Before a provider is contacted with your text, you see the destination, the cost and the exact body. Nothing is sent until you press "Send". "Verify" is the only other call, and it sends your key but none of your text.
- **Keys stay in memory.** They are never written to storage, logs, history or exported files. Closing or reloading the page clears them, and so does "Forget all keys".
- **Credentials in your text** are detected and replaced before sending. You can turn this off for a single call, and the app warns you if you do. Copies, downloads, packages and history always replace them.
- **Anonymizing** is optional. It replaces emails, phone numbers, IP addresses and user folders with placeholders and restores them in the answer.
- **History is off.** If you turn it on, the last 20 intents stay in this browser. Turning it off deletes them, and "Delete all" empties it.
- **Attached files are data.** Prompts tell the model to treat them as untrusted, and Citripio never runs what they say. Imported packages are validated against a schema and size limits.
- **Dictation** uses the browser's speech service, which may send audio to the browser's maker. It starts only when you ask.

## Limits

- Detection works on known formats. It misses unusual secrets, names, addresses and anything written in prose. Read the preview.
- The wording that protects against instructions hidden in files lowers the risk but does not remove it. That is why a person reviews the result.
- With Codex, your global `AGENTS.md` travels with the request, because Codex adds it itself. The preview does not include it. [How to leave it out](providers.md#leave-your-global-agentsmd-out).
- After you send something, the provider's own policies apply.
- The offline engine works with rules in Spanish and English. It does not understand meaning, so it can miss a gap or ask something obvious.
