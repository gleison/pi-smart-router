import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
  modelKey,
  physicalModels,
  suggestConfiguration,
  TIERS,
  type ConfigurationStore,
  type ModelCandidate,
  type ModelReference,
  type RouterConfiguration,
  type Tier,
} from "./configuration.ts";

const TIER_LABELS: Record<Tier, string> = {
  quick: "rápido",
  balanced: "equilibrado",
  deep: "complexo",
};

function formatModel(model: ModelReference): string {
  return `${model.provider}/${model.id}`;
}

export function describeConfiguration(configuration: RouterConfiguration): string {
  return TIERS.map(tier => `${tier}: ${formatModel(configuration.models[tier])}`).join("\n");
}

async function selectProvider(context: ExtensionContext, models: ModelCandidate[]): Promise<string | undefined> {
  const providers = [...new Set(models.map(model => model.provider))].sort();
  if (providers.length === 1) return providers[0];
  return context.ui.select("Escolha o provedor autorizado para o roteador", providers);
}

async function selectModel(
  context: ExtensionContext,
  tier: Tier,
  models: ModelCandidate[],
  suggested: ModelReference,
): Promise<ModelReference | undefined> {
  const ordered = [...models].sort((left, right) => {
    const leftSuggested = modelKey(left) === modelKey(suggested);
    const rightSuggested = modelKey(right) === modelKey(suggested);
    return Number(rightSuggested) - Number(leftSuggested) || formatModel(left).localeCompare(formatModel(right));
  });
  const labels = ordered.map(model => `${formatModel(model)}${modelKey(model) === modelKey(suggested) ? " (sugerido)" : ""}`);
  const selected = await context.ui.select(`Modelo para trabalho ${TIER_LABELS[tier]}`, labels);
  const index = selected === undefined ? -1 : labels.indexOf(selected);
  return index < 0 ? undefined : { provider: ordered[index].provider, id: ordered[index].id };
}

async function configureModels(context: ExtensionContext, models: ModelCandidate[]): Promise<RouterConfiguration | undefined> {
  const suggestion = suggestConfiguration(models);
  const action = await context.ui.select(
    `Sugestão automática:\n${describeConfiguration(suggestion)}`,
    ["Usar sugestão", "Escolher modelos manualmente"],
  );
  if (action === "Usar sugestão") return suggestion;
  if (action !== "Escolher modelos manualmente") return undefined;
  const configuration: RouterConfiguration = { version: 1, models: { ...suggestion.models } };
  for (const tier of TIERS) {
    const selected = await selectModel(context, tier, models, suggestion.models[tier]);
    if (!selected) return undefined;
    configuration.models[tier] = selected;
  }
  return configuration;
}

export async function runSetup(context: ExtensionContext, store: ConfigurationStore): Promise<void> {
  if (!context.hasUI) throw new Error("/router setup requer uma interface interativa.");
  const available = physicalModels(context.modelRegistry.getAvailable());
  if (!available.length) throw new Error("Nenhum modelo físico autenticado disponível. Use /login.");
  const provider = await selectProvider(context, available);
  if (!provider) return;
  const configuration = await configureModels(context, available.filter(model => model.provider === provider));
  if (!configuration) return;
  const confirmed = await context.ui.confirm(
    "Salvar configuração global do smart-router?",
    `${describeConfiguration(configuration)}\n\nEstes modelos podem receber o histórico da conversa.`,
  );
  if (!confirmed) return;
  await store.save(configuration);
  context.ui.notify("Roteador configurado. Use /router on para ativar.", "info");
}
