# Reply language

English | [中文](README.zh.md)

In platform Web and Desktop conversations, the assistant defaults to the language of the user's current question. It answers Chinese questions in Simplified Chinese even when the reference documents, logs or host language are English. Explicit language, translation and formatting requests take priority. Code, commands, identifiers and quotations can stay in their original form.

The Host registers `zhishu:reply-language` as required runtime context after selected knowledge. The session records the guidance even when a preset supplies a complete persona and suppresses optional context. Subagents and requests without a conversation agent receive no such guidance. The model generates the reply directly. The overlay leaves user messages, model output and tool calls unchanged.

After building the workspace, run `node --test docker/tests/reply-language.test.mjs` to check prompt assembly, knowledge selection and plugin disposal. To check a model, ask it to explain an English error in Chinese, then ask for an English translation in the same conversation.
