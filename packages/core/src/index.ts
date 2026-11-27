import "./foundry/globals.ts";
import { installModule } from "./install.ts";
import { logError } from "./log.ts";

Hooks.once("init", () => {
  installModule({ game, hooks: Hooks, onError: logError });
});
