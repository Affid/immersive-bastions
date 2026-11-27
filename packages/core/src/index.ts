import "./foundry/globals.ts";
import { extendCompendiumIndex, liveStartEnv } from "./foundry/live-env.ts";
import { registerSettings } from "./foundry/settings.ts";
import { startEarly, startModule } from "./foundry/start.ts";
import { installModule } from "./install.ts";
import { logError } from "./log.ts";

Hooks.once("init", () => {
  registerSettings(game.settings);
  extendCompendiumIndex();
  const env = liveStartEnv(logError);
  startEarly(env);
  installModule({
    game,
    hooks: Hooks,
    onError: logError,
    onReady: () => {
      startModule(env);
    },
  });
});
