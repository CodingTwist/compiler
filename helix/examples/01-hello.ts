// Greets players on join and shows a clickable rules prompt.
import { click, Color, definePack, hover, Selector, text } from "../src";

export default definePack((dp) => {
  const rules = dp.public("rules");
  rules.build((ctx) => {
    ctx.tellraw(Selector.self(), [
      text("Rules\n").color(Color.GOLD).bold(),
      text("1. Be nice\n2. No griefing"),
    ]);
  });

  dp.createFunction("load").build((ctx) => {
    ctx.say("hello pack loaded");
  });

  dp.createFunction("tick").build((ctx) => {
    const newcomers = Selector.allPlayers().notTag("greeted");
    ctx.tellraw(newcomers, [
      text("Welcome! ").color(Color.AQUA),
      text("[read the rules]")
        .color(Color.YELLOW)
        .underlined()
        .onHover(hover.text(text("click me")))
        .onClick(click.suggest("/function example:rules")),
    ]);
    ctx.tag().add(newcomers, "greeted");
  });
});
