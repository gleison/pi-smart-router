# Pi Smart Router

Um pacote do Pi que registra o modelo virtual `smart/auto`. Ele classifica cada pedido com regras locais e escolhe um dos modelos físicos configurados para trabalho rápido, equilibrado ou complexo.

## Instalação

Na raiz deste projeto, execute:

```sh
pi install "$PWD"
```

O Pi registra o caminho absoluto do projeto nas suas configurações globais e carrega os arquivos daqui, sem copiá-los. Mantenha o projeto nesse caminho. Para instalar apenas neste projeto, use `pi install -l "$PWD"` e confie no projeto quando o Pi solicitar. Consulte `pi list` para inspecionar pacotes.

Em uma sessão Pi já aberta, execute `/reload`. Depois:

```text
/router setup
/router on
```

Para remover o pacote, execute `pi remove /caminho/absoluto/para/pi-smart-router` (adicione `-l` para instalação local). A configuração salva do roteador permanece no diretório do agente e pode ser removida separadamente.

## Autoconfiguração

`/router setup` lista os modelos físicos disponíveis e autenticados no Pi. Se houver mais de um provedor, pede que você escolha **um**; o roteador não mistura provedores automaticamente. Em seguida, sugere um modelo para cada nível. Você pode aceitar a sugestão ou escolher os três manualmente. Antes de salvar, o comando pede confirmação e mostra os modelos que poderão receber o histórico da conversa. Cancelar em qualquer etapa preserva a configuração anterior.

A sugestão é uma heurística: usa indicadores no nome (como `mini`, `flash`, `sonnet`, `pro`, `opus`, `luna`, `terra`, `sol`), suporte a raciocínio, janela de contexto e preço informado no catálogo quando comparável. Nomes desconhecidos ainda podem ser selecionados. **Não é benchmark nem garantia de qualidade, preço ou acesso real**; confira a sugestão, especialmente para provedores e modelos não reconhecidos. Valores de custo zero ou desconhecidos não são tratados como preço comprovadamente gratuito. Se houver apenas um modelo, ele poderá atender aos três níveis.

A configuração fica em `<agent-dir>/smart-router.json`, normalmente `~/.pi/agent/smart-router.json`, e é compartilhada entre projetos. A variável `PI_CODING_AGENT_DIR` e `--agent-dir` seguem a resolução do próprio Pi. O arquivo contém identificadores de modelos, não credenciais. Alterar o catálogo ou autenticação pode tornar um modelo indisponível; execute `/router setup` novamente para atualizar a seleção.

O setup exige interface interativa e não altera o modelo selecionado nem o padrão. A extensão instalada é carregada automaticamente ao iniciar o Pi; em uma sessão já aberta, use `/reload`. Isso disponibiliza `smart/auto`, mas não o seleciona por si só.

Após configurar, escolha como ativá-lo:

- **Na sessão atual:** execute `/router on`. Isso seleciona `smart/auto` com perfil `medium`.
- **Como padrão para novas sessões:** em `/model`, escolha `smart/auto` e pressione Ctrl+S. Sessões retomadas restauram a seleção que tinham.
- **Ao iniciar uma sessão específica:** execute `pi --model smart/auto --thinking medium`. Essa alternativa não altera o padrão.

## Roteamento

A classificação dos pedidos é local e não faz chamadas extras à API:

- `quick`: saudações e alguns pedidos curtos de tradução ou resumo.
- `balanced`: tarefas que não correspondem às outras regras.
- `deep`: sinais de segurança, arquitetura, migração, concorrência, falhas repetidas ou pedidos longos.
- Respostas curtas como “continue” preservam a categoria anterior, quando disponível.

`/thinking` define a preferência virtual: `low` favorece rapidez, mas não reduz tarefas de risco reconhecidas; `medium` aplica as regras; `high` favorece trabalho complexo. O esforço físico solicitado é `low`, `medium` ou `high` conforme o nível selecionado; o Pi ajusta o esforço aos níveis suportados pelo modelo físico.

Durante chamadas de ferramentas e retries comuns, o roteador mantém modelo e esforço. Em retries que o Pi efetivamente executar, erros reconhecidos como limite de uso, indisponibilidade e contexto podem mudar para outra das três escolhas configuradas. Não são criadas novas tentativas. O roteador usa identidade completa de provedor e modelo para evitar repetir candidatos que falharam.

O roteador considera imagens e a estimativa de contexto do Pi, preferindo modelos configurados que comportem a conversa com margem de 15% e 16 mil tokens. Se nenhum comportar, o Pi continua responsável pela compactação. Se nenhum modelo configurado estiver autenticado ou for compatível com imagens, o roteador informa o erro; ele não envia o histórico a um modelo fora da configuração.

A classificação é aproximada e limitada a palavras e padrões em português e inglês. Nomes de modelos não garantem que sejam rápidos ou mais capazes. O roteador não verifica preços em tempo real e não oferece limite de gastos. Mudanças de modelo podem invalidar cache. O rodapé do Pi mostra o modelo físico escolhido e `/session` apresenta o uso por modelo.

## Comandos

```text
/router setup          sugerir, revisar e salvar modelos
/router on             selecionar smart/auto na sessão
/router models         mostrar escolhas e disponibilidade
/router status         mostrar última decisão desde o carregamento
/router test <pedido>  prévia da classificação local
```

`test` não chama a API nem simula contexto, disponibilidade ou imagens. `status` é somente da instância carregada; as respostas persistidas da sessão identificam os modelos físicos efetivamente utilizados.

## Desenvolvimento

Requer Node.js com suporte à execução de TypeScript nativo (Node 22.18+). Sem dependências adicionais para testes:

```sh
npm test
pi --no-extensions -e ./index.ts --list-models smart
```

O pacote não instala cópias das bibliotecas do Pi; elas são fornecidas pelo próprio host. O código está separado em `configuration.ts` (persistência e sugestões), `setup.ts` (interação), `policy.ts` (classificação e despacho) e `index.ts` (integração com Pi).
