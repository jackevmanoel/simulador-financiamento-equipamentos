# Simulador de financiamento de equipamentos

Demo online: https://jackevmanoel.github.io/simulador-financiamento-equipamentos/

Terceiro projeto de portfólio de Jackeliny Vieira: versão fictícia e
independente de um sistema real que ela construiu para uma distribuidora
de equipamentos de estética. No sistema original, a análise integrava a
API do Serasa: o resultado, aprovado ou não, aparecia na tela do vendedor
e um e-mail detalhado chegava para a gestora. Marca, equipamentos,
valores, taxa, clientes e vendedores aqui são 100% inventados. O que se
reproduz é o fluxo de trabalho, não a identidade nem os dados da empresa
real.

## O problema

Vender equipamento de alto valor parcelado exige, na frente do cliente,
simular entrada, prazo e parcela de até três equipamentos ao mesmo tempo,
coletar os dados de quem vai passar pela análise de crédito e dar uma
resposta rápida ao vendedor, sem perder o controle da gestão sobre a
operação. Planilha solta não registra quem simulou, não padroniza a
política de crédito e não avisa a gestora.

## A solução

Fluxo em quatro etapas, pensado para o celular do vendedor:

1. **Acesso**: o vendedor informa nome e e-mail para registrar a simulação.
2. **Simulação**: seleção de até 3 equipamentos do catálogo, taxa mensal
   configurável, prazo em parcelas e carência do primeiro vencimento.
   Para cada equipamento, valor da compra e entrada mínima de 30%
   editável, com cálculo ao vivo de parcela, valor parcelado, total pago
   e total com entrada.
3. **Cadastro**: resumo da simulação, em nome de quem será a análise
   (pessoa física ou jurídica), profissão ou perfil, renda declarada,
   observações e documentos (comprovante de renda dos últimos 90 dias e
   declaração de imposto de renda).
4. **Resultado**: decisão na tela para o vendedor, aprovado, aprovado
   com condições ou não aprovado, com os motivos um a um. Ao mesmo tempo,
   um e-mail detalhado é gerado para a gestora, que aprova ou recusa a
   operação no painel de gestão. Histórico do vendedor e fila de e-mails
   completam o ciclo.

## Honestidade da simulação

- **Esta demo não consulta o Serasa.** A consulta real existia no sistema
  original, integrada à API do Serasa. Aqui, regras simuladas e um score
  determinístico por documento informado ocupam o lugar da consulta, só
  para reproduzir o fluxo publicamente: consulta real exige contrato,
  credencial e consentimento de quem é consultado.
- **Nenhum e-mail real é enviado.** O e-mail da gestora aparece como
  prévia na tela e fica registrado numa fila simulada.
- **Upload de documentos é simulado**: só o nome do arquivo é registrado,
  nenhum arquivo sai do navegador.
- **Gestão sem login real** nesta demonstração. Em produção, as rotas de
  gestão exigiriam autenticação e perfil de gestora.
- Na demo estática, tudo fica salvo apenas no `localStorage` do visitante.

## Regras de cálculo e de crédito

Cálculo pela tabela Price sobre o saldo financiado (compra menos entrada).
Carência de 30 dias é o vencimento normal da primeira parcela; carência
maior capitaliza os meses excedentes sobre o saldo antes de montar a
série. Entrada mínima de 30% por equipamento, validada no front e na API.

Exemplo validado em teste: compra de R$ 150.000,00, entrada de
R$ 45.000,00 (30%), taxa de 2,10% a.m., 24 parcelas e carência de 30
dias resultam em parcela de R$ 5.614,55 e total pago de R$ 179.749,20.
Com carência de 60 dias, a parcela sobe para R$ 5.732,46.

Motor de crédito determinístico e explicável, com motivos nomeados:

- Score simulado: 700 ou mais é faixa forte; 550 a 699 pede reforço de
  garantia; abaixo de 550 não aprova.
- Comprometimento de renda: parcela até 25% da renda declarada é o
  recomendado; 25% a 35% aprova com condição de reduzir; acima de 35%
  não aprova.
