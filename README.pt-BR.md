<p align="center">
  <img src="docs/assets/hero.svg" width="100%"
    alt="agent2reader: um leitor web para suas notas Markdown">
</p>

<p align="center">
  <b>Leia suas próprias notas em qualquer navegador: no computador ou no celular.</b><br>
  O agent2reader transforma uma pasta de notas Markdown em um site privado com busca,<br>
  um mapa de como suas notas se conectam e uma IA a quem você pode perguntar sobre elas.
</p>

<p align="center">
  <a href="#experimente"><b>Experimente</b></a> ·
  <a href="#como-ele-é">Capturas de tela</a> ·
  <a href="#o-que-você-pode-fazer">O que você pode fazer</a> ·
  <a href="#maneiras-de-executar">No celular</a> ·
  <a href="#privacidade">Privacidade</a> ·
  <a href="#perguntas-frequentes">Perguntas frequentes</a> ·
  <a href="#documentação">Documentação</a>
</p>

<p align="center">
  <a href="https://github.com/jcaol/agent2reader/actions/workflows/ci.yml"><img
    src="https://github.com/jcaol/agent2reader/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg"
    alt="Licença: MIT"></a>
  <img src="https://img.shields.io/badge/node-22%2B-2f5d50.svg" alt="Node 22 ou mais recente">
  <img src="https://img.shields.io/badge/PWA-installable-0d9488.svg" alt="PWA instalável">
  <img src="https://img.shields.io/badge/works-offline-c2410c.svg" alt="Funciona offline">
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.es.md">Español</a> ·
  <b>Português (Brasil)</b> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.ko.md">한국어</a> ·
  <a href="README.zh-TW.md">繁體中文</a>
</p>

**É para você se** você mantém notas em Markdown (arquivos de texto simples que terminam em `.md`) e quer
lê-las com conforto, fora do programa em que as escreve. Serve um vault do Obsidian, um grafo do Logseq,
uma wiki que uma IA escreveu para você ou uma pasta comum.

**Não é** um lugar para escrever: você continua editando suas notas onde faz isso hoje. Também não é um
serviço hospedado: você mesmo o executa, no seu computador, em um servidor ou em uma conta da Cloudflare.

- **Nada para importar.** Ele lê a pasta como ela é e, por padrão, não muda nada nela.
- **Funciona offline.** Depois da primeira visita, há uma cópia das suas notas no navegador. Em outros
  dispositivos, isso precisa de um endereço HTTPS.
- **A IA é opcional.** Só a tela Ask (perguntar) precisa de um provedor de IA, com sua própria chave. O
  resto funciona sem ela.

## Experimente

O que você precisa, com franqueza:

