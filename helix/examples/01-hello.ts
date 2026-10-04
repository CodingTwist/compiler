// Greets players on join; hovering the prompt shows the rules.
import { Color, definePack, hover, Selector, text } from "../src";

export default definePack((dp) => {
  dp.createFunction("load").build((ctx) => {
    ctx.say("hello pack loaded");
  });

  dp.createFunction("tick").build((ctx) => {
    const newcomers = Selector.allPlayers().notTag("greeted");
    ctx.tellraw(newcomers, [
      text("Welcome! ").color(Color.AQUA),
      text("[rules]")
        .color(Color.YELLOW)
        .underlined()
        .onHover(
          hover.text([
            text("Rules\n").color(Color.GOLD).bold(),
            text("1. Be nice\n2. No griefing"),
          ]),
        ),
    ]);
    ctx.tag().add(newcomers, "greeted");
  });
});