- Entrada: 40% ou mais reforça a operação; entre 30% e 40% com score
  intermediário gera condição de elevar a entrada.
- Prazo: mais de 24 parcelas com score abaixo de 650 gera condição de
  prazo máximo de 24.
- Documentos: comprovante de renda ou imposto de renda faltando gera
  condição de anexar antes da liberação.

Qualquer bloqueio resulta em não aprovado; qualquer atenção sem bloqueio
resulta em aprovado com condições, com as condições listadas. A decisão
final da gestora é separada e pode confirmar ou recusar a operação.

## Arquitetura

Monorepo com npm workspaces, coerente com os outros projetos do portfólio:

- `apps/web`: React, TypeScript e Vite. Mobile-first, sem rolagem
  horizontal, registros em cards em vez de tabela, alvos de toque de
  44px ou mais, cor sólida sem degradê.
- `apps/api`: Node, TypeScript e Fastify. Domínio puro em
  `src/domain.ts` (cálculo, crédito, e-mail), store em memória com seed
  fictício e store PostgreSQL via Prisma.
- `apps/api/prisma`: schema com equipamentos, simulações com snapshots em
  JSON (termos, itens, totais, cliente e crédito congelados como foram
  gerados) e fila de e-mails simulada.
- Demo estática no GitHub Pages com camada fictícia no navegador que
  espelha as mesmas regras de domínio da API.
- CI no GitHub Actions: gera o client do Prisma, roda os testes de
  domínio e os builds. Pages publica a demo a cada push na `main`.

Rotas da API: `GET /health`, `GET /equipments`,
`POST /simulations/calculate`, `POST /simulations`,
`GET /simulations?sellerEmail=`, `GET /manager/simulations`,
`PATCH /manager/simulations/:id/decision` e `GET /manager/email-queue`.

## Como rodar

Pré-requisitos: Node 20 ou mais.

```bash
npm install
npm test            # testes de domínio
npm run dev:api     # API em http://localhost:3333, em memória com seed
npm run dev:web     # front em http://localhost:5173
```

Com PostgreSQL:

```bash
docker compose up -d
export DATABASE_URL=postgresql://simulador:simulador_local@localhost:5432/simulador_financiamento
npm run db:generate
npm run db:push
npm run db:seed
npm run dev:api
```

Demo estática igual à publicada:

```bash
VITE_DEMO_MODE=true VITE_BASE_PATH=/simulador-financiamento-equipamentos/ npm run build -w apps/web
```

Vendedor de demonstração do seed: Marina Costa,
marina.costa@alavanca-equipamentos.exemplo, com histórico e uma operação
já aprovada pela gestora.

## Decisões técnicas

- Domínio puro sem framework: as regras de cálculo e crédito são testáveis
  isoladas e idênticas na API e na demo.
- Snapshot da simulação registrada: se a política mudar amanhã, a
  simulação antiga continua mostrando os números e motivos originais.
- Documento do cliente nunca é gravado inteiro: só a forma mascarada e o
  score simulado derivado dele, no lugar do retorno que a consulta ao
  Serasa devolvia no sistema original.
- Entrada mínima validada nos dois lados, com erro junto do campo no
  front e resposta 400 com motivos na API.
- A régua de parcelas no resumo mostra carência e prazo de forma visual,
  sem depender só de número.

## Limites e próximos passos

- PostgreSQL e Prisma estão implementados, mas o caminho completo com
  banco não foi validado de ponta a ponta no ambiente de desenvolvimento
  desta demonstração; a API em memória e a demo foram validadas. O CI
  gera o client do Prisma e compila tudo.
- Autenticação real de vendedor e gestora, envio real de e-mail por fila
  com provedor, upload real de documentos com armazenamento seguro e a
  integração com a API do Serasa, como existia no sistema original, são os
  passos naturais de produção, fora do escopo honesto desta demo pública.
- Tabela de amortização parcela a parcela e exportação da proposta em
  PDF são evoluções naturais do fluxo do vendedor.
