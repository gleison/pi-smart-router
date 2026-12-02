import { join } from "node:path";
import { getAgentDir, type ExtensionAPI, type ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import { createFileConfigurationStore, type ConfigurationStore } from "./configuration.ts";
import { assess, chooseRoute, type RouterState } from "./policy.ts";
import { describeConfiguration, runSetup } from "./setup.ts";

const USAGE = "/router setup | on | status | models | test <pedido>";

function notify(context: ExtensionCommandContext, message: string, type: "info" | "error" = "info"): void {
  if (context.hasUI) context.ui.notify(message, type);
  else console.log(message);
}

async function activate(pi: ExtensionAPI, context: ExtensionCommandContext, store: ConfigurationStore): Promise<void> {
  if (!await store.load()) throw new Error("Configure primeiro com /router setup.");
  const model = context.modelRegistry.find("smart", "auto");
  if (!model || !await pi.setModel(model)) throw new Error("smart/auto indisponível. Execute /reload.");
  pi.setThinkingLevel("medium");
  notify(context, "smart/auto ativado. /thinking: low = economia; medium = automático; high = qualidade.");
}

async function showModels(context: ExtensionCommandContext, store: ConfigurationStore): Promise<void> {
  const configuration = await store.load();
  if (!configuration) throw new Error("Roteador não configurado. Execute /router setup.");
  const available = context.modelRegistry.getAvailable();
  const lines = describeConfiguration(configuration).split("\n");
  const tiers = ["quick", "balanced", "deep"] as const;
  notify(context, lines.map((line, index) => {
    const reference = configuration.models[tiers[index]];
    const usable = available.some(model => model.api !== "pi-virtual" && model.provider === reference.provider && model.id === reference.id);
    return `${line}${usable ? "" : " (indisponível)"}`;
  }).join("\n"));
}

export default function (pi: ExtensionAPI): void {
  const store = createFileConfigurationStore(join(getAgentDir(), "smart-router.json"));
  let lastRoute: string | undefined;

  pi.registerVirtualModel<RouterState>({
    provider: "smart",
    id: "auto",
    name: "Smart Auto",
    thinkingLevels: ["low", "medium", "high"],
    input: ["text", "image"],
    async route(request, context) {
      const configuration = await store.load();
      if (!configuration) throw new Error("smart/auto não configurado. Execute /router setup.");
      const route = chooseRoute(request, context, configuration);
      if (request.reason !== "direct") {
        const reason = route.state?.why ?? "continuação com o mesmo modelo";
        lastRoute = `${route.model.provider}/${route.model.id} · ${route.thinkingLevel}\nMotivo: ${reason}`;
        if (context.hasUI) context.ui.setStatus("smart-router", `smart: ${route.state?.tier ?? "continuação"}`);
      }
      return route;
    },
  });

  pi.on("model_select", (_event, context) => {
    if (context.model?.provider !== "smart" && context.hasUI) context.ui.setStatus("smart-router", undefined);
  });

  pi.registerCommand("router", {
    description: "Configurar e inspecionar o roteador inteligente",
    async handler(args, context) {
      const [action = "status", ...words] = args.trim().split(/\s+/).filter(Boolean);
      try {
        if (action === "setup") return await runSetup(context, store);
        if (action === "on") return await activate(pi, context, store);
        if (action === "models") return await showModels(context, store);
        if (action === "test" && words.length) {
          const result = assess(words.join(" "), context.thinkingLevel);
          return notify(context, `Prévia: ${result.tier}\nMotivo: ${result.why}\nSem chamada de API; despacho real também considera configuração, contexto e imagens.`);
        }
        if (action === "status") {
          return notify(context, `Seleção: ${context.model?.provider}/${context.model?.id}\n${lastRoute ?? "Nenhum despacho observado desde o carregamento."}\n${USAGE}`);
        }
        notify(context, USAGE);
      } catch (error) {
        notify(context, error instanceof Error ? error.message : String(error), "error");
      }
    },
  });
}