- **Um computador com [Node.js](https://nodejs.org) 22 ou mais recente, e git.** Os testes automáticos
  rodam apenas no Linux. Os comandos são os mesmos no macOS, mas ele não foi testado lá, nem no Windows.
- **Um terminal**, para colar três comandos. Não há instalador gráfico.
- **Cerca de 400 MB de disco livres**, e alguns minutos para a primeira inicialização.
- **Uma pasta de notas.** Se não tiver nenhuma à mão, use o exemplo mais abaixo.

Coloque o caminho das suas próprias notas no lugar de `~/Notes`. Um nome com espaço precisa de aspas,
assim: `~/"My Notes"`.

```bash
git clone https://github.com/jcaol/agent2reader.git && cd agent2reader
npm install && npm run build
npm run gateway -- ~/Notes                # http://127.0.0.1:8780/
```

Abra http://127.0.0.1:8780/ no navegador e pressione **Connect**. Deixe "Gateway address" e "Token"
vazios: eles só são necessários quando as notas estão em outra máquina. Suas notas aparecem, e só este
computador consegue abrir o endereço.

**Mantenha o terminal aberto** enquanto lê; `Ctrl+C` nele encerra o programa. Para começar de novo em
outro dia, volte à pasta (`cd agent2reader`) e execute só a última das três linhas.

**Não tem notas à mão?** Execute `npm run demo` no lugar da última linha. Ele serve o exemplo das capturas
de tela em http://127.0.0.1:8791/ com o token `demo-token-demo-token`, e precisa de `python3`.

**Várias pastas?** Informe todas: `npm run gateway -- ~/Notes ~/Work/wiki`. Cada uma vira uma *base de
conhecimento* (KB) própria, e você alterna entre elas no aplicativo.

Para ler também no celular, veja [Maneiras de executar](#maneiras-de-executar).

## Como ele é

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/map-dark.webp">
  <img src="docs/assets/map-light.webp" width="100%"
    alt="O mapa do conhecimento de uma KB de exemplo: 268 páginas em oito grupos coloridos e com nome, e ao lado
    a lista de tópicos e as páginas que os conectam">
</picture>
</p>

<p align="center">
  <img src="docs/assets/feed.webp" width="405"
    alt="O feed: abas, tags e artigos por mês com o primeiro parágrafo">
  <img src="docs/assets/map-page.webp" width="405"
    alt="O mapa com a página Reranking em foco: linhas até as páginas com as quais ela tem links, cada uma com seu nome, e o restante do mapa esmaecido">
  <br><i>O feed, com suas tags; e uma página em foco no mapa, com as páginas com as quais ela tem links.</i>
</p>

<p align="center">
  <img src="docs/assets/page.webp" width="405"
    alt="O fim de uma página: links para outras páginas, um deles tracejado porque a página ainda não existe, e a lista de backlinks">
  <img src="docs/assets/ask.webp" width="405"
    alt="Uma resposta na tela Ask: três pontos, cada um com uma citação numerada, e as páginas enviadas ao modelo">
  <br><i>O fim de uma página: um link tracejado ainda não tem página, e os backlinks vêm em seguida. Uma resposta do Ask, com suas citações.</i>
</p>

<p align="center">
  <img src="docs/assets/page-files.webp" width="405"
    alt="Uma imagem dentro de uma página: um gráfico de barras e, abaixo dele, um link para um arquivo PDF">
  <br><i>Uma imagem das notas, e um link que baixa um PDF.</i>
</p>

<p align="center">
  <img src="docs/assets/language.webp" width="100%"
    alt="O topo de Settings em cada um dos oito idiomas da interface: inglês, alemão, espanhol, francês, japonês, coreano, cantonês e chinês tradicional">
  <br><i>O topo de Settings nos oito idiomas da interface: inglês, alemão, espanhol e francês, e abaixo japonês, coreano, cantonês e chinês tradicional.</i>
</p>

<p align="center">
  <img src="docs/assets/phone-digest.webp" width="300"
    alt="Em uma tela do tamanho de um celular: o resumo semanal mais recente, aberto no feed">
  <img src="docs/assets/phone-page.webp" width="300"
    alt="Em uma tela do tamanho de um celular: uma página no tema escuro">
  <br><i>No celular: o resumo semanal mais recente e uma página no tema escuro.</i>
</p>

*Capturas de tela da KB de exemplo, que é sintética. A resposta na tela Ask foi escrita para a imagem;
nenhum modelo foi chamado.*

## O que você pode fazer

| | |
|---|---|
| **Navegar** | Os artigos mais novos primeiro, por mês e tag. Conceitos, resumos semanais, respostas salvas ("Q&A") e fontes brutas ("Sources", os textos originais dos quais uma wiki foi feita) têm abas próprias, assim como as páginas novas desde a sua última visita |
| **Ler** | Os links entre notas abrem dentro do aplicativo, com uma prévia ao passar o mouse. Cada página lista seus *backlinks* (as páginas que apontam para ela) e tem um sumário e um pequeno grafo das vizinhas. Os callouts e os `==destaques==` do Obsidian, as listas de tarefas e as notas de rodapé também funcionam, exceto em KBs do `agent2kb` |
| **Encontrar** | Busque no texto completo, também offline: uma página é encontrada quando tem todas as palavras que você digitou (contam as oito primeiras). `Ctrl/Cmd+K` ou `/` vai para uma página pelo título, e oferece primeiro suas páginas favoritas e recentes |
| **Ver o mapa** | Suas notas como grupos com nome de páginas ligadas: [mais abaixo](#o-mapa) |
| **Perguntar** | Faça uma pergunta a uma IA. Ela responde a partir das suas notas e diz quais páginas usou: [mais abaixo](#ask-perguntar-à-ia) |
| **Marcar** | Marque uma página com estrela, ou destaque um trecho e adicione uma nota. Guardado apenas neste dispositivo |
| **Imagens e arquivos** | Imagens PNG, JPEG, GIF, WebP e AVIF são exibidas na página. Arquivos PDF, Word, Excel, PowerPoint e EPUB (DOCX, XLSX, PPTX) são baixados. Até 25 MB cada; SVG e todo o resto aparecem só pelo nome. Você pode [desativar isso](docs/sources.md#pictures-and-other-files) para uma KB |
| **Seguir links ausentes** | Um link para uma página que ninguém escreveu ainda abre uma lista das páginas que a mencionam |
| **Perceber tendências** | Novos artigos por mês, tags por mês, e quais ferramentas e nomes aparecem com mais ou menos frequência (esta última parte precisa de um campo `entities:` nas notas) |
| **Saber quem escreveu** | Em wikis feitas por uma IA, as páginas são marcadas como fonte primária ou como geradas por IA. Suas próprias notas não levam essa marcação |
| **Deixar do seu jeito** | Um tema claro ou escuro, ou o do seu sistema; texto de 14 a 28 px |

**Idiomas.** A interface está em inglês, alemão, espanhol, francês, japonês, coreano, cantonês e chinês
tradicional. Os dois últimos são opções separadas: o cantonês como é falado, com caracteres tradicionais,
e o chinês escrito padrão. **Não há interface em português:** ela começa no primeiro dos idiomas do seu
navegador que tiver e, se não houver nenhum, em inglês. Por isso esta página usa os nomes em inglês dos
botões e telas. Você pode mudar o idioma em Settings. Com o navegador em cantonês (`yue`), ela começa em
cantonês, e com qualquer outro chinês, em chinês tradicional. Os textos em alemão, espanhol, francês,
japonês, coreano e chinês tradicional, e as traduções desta página, foram feitos por máquina e não foram
revisados por falantes nativos. Suas notas nunca são traduzidas. Uma página pode informar o próprio idioma
(`lang: ja`), para que os caracteres chineses, japoneses e coreanos tenham a forma correta; sem isso, o
aplicativo [descobre pelo texto](docs/sources.md#the-language-of-a-page).

### O mapa

Alguns milhares de notas desenhadas como uma única teia são um novelo de lã. Este mapa é feito para ser
lido:

- **Tópicos.** Páginas que apontam umas para as outras são desenhadas juntas. Um tópico leva o nome da sua
  página de conceito mais conectada ou, se não tiver nenhuma, da sua página mais conectada. Os oito
  maiores tópicos têm uma cor.
- **Aproximar** do mapa inteiro para um tópico, um subtópico e depois uma página e seus links. O botão
  Voltar e `Esc` levam de volta para fora.
- **Ele continua igual.** As mesmas notas dão o mesmo mapa e, quando você adiciona algumas, o resto fica
  mais ou menos onde estava.
- **Ideias.** Ao lado do mapa: páginas que conectam vários tópicos, tópicos grandes com poucos links entre
  si, tópicos que você menciona mas sobre os quais nunca escreveu, e páginas sem links.
- **Filtros.** Use cores por tópico, tipo ou idade; oculte páginas por tipo, número de links ou data; ou
  reproduza os meses como uma linha do tempo.

Fontes brutas, respostas salvas e resumos não estão no mapa. O primeiro desenho leva cerca de 10 segundos
para 3.000 páginas; depois disso, fica guardado no dispositivo.

### Ask (perguntar à IA)

- **Você precisa** de uma chave da Anthropic (para o Claude), ou de qualquer serviço com um endereço
  compatível com OpenAI que aceite chamadas de um navegador. Informe-a em Settings, onde também pode
  testá-la. Quem cobra de você é o provedor.
- **O que é enviado:** sua pergunta e as 8 páginas que melhor correspondem (você pode definir de 3 a 15).
  A resposta tem citações numeradas que abrem a página, e uma lista de tudo o que foi enviado. Uma
  pergunta de acompanhamento também envia as perguntas e respostas anteriores.
- **Como as páginas são encontradas:** pelas palavras da sua pergunta, não pelo significado. "log" também
  encontra "logging", mas uma pergunta sobre um carro não encontra uma nota que só diz "automobile". [O
  que é encontrado e o que não é](docs/sources.md#what-ask-finds).
- **As respostas podem estar erradas.** Abra as páginas citadas para conferir.
- **Guardar uma resposta:** baixe-a como arquivo `.md`. Ou deixe o aplicativo salvar as respostas na KB:
  isso fica desativado até você iniciar com `--save-answers` (em um arquivo de configuração,
  `save_answers: true` para a KB), e então "Add answer to KB" vem marcado por padrão. Cada resposta vira
  um arquivo novo; suas páginas nunca são alteradas. [Para onde ela
  vai](docs/sources.md#saving-answers-into-a-kb).
- **Fique na tela** enquanto uma resposta está sendo escrita. Se você sair, ela se perde.

## Maneiras de executar

Comece no seu próprio computador. Para ler no celular ou em outros computadores, você precisa de uma das
outras maneiras, porque elas dão ao aplicativo um endereço com HTTPS (o cadeado na barra de endereços).
Sem HTTPS, um navegador não guarda o aplicativo para uso offline nem o instala como um aplicativo.

| Maneira | Boa para | O que é preciso |
|---|---|---|
| **Seu próprio computador** | ler nesse computador | os três comandos [acima](#experimente) |
| **Um servidor, com Docker** | celular, outros computadores, outras pessoas | um servidor, e um nome de domínio para HTTPS. [Guia](docs/docker.md) |
| **Junto com o agent2kb** | uma wiki que uma IA constrói a partir das suas fontes | a instalação Docker do agent2kb, que pode iniciar este leitor para você. [Primeiros passos](https://github.com/jcaol/agent2kb/blob/main/docs/start-here.md), [leitor](https://github.com/jcaol/agent2kb/blob/main/docs/reader.md) |
| **Cloudflare na frente do seu computador** | ler de qualquer lugar enquanto as notas ficam em casa | uma conta da Cloudflare, e um computador que fique ligado. [Guia](docs/cloudflare.md) |
| **Só Cloudflare** | nenhum computador ou servidor seu para manter ligado | notas em um armazenamento online (um bucket S3), e o plano pago da Cloudflare (US$ 5 por mês). Uma cópia do texto fica armazenada na Cloudflare. [Guia](docs/cloudflare-d1.md) |

**Login.** Fora do seu próprio computador, o aplicativo não inicia sem um login com senha ou um token de
acesso. Um comando cria o login com uma senha aleatória. Para várias pessoas, dê a cada uma um papel:
*admin* (todas as KBs), *editor* (algumas KBs, pode salvar respostas) ou *reader* (algumas KBs, somente
leitura). [Guia](docs/users.md).

**Mais configurações.** `npm run gateway -- --help` lista as opções.
[reader.example.yaml](reader.example.yaml) é um arquivo de configuração comentado, para buckets S3 e
configurações por KB.

## Como funciona

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/architecture-dark.svg">
  <img src="docs/assets/architecture-light.svg" width="100%"
    alt="Como o agent2reader funciona: um gateway (um processo Node ou um Cloudflare Worker) lê suas notas de uma pasta
    ou de um bucket S3, somente leitura por padrão; o aplicativo no navegador guarda uma cópia no dispositivo e pode
    buscar por meio do gateway; o Ask envia a pergunta e as páginas necessárias do dispositivo para o seu próprio
    provedor de LLM">
</picture>
</p>

Há duas partes. O **gateway** é um pequeno programa que roda onde suas notas estão e as lê. O
**aplicativo** roda no seu navegador: recebe as páginas do gateway, guarda uma cópia e faz a busca e o
desenho no seu dispositivo. Na Cloudflare, um *Worker* (um pequeno programa que a Cloudflare executa para
você) assume o lugar do gateway ou fica na frente dele.

O gateway procura arquivos alterados a cada 60 segundos, e o aplicativo busca só o que mudou. As fontes
brutas são obtidas quando você ou o Ask abre uma, e as imagens quando você as vê, então só ficam
disponíveis offline depois disso. São guardados até 200 MB de imagens e arquivos.

### O que ele consegue ler

Pastas no computador, ou qualquer armazenamento compatível com S3 (AWS, Cloudflare R2, MinIO, SeaweedFS).
O gateway reconhece estes layouts sozinho:

| Layout | O que é | Reconhecido por |
|---|---|---|
| `obsidian` | um vault do Obsidian | uma pasta `.obsidian/` |
| `logseq` | um grafo do Logseq mantido em Markdown | `logseq/` com `pages/` ou `journals/` |
| `llm-wiki` | uma wiki mantida por uma IA, no padrão de Andrej Karpathy | `wiki/`, em geral com `raw/` ou um arquivo como `CLAUDE.md` ao lado |
| `llm-wiki-flat` | o mesmo sem a pasta `wiki/` | `concepts/` ou `entities/`, com arquivos como `index.md` e `log.md` |
| `agent2kb` | uma KB feita pelo [agent2kb](https://agent2kb.com) | `wiki/` e `outputs/` lado a lado |
| `markdown` | qualquer outra pasta de Markdown | todo o resto |

Isso é um palpite, e você pode corrigi-lo: escreva, por exemplo, `layout: llm-wiki` para a wiki de uma IA
que fica dentro do seu vault. `exclude:` deixa de fora arquivos e pastas. As regras exatas, e de onde vêm
os títulos, as datas e as tags: [docs/sources.md](docs/sources.md#layouts).

### Qual parte precisa do agent2kb

Só uma: fazer as respostas salvas melhorarem a wiki. O [agent2kb](https://github.com/jcaol/agent2kb) é um
programa separado em que uma IA transforma suas fontes em uma wiki. Em uma KB do `agent2kb`, uma resposta
salva é levada em conta na próxima vez que o agent2kb roda (`a2kb compile`). O leitor não pode iniciar
isso. Em qualquer outro layout, uma resposta salva continua sendo uma página própria. Todo o resto
funciona sem o agent2kb.

## Privacidade

O aplicativo não tem rastreamento e não precisa de nenhuma conta conosco. O que sai do seu dispositivo
depende do que você usa:

| O que você faz | O que é enviado | Para onde |
|---|---|---|
| Ler, navegar, usar o mapa | Nada, depois que as páginas estão no dispositivo | — |
| Sincronizar, ou abrir pela primeira vez uma fonte bruta, uma imagem ou um arquivo | Qual página ou arquivo você quer | Seu gateway |
| Buscar, com a busca no gateway ativada (**o padrão**) | As palavras de busca | Seu gateway |
| **Ask** | **Sua pergunta e o texto das páginas encontradas** (até 15 páginas, 12.000 caracteres cada, 80.000 no total); em uma pergunta de acompanhamento, também as perguntas, respostas e títulos de páginas anteriores | **O provedor de IA que você escolheu, direto do seu dispositivo** |
| Ask, com a busca no gateway ativada (**o padrão**) | A pergunta inteira, para encontrar as páginas | Seu gateway |
| Abrir uma página com imagens de outros sites (carregadas por padrão) | Seu endereço IP | Esses sites |

**Se você usa a Cloudflare**, tudo entre você e o gateway passa por ela, inclusive as palavras de busca e
as perguntas. Com *Cloudflare na frente do seu computador*, nada disso fica armazenado lá. Com *Só
Cloudflare*, o Worker é o gateway: o texto das suas notas fica **armazenado** na Cloudflare em um banco de
dados (D1), e a Cloudflare tem a chave do seu armazenamento; imagens e arquivos só passam por ela. O log
de requisições fica desativado nos dois casos.

**Para que as palavras de busca e as perguntas não cheguem ao gateway**, desative "Also search on the
gateway" em Settings. A busca e o Ask passam a usar a cópia do dispositivo, e o Ask pode escolher outras
páginas. O provedor de IA continua recebendo a pergunta e as páginas. Uma fonte bruta de que o Ask precisa
ainda é obtida, e uma resposta que você salva ainda vai para o gateway com a pergunta.

**Sua chave de IA e o token de acesso** ficam guardados neste navegador. A chave vai só para o provedor de
IA, e o token só para o gateway. Se você entra com senha, não há token no navegador. Qualquer pessoa que
possa usar o seu perfil do navegador pode lê-los: em um computador compartilhado, remova a conexão e a
chave em Settings quando terminar.

**Um custo que vale conhecer:** com Claude Opus 5.5, Sonnet 5.5 ou Fable 5.2, uma pergunta que o modelo
recusa por motivos de segurança é tentada de novo em outro modelo, e as duas tentativas podem ser
cobradas. Veja [a documentação da
Anthropic](https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback/pricing).

## Notas de segurança

- **O aplicativo não pode editar nem apagar uma página.** Com `save_answers` ativado, ele pode adicionar
  arquivos de resposta, e nada mais.
- **Só é servido o que pertence à KB:** suas páginas Markdown, e as imagens e documentos que uma página
  exibe ou para os quais aponta. Pastas ocultas e links que saem da pasta ficam de fora.
- **O acesso é por KB, não por página.** Quem pode ler uma KB pode lê-la inteira. Quem pode escrever uma
  página nela pode criar um link para qualquer imagem ou documento que ela contenha, mesmo onde os
  leitores mal percebem o link. [Detalhes](docs/sources.md#pictures-and-other-files).
- **As páginas são tratadas como não confiáveis**, pois podem vir da web: scripts, formulários e frames
  são removidos, inclusive das respostas da IA, e o navegador é instruído a executar apenas os scripts do
  próprio aplicativo.
- **A chave de IA é usada no navegador**, de propósito: ela fica com você em vez de ficar em um servidor.

O [SECURITY.md](SECURITY.md) tem os detalhes e explica como relatar uma vulnerabilidade em particular.

## Comparação com outras abordagens

O agent2reader é para ler, não para escrever. Suas notas ficam na sua pasta ou no seu armazenamento, e
você as abre em um endereço web. Em troca, você mantém algo em execução: um gateway ou um Worker.

**Obsidian, com Sync ou Publish**

- *Melhor para* escrever, seu ponto mais forte; para plugins; e em dispositivos onde pode ser instalado.
  Ele funciona offline, e não há nada para manter em execução. O aplicativo é gratuito; Sync e Publish são
  complementos pagos.
- *Onde ficam as notas:* em cada dispositivo. Nos servidores do Obsidian, o Sync mantém uma cópia com
  criptografia de ponta a ponta, e o Publish, as páginas que você escolher.
- *Outros leitores:* o Sync compartilha um vault com pessoas que instalam o aplicativo e têm a própria
  assinatura do Sync. O Publish é a alternativa mais próxima do agent2reader: um site hospedado em um
  endereço web, para todos ou para quem tem uma senha, com busca, um grafo e prévias ao passar o mouse.
- *Juntos:* escreva no Obsidian e leia o mesmo vault aqui, em uma máquina sem ele ou com um conjunto de
  KBs diferente para cada pessoa.

**Um gerador de sites estáticos, como Quartz ou MkDocs**

- *Melhor para* publicar para todos: arquivos simples, páginas que os mecanismos de busca conseguem
  encontrar, temas, e apenas uma hospedagem web para manter. O agent2reader é para notas que continuam
  privadas: ele tem login, pede aos mecanismos de busca que fiquem longe e não precisa de build depois de
  uma alteração.
- *Onde ficam as notas:* no seu repositório e na hospedagem web. Você escreve no seu próprio editor e
  depois gera o site de novo.
- *Outros leitores:* todos, a menos que a hospedagem restrinja. Sem uso offline por padrão.
- *Grafo de links:* um plugin ativado por padrão no Quartz; nenhum embutido no MkDocs.

**Um serviço de notas hospedado**

- *Melhor para* uma equipe que escreve junta, muitas vezes várias pessoas ao mesmo tempo, e não quer
  manter nada em execução.
- *Onde ficam as notas:* nos servidores do provedor. O agent2reader as mantém como arquivos em um lugar da
  sua escolha.
- *Outros leitores:* contas e links de compartilhamento, em um endereço web ou em um aplicativo. O uso
  offline e os grafos de links dependem do serviço.

## Perguntas frequentes

**Preciso do agent2kb?** Não. Qualquer pasta de Markdown serve; veja [qual parte precisa do
agent2kb](#qual-parte-precisa-do-agent2kb).

**Preciso de uma IA ou de uma chave?** Só para o Ask.

**O Ask pode usar uma IA no meu próprio computador?** O aplicativo pode chamar qualquer endereço
compatível com OpenAI que aceite chamadas de um navegador (CORS), como um Ollama local, e ali a chave é
opcional. Nenhum servidor local específico foi testado.

**Posso editar uma nota nele?** Não. Edite-a onde você sempre faz isso; a mudança aparece aqui depois da
próxima sincronização.

**Funciona no Safari ou no Firefox?** Ainda não se sabe: ele só foi testado no Chrome. Relatos são
bem-vindos.

**Como coloco na tela inicial do celular?** Abra o endereço HTTPS dele no navegador do celular e escolha
"Instalar" ou "Adicionar à tela inicial". Os testes automáticos usam uma janela do Chrome do tamanho de um
celular, não um celular de verdade.

**Quantas notas ele aguenta?** A maior KB com que ele é testado tem 3.300 páginas.

### Limites

- Sem edição, sem importação e sem aplicativo nas lojas de aplicativos.
- Som e vídeo aparecem só pelo nome. Um PDF é baixado, não exibido no aplicativo.
- Fórmulas matemáticas e diagramas Mermaid aparecem como foram escritos, o código não tem cores, e uma
  nota incorporada (`![[note]]`) é um link.
- `#tags` no texto contam apenas em vaults do Obsidian e grafos do Logseq; as tags no bloco de campos no
  início de um arquivo (o *frontmatter*) contam em todos os casos.
- Um arquivo Markdown com mais de 4 MB fica de fora.
- O mapa não pode ser editado. A fluidez com que ele se move em uma placa de vídeo real não foi medida.

O que pode vir a seguir está em [ROADMAP.md](ROADMAP.md).

## Documentação

Os documentos abaixo estão em inglês.

| | |
|---|---|
| [docs/sources.md](docs/sources.md) | Pastas e buckets S3, os layouts, links, salvamento de respostas, o que acontece quando o armazenamento falha |
| [docs/docker.md](docs/docker.md) | Em um servidor com Docker, HTTPS, a imagem publicada |
| [docs/users.md](docs/users.md) | Várias pessoas: papéis, KBs por pessoa, senhas |
| [docs/cloudflare.md](docs/cloudflare.md) | Um Cloudflare Worker na frente do seu gateway |
| [docs/cloudflare-d1.md](docs/cloudflare-d1.md) | Só Cloudflare: um Worker com um índice D1 |
| [reader.example.yaml](reader.example.yaml) | Um arquivo de configuração comentado |
| [CHANGELOG.md](CHANGELOG.md) | O que cada release contém |
| [ROADMAP.md](ROADMAP.md) | O que pode vir a seguir |

## Como contribuir

O [CONTRIBUTING.md](CONTRIBUTING.md) traz a configuração do ambiente, os comandos, um mapa do código-fonte
e as verificações a executar. Siga o [Código de Conduta](CODE_OF_CONDUCT.md) e relate problemas de
segurança em particular, como descreve o [SECURITY.md](SECURITY.md).

## Marcas registradas

O agent2reader é um projeto open source independente. Ele não é afiliado, endossado nem patrocinado por
Obsidian, Anthropic, OpenAI, Google, Amazon Web Services, Cloudflare ou qualquer outra empresa ou produto
citado neste repositório. Todos os nomes de produtos, logotipos e marcas registradas pertencem a seus
respectivos proprietários e são usados apenas para descrever compatibilidade.

## Licença

[MIT](LICENSE). O agent2kb, o compilador, é um projeto separado e continua sob a AGPL-3.0. As licenças dos
pacotes incorporados ao aplicativo estão em `third-party-notices.txt`, ao lado dos arquivos do aplicativo.
