import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFileConfigurationStore, modelKey, physicalModels, suggestConfiguration } from "../configuration.ts";
import { assess, chooseRoute } from "../policy.ts";

function model(provider, id, contextWindow = 272_000) {
  return { provider, id, api: "test-api", name: id, input: ["text", "image"], reasoning: true,
    contextWindow, cost: { input: 0, output: 0 } };
}
const models = [model("alpha", "flash"), model("alpha", "pro", 500_000), model("beta", "opus", 500_000)];
const configuration = { version: 1, models: { quick: models[0], balanced: models[1], deep: models[2] } };
function request(text = "Crie um botão", extra = {}) {
  return { reason: "user", thinkingLevel: "medium", messages: [{ role: "user", content: text }], ...extra };
}
function context(available = models, tokens = 5000) {
  return { modelRegistry: { getAvailable: () => available }, getContextUsage: () => ({ tokens }) };
}
function route(input, ctx = context(), config = configuration) {
  return chooseRoute(input, ctx, config);
}

test("classifica tarefas e preserva risco no perfil econômico", () => {
  assert.equal(assess("Olá!", "medium").tier, "quick");
  assert.equal(assess("Crie um botão", "medium").tier, "balanced");
  for (const text of ["Revise a segurança", "Refatore a arquitetura", "Não funcionou", "Fix race condition", "Migração do banco"]) {
    assert.equal(assess(text, "low").tier, "deep", text);
  }
  assert.equal(assess("Olá", "high").tier, "deep");
  assert.equal(assess("Continue", "medium", "deep").tier, "deep");
});

test("sugere modelos físicos sem depender de provedor", () => {
  const virtual = { ...model("virtual", "opus"), api: "pi-virtual" };
  const suggestion = suggestConfiguration([...models, virtual]);
  assert.equal(suggestion.models.quick.id, "flash");
  assert.equal(suggestion.models.balanced.id, "pro");
  assert.equal(suggestion.models.deep.id, "opus");
  assert.equal(physicalModels([virtual]).length, 0);
  assert.throws(() => suggestConfiguration([virtual]), /Nenhum modelo físico/);
});

test("modelo único pode atender todos os níveis", () => {
  const suggestion = suggestConfiguration([models[0]]);
  assert.deepEqual(suggestion.models.quick, suggestion.models.deep);
});

test("despacha entre provedores somente quando explicitamente configurados", () => {
  assert.equal(route(request("Olá")).model.id, "flash");
  assert.equal(route(request()).model.id, "pro");
  assert.equal(route(request("Analise a arquitetura")).model.provider, "beta");
  assert.throws(() => route(request(), context([model("other", "flash")])), /nenhum modelo configurado/);
});

test("preserva modelo e esforço durante ferramentas e retries comuns", () => {
  const previous = { model: models[0], thinkingLevel: "low" };
  assert.equal(route(request("", { reason: "continuation", previous })).model, previous.model);
  const failed = { ...previous, message: { errorMessage: "ordinary error" } };
  assert.equal(route(request("", { reason: "retry", failed })).thinkingLevel, "low");
});

test("retry recuperável exclui identidade completa e não repete alternativa", () => {
  const first = route(request("Olá"));
  const retry = route(request("Olá", { reason: "retry", state: first.state, failed: { ...first, message: { errorMessage: "429" } } }));
  assert.equal(retry.model.id, "pro");
  const again = route(request("Olá", { reason: "retry", state: retry.state, failed: { ...retry, message: { errorMessage: "503" } } }));
  assert.equal(again.model.id, "opus");
  assert.deepEqual(again.state.excluded, [modelKey(first.model), modelKey(retry.model)]);
});

test("modelos homônimos de provedores diferentes não colidem", () => {
  const first = model("alpha", "same");
  const second = model("beta", "same");
  const config = { version: 1, models: { quick: first, balanced: second, deep: second } };
  const retry = route(request("Olá", { reason: "retry", failed: { model: first, message: { errorMessage: "429" } } }), context([first, second]), config);
  assert.equal(retry.model.provider, "beta");
});

test("contexto longo e imagens filtram candidatos", () => {
  assert.equal(route(request("Olá"), context(models, 300_000)).model.id, "pro");
  const textOnly = [{ ...models[0], input: ["text"] }, ...models.slice(1)];
  const messages = [{ role: "user", content: [{ type: "image", data: "x", mimeType: "image/png" }] }];
  assert.equal(route(request("", { messages }), context(textOnly)).model.id, "pro");
});

test("faltas de credencial, cancelamento e requisições diretas", () => {
  assert.throws(() => route(request(), context([])), /nenhum modelo configurado/);
  assert.throws(() => route(request("", { signal: AbortSignal.abort() })));
  assert.equal(route(request("", { reason: "direct" })).model.id, "pro");
});

test("configuração é persistida, validada e não depende do diretório do projeto", async () => {
  const directory = await mkdtemp(join(tmpdir(), "smart-router-"));
  const path = join(directory, "config.json");
  const store = createFileConfigurationStore(path);
  try {
    assert.equal(await store.load(), undefined);
    await store.save(configuration);
    assert.deepEqual(await store.load(), configuration);
    assert.equal(JSON.parse(await readFile(path, "utf8")).version, 1);
    await writeFile(path, JSON.stringify({ version: 999 }));
    await assert.rejects(store.load(), /inválida/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
