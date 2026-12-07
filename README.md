# 🌱 SoloSmart

### Plataforma inteligente de gestão, amostragem e monitoramento do solo

![Status](https://img.shields.io/badge/status-em%20desenvolvimento-orange)
![Frontend](https://img.shields.io/badge/frontend-GitHub%20Pages-222222)
![Backend](https://img.shields.io/badge/backend-Cloudflare%20Workers-F38020)
![Database](https://img.shields.io/badge/database-Turso%20%2F%20libSQL-4FF8D2)
![Auth](https://img.shields.io/badge/auth-Better%20Auth-2563EB)

O **SoloSmart** é uma plataforma web em desenvolvimento para organizar a operação de propriedades rurais, talhões, campanhas de amostragem, pontos de coleta, amostras e resultados de análises de solo. A arquitetura também contempla empresas e equipes, dispositivos e leituras de sensores, relatórios e uma futura oferta comercial no modelo SaaS.

> Este README descreve a arquitetura e o escopo conhecido do projeto. Funcionalidades previstas ou estruturas existentes no banco não devem ser interpretadas automaticamente como recursos já concluídos ou em produção.

## 🌐 Acessos

| Ambiente | Endereço |
|---|---|
| Aplicação | https://ricardokemp.github.io/solosmart/ |
| Repositório | https://github.com/ricardokemp/solosmart |

## 🎯 Objetivos do produto

- Centralizar informações de propriedades rurais e talhões.
- Organizar campanhas, pontos de coleta e amostras de solo.
- Registrar informações geográficas das atividades de campo.
- Consultar resultados de análises de solo e seu histórico.
- Apoiar a gestão de empresas, usuários e permissões.
- Preparar a plataforma para integração com dispositivos IoT.
- Disponibilizar indicadores, mapas e relatórios.
- Evoluir para um serviço SaaS com planos e assinaturas.

## 🧩 Módulos e funcionalidades

### Gestão de empresas e usuários

- Cadastro e gestão de empresas.
- Autenticação e gerenciamento de sessões.
- Associação de usuários a empresas por meio de vínculos de associação.
- Papéis e permissões de acesso conforme as regras implementadas no backend.
- Páginas de conta, perfil e configurações.

### Propriedades e talhões

- Cadastro e consulta de propriedades rurais.
- Cadastro e organização de talhões.
- Identificação e caracterização das áreas.
- Registro de área em hectares.
- Associação dos talhões às propriedades.

### Campanhas e amostragem do solo

- Organização de campanhas de amostragem.
- Cadastro de pontos de coleta.
- Registro de informações de localização e coleta.
- Identificação e acompanhamento de amostras.
- Consulta do histórico de campanhas, pontos e amostras.

### Análises de solo

- Registro de análises relacionadas às amostras.
- Armazenamento de resultados analíticos.
- Consulta dos resultados associados às amostras.
- Base para acompanhamento histórico e geração de relatórios técnicos.

### Mapas e relatórios

- Visualização geográfica de propriedades, talhões e pontos, conforme os dados disponíveis.
- Indicadores e consultas consolidadas.
- Relatórios operacionais e técnicos.
- Evolução de gráficos e exportação de dados.

### Dispositivos e monitoramento IoT

O banco de dados contempla estruturas para dispositivos e leituras de sensores. A evolução deste módulo prevê:

- Cadastro e identificação de dispositivos.
- Recebimento e armazenamento de medições.
- Histórico de variáveis monitoradas, como umidade e temperatura.
- Indicadores e alertas baseados nas leituras.

A existência dessas estruturas não significa que todos os fluxos de integração IoT estejam concluídos.

### Arquivos e documentos

O banco contempla estruturas para metadados de arquivos e vínculos de anexos a amostras. A interface dedicada à página de fotografias foi retirada da aplicação. Não há, neste momento, um módulo de fotografias apresentado como funcionalidade ativa na navegação.

## 🏗️ Arquitetura da solução

O SoloSmart utiliza uma arquitetura web separando a interface, a API, a autenticação e a persistência dos dados.

```text
                         USUÁRIO
                            |
                            v
                 +----------------------+
                 |     GitHub Pages    |
                 |       Frontend      |
                 |   HTML / CSS / JS   |
                 +----------------------+
                            |
                       HTTPS / API
                            |
                            v
                 +----------------------+
                 |  Cloudflare Workers  |
                 |        Backend      |
                 |                      |
                 | - Rotas e APIs       |
                 | - Regras de negócio  |
                 | - Validações         |
                 | - Autorização        |
                 | - Integração com DB  |
                 +----------------------+
                            |
                   +--------+--------+
                   |                 |
                   v                 v
          +----------------+  +------------------+
          |   Better Auth  |  |   Turso / libSQL |
          | Autenticação   |  | Banco relacional |
          | e sessões      |  |                  |
          +----------------+  +------------------+
                                      |
                                      v
                           Dados da plataforma
```

### Tecnologias e responsabilidades

| Tecnologia | Responsabilidade |
|---|---|
| HTML5 | Estrutura das páginas web |
| CSS3 | Estilos, identidade visual e responsividade |
| JavaScript | Interações e chamadas à API no frontend |
| TypeScript | Implementação do backend |
| Git e GitHub | Versionamento e código-fonte |
| GitHub Pages | Hospedagem estática do frontend |
| Cloudflare Workers | Execução do backend e disponibilização das APIs |
| Turso / libSQL | Banco de dados relacional |
| Better Auth | Autenticação e gerenciamento de sessões |
| OpenStreetMap | Base cartográfica prevista para recursos de mapas |

### Fluxo de uma operação

1. O usuário acessa a aplicação publicada no GitHub Pages.
2. O frontend realiza uma requisição HTTPS para a API.
3. O Cloudflare Worker recebe a requisição e executa as validações necessárias.
4. A autenticação e a autorização são verificadas no backend.
5. Quando necessário, o Worker consulta ou altera os dados no Turso.
6. A API devolve uma resposta ao frontend, que atualiza a interface.

### Responsabilidade de cada camada

**Frontend, GitHub Pages**

Entrega as páginas da aplicação e executa a interface no navegador. Não deve armazenar segredos nem ser responsável por decisões finais de autorização.

**Backend, Cloudflare Workers**

Centraliza as APIs, regras de negócio, validações, verificações de permissão e comunicação com os serviços externos. É a camada responsável por proteger operações e credenciais.

**Autenticação, Better Auth**

Gerencia os fluxos de autenticação e sessão. As verificações de acesso aos dados e às operações também precisam ser aplicadas no backend.

**Banco de dados, Turso / libSQL**

Armazena os registros relacionais da plataforma, incluindo usuários, empresas, associações, propriedades, talhões, campanhas, pontos, amostras, análises e dados de monitoramento.

## 🗄️ Banco de dados

O banco principal utiliza **Turso, baseado em libSQL**. A estrutura efetiva deve ser consultada nas migrations SQL e no schema aplicado ao ambiente correspondente.

### Principais grupos de tabelas conhecidos

| Tabela | Finalidade |
|---|---|
| `user`, `users` | Registros relacionados a usuários, conforme os componentes de autenticação e aplicação |
| `account` | Contas vinculadas à autenticação |
| `session` | Sessões de autenticação |
| `verification` | Dados de verificação |
| `companies` | Empresas cadastradas |
| `company_memberships` | Vínculos de usuários com empresas |
| `properties` | Propriedades rurais |
| `fields` | Talhões ou áreas de uma propriedade |
| `sampling_campaigns` | Campanhas de amostragem |
| `sampling_points` | Pontos de coleta |
| `soil_samples` | Amostras de solo |
| `soil_analyses` | Análises de solo |
| `soil_analysis_results` | Resultados das análises |
| `devices` | Dispositivos cadastrados |
| `sensor_readings` | Leituras de sensores |
| `stored_files` | Metadados de arquivos |
| `sample_attachments` | Vínculos entre amostras e arquivos |
| `subscriptions` | Estrutura de dados relacionada a assinaturas |
| `plans` | Não confirmada entre as tabelas identificadas |

A presença de uma tabela como `subscriptions` representa apenas a existência de uma estrutura de dados. Não significa que contratação, cobrança recorrente, conciliação de pagamentos ou bloqueio automático por inadimplência estejam implementados.

### Ambiente e credenciais

O endereço do banco de desenvolvimento é configurado no ambiente do backend. Credenciais de conexão devem ser mantidas em variáveis privadas ou secrets do Cloudflare Workers.

**Nunca publique no repositório:**

- Tokens de autenticação do Turso.
- Segredos do Better Auth.
- Chaves privadas de provedores de pagamento.
- Tokens de serviços externos ou credenciais de produção.

O endereço do banco não substitui o token de autenticação e não deve ser confundido com uma credencial.

## 📁 Organização do projeto

A estrutura abaixo é uma visão lógica dos principais componentes. Os caminhos reais e arquivos existentes devem ser conferidos diretamente no repositório.

```text
solosmart/
├── index.html              # Página inicial
├── assets/                 # Recursos estáticos
├── pages/                  # Páginas dos módulos da aplicação
├── backend/                # Código do backend
│   └── src/
│       └── index.ts        # Entrada da aplicação Worker
├── database/               # Estrutura e migrations do banco
│   └── migrations/
└── README.md
```

## ⚙️ Desenvolvimento e publicação

### Pré-requisitos

- Node.js e npm.
- Git.
- Conta e acesso ao repositório GitHub.
- Conta Cloudflare com configuração do Workers.
- Banco Turso/libSQL.
- Variáveis de ambiente e secrets necessários à aplicação.

### Clonar o repositório

```bash
git clone https://github.com/ricardokemp/solosmart.git
cd solosmart
```

### Instalar dependências do backend

```bash
cd backend
npm install
```

### Executar o backend localmente

```bash
npx wrangler dev
```

### Publicar o backend

Após configurar os secrets e validar o ambiente:

```bash
npx wrangler deploy
```

O frontend é publicado pelo GitHub Pages. As páginas devem apontar para a URL correta da API do Worker. Endereços locais, como `localhost`, devem ser usados somente no desenvolvimento.

> Os comandos e nomes de variáveis podem variar conforme os arquivos de configuração do backend. Consulte a configuração vigente antes de executar comandos em produção.

## 🔐 Segurança e isolamento de dados

- O frontend não é uma camada confiável para proteger dados.
- Regras de autorização devem ser aplicadas no backend em todas as operações protegidas.
- Consultas e alterações devem respeitar o contexto da empresa do usuário.
- Sessões devem ser validadas no servidor.
- Tokens e segredos devem permanecer em secrets ou variáveis privadas.
- A comunicação entre frontend e API deve utilizar HTTPS.
- Dados recebidos do navegador devem ser validados no backend.
- Integrações externas devem utilizar credenciais restritas e protegidas.

## 💳 Modelo SaaS e assinaturas

O modelo de negócio planejado é SaaS, com possibilidade de planos para diferentes perfis de operação, como produtores rurais, consultorias e empresas.

A evolução comercial poderá contemplar:

- Planos com preços e periodicidades configuráveis.
- Limites de usuários, propriedades ou recursos por plano.
- Contratação e alteração de planos.
- Cobranças recorrentes.
- Histórico de pagamentos.
- Cancelamento e renovação.
- Atualização automática do status da assinatura por notificações do provedor de pagamento.
- Regras de acesso conforme o estado da assinatura.

**Status:** o modelo comercial está em estudo. Gateway de pagamento, preços, checkout, webhooks e regras automáticas de cobrança ainda precisam ser definidos e implementados. A tabela `subscriptions` no banco, por si só, não representa um sistema de cobrança funcional.

## 🛣️ Roadmap

O roadmap separa a base arquitetural dos módulos que ainda precisam ser consolidados.

- [x] Repositório e publicação inicial do frontend no GitHub Pages.
- [x] Estrutura de backend com Cloudflare Workers.
- [x] Integração com banco Turso / libSQL.
- [x] Estrutura de autenticação com Better Auth.
- [x] Estruturas de dados para empresas e associações de usuários.
- [x] Estruturas de dados para propriedades, talhões e amostragem.
- [x] Estruturas de dados para análises e resultados de solo.
- [x] Estruturas de dados para dispositivos e leituras de sensores.
- [ ] Consolidar e validar os fluxos de autenticação e autorização.
- [ ] Finalizar a gestão de empresas, usuários e permissões.
- [ ] Consolidar os módulos de propriedades e talhões.
- [ ] Consolidar campanhas, pontos e amostras.
- [ ] Finalizar mapas e recursos geográficos.
- [ ] Aprimorar dashboards e relatórios técnicos.
- [ ] Implementar e validar a integração IoT.
- [ ] Definir planos, preços e limites comerciais.
- [ ] Escolher e integrar um provedor de pagamentos.
- [ ] Implementar cobrança recorrente, webhooks e gestão de assinaturas.
- [ ] Realizar testes integrados e preparar uma versão estável.

## 🌎 Visão de futuro

Evoluir o SoloSmart para uma plataforma integrada de gestão inteligente do solo, conectando dados de campo, propriedades, amostras, análises laboratoriais e monitoramento contínuo. A partir dessa base, ampliar a capacidade de gerar indicadores e apoiar decisões agronômicas.

## 📄 Licença

Projeto em desenvolvimento. A licença de distribuição será definida antes de uma eventual publicação comercial.

---

**SoloSmart**

*Tecnologia, dados e inteligência para o monitoramento do solo.* 🌱
