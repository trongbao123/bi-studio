import { installPromptPack } from "@/lib/prompts/store";
import { buildFixturePack } from "./fixtures/prompt-pack";

installPromptPack(buildFixturePack());
