---
layout: page
title: Playground
sidebar: false
---

<script setup>
import { LATEST } from "./.vitepress/playground/versions";

const code = `import { Datapack, ${LATEST}, Selector, ScoreTarget } from "@helix-mc/helix";

// Edit to recompile. Leave a top-level \`const dp\`.
const dp = new Datapack("game", ${LATEST});
const game = dp.objective("game");

dp.createFunction("load").build(() => {
  game.score(ScoreTarget("#round")).set(0);
});

dp.createFunction("tick").build(() => {
  // Two loops over the same players: the "group" pass merges them into one.
  Selector.allPlayers().forEach(() => game.score(Selector.self()).add(1));
  Selector.allPlayers().forEach((p) => p.say("tick!"));
});
`;
</script>

<div class="pg-page">
  <p class="pg-intro">
    Helix runs in your browser: edit on the left, and the right shows the exact files it emits.
    <a href="/guide/getting-started">Guide</a> * <a href="/api/">API</a>
  </p>
  <ClientOnly>
    <Playground :code="code" height="calc(100vh - var(--vp-nav-height) - 96px)" />
  </ClientOnly>
</div>

<style>
.pg-page {
  max-width: 1800px;
  margin: 0 auto;
  padding: 16px 24px 24px;
}
.pg-intro {
  margin: 0 0 12px;
  font-size: 14px;
  color: var(--vp-c-text-2);
}
.pg-intro a {
  color: var(--vp-c-brand-1);
  margin-left: 8px;
}
</style>
