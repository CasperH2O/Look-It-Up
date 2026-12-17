# Look It Up

Ask Jibo a question and he looks up the answer on the internet. While he searches, the earth turns under a magnifying glass; then he tells you what he found in a few sentences.

![Look It Up: the earth under a magnifying glass, powered by Brave](banner.png)

**POWERED BY BRAVE**

Look It Up needs BEam 3.2.0 or newer, an internet connection and your own Brave Search API key.

## Getting started

1. Make an account at api-dashboard.search.brave.com, choose the **Answers** plan and make a key that may use **Answers**. Brave asks for a credit card, also for the free credit.
2. In BEacon, open **Settings** under Look It Up and paste the key in **Brave API key**.
3. Tap **Look It Up** in Jibo's menu and ask your question when he says "What do you want to know?".

## Asking by voice

Say "Hey Jibo" and then one of these, with what you want to know right after it:

- "search the internet for ..."
- "search on the internet for ..."
- "search online for ..."
- "search for ..."

For example: "Hey Jibo, search the internet for the king of Spain." If Jibo does not understand a short question, use "search the internet for ...": words such as "back", "next" and "stop" are also commands of his own. You can also pause after "search the internet for", or say only "search online" or "search the internet", and Jibo asks what you want to know. It needs Jibo to hear you through his cloud. Swipe down to stop at any time.

## What it costs

Every question is a paid request on your own Brave account, about 5 cents. Brave gives $5 of free credit a month, which covers about 90 questions, or 3 a day. Prices can change; Brave's website has the current ones.

- **Questions per day** in Settings is the most Jibo asks in a day, 5 unless you change it. If Jibo asks 5 every day, that is about $8 a month, so more than the free credit.
- Jibo tells you when about 80% of the month's free credit is used, and again when it is gone. He counts what his own questions cost, so other uses of the same key are not in it. After that he keeps answering.
- For a hard limit, set a spending limit in Brave's dashboard.

## Good to know

- Answers are written by Brave's AI from web pages. They can be wrong or out of date, so check anything important.
- Now and then Brave gives an answer without a source. Jibo then says so before the answer. Asking again can bring one with a source, and counts as a new question.
- **Safe search** is on and keeps adult results out. You can switch it off in Settings.
- **Run all the time** is off. Switch it on in Settings only if another skill asks for it, and restart Jibo: that skill can then look something up without opening Look It Up.
- Jibo asks and answers in English, also when another skill passes on a question in another language.

## Privacy

- Your question goes to Brave with your key, your safe search choice, the language and country (English, United States) and a request for a short answer. No names, pictures or sound go with it. Brave's own privacy policy says what Brave does with questions.
- Jibo's cloud turns what you say into text, as it does for everything you ask him.
- Look It Up does not save your questions or the answers. It remembers the last few answers that had a source for five minutes, so asking again is free, and keeps a small count of questions and cost. Jibo's own software does write what he hears and says to his system log, which is overwritten after a while.
- The key is kept on Jibo, and BEacon's Settings shows it as plain text to anyone on your home network.

## Permissions

- **Microphone:** to hear your question after "What do you want to know?".
- **Background:** only for the setting **Run all the time**. BEacon asks for it at the installation, also while that setting is off; then nothing keeps running.

## For other skills

Another skill can ask a question through Look It Up, with your key and within your daily limit. To do that without opening Look It Up it needs **Run all the time**. DEVELOPMENT.md explains how.

Look It Up is not made or endorsed by Brave. The map of the earth is made from Natural Earth data.

## Licence

MIT (see LICENSE).
