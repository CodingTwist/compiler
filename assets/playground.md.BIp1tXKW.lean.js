import{L as a}from"./chunks/theme.idN_ENuh.js";import{C as o,o as i,c as d,j as e,a as r,E as s,w as p}from"./chunks/framework.ChWm0dj_.js";const g={class:"pg-page"},y=JSON.parse('{"title":"Playground","description":"","frontmatter":{"layout":"page","title":"Playground","sidebar":false},"headers":[],"relativePath":"playground.md","filePath":"playground.md"}'),m={name:"playground.md"},v=Object.assign(m,{setup(u){const l=`import { Datapack, ${a}, Selector, ScoreTarget } from "@helix-mc/helix";

// Edit to recompile. Leave a top-level \`const dp\`.
const dp = new Datapack("game", ${a});
const game = dp.objective("game");

dp.createFunction("load").build(() => {
  game.score(ScoreTarget("#round")).set(0);
});

dp.createFunction("tick").build(() => {
  // Two loops over the same players: the "group" pass merges them into one.
  Selector.allPlayers().forEach(() => game.score(Selector.self()).add(1));
  Selector.allPlayers().forEach((p) => p.say("tick!"));
});
`;return(h,t)=>{const n=o("Playground",!0),c=o("ClientOnly");return i(),d("div",null,[e("div",g,[t[0]||(t[0]=e("p",{class:"pg-intro"},[r(" Helix runs in your browser: edit on the left, and the right shows the exact files it emits. "),e("a",{href:"/guide/getting-started"},"Guide"),r(" * "),e("a",{href:"/api/"},"API")],-1)),s(c,null,{default:p(()=>[s(n,{code:l,height:"calc(100vh - var(--vp-nav-height) - 96px)"})]),_:1})])])}}});export{y as __pageData,v as default};
