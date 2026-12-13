# 🌱 SoloSmart

### Gestão de propriedades rurais, talhões e amostragem do solo

![Status](https://img.shields.io/badge/status-em%20desenvolvimento-orange)
![Frontend](https://img.shields.io/badge/frontend-GitHub%20Pages-222222)
![Backend](https://img.shields.io/badge/backend-Cloudflare%20Workers-F38020)
![Database](https://img.shields.io/badge/database-Turso%20%2F%20libSQL-4FF8D2)
![Auth](https://img.shields.io/badge/auth-Better%20Auth-2563EB)

O **SoloSmart** é uma aplicação web para organizar a operação de propriedades rurais e acompanhar o processo de amostragem do solo. A plataforma reúne empresas, propriedades, talhões, campanhas, pontos georreferenciados e amostras em uma única interface, com acesso autenticado e dados persistidos em banco de dados na nuvem.

O projeto está em desenvolvimento. Este documento diferencia os recursos presentes na aplicação e na API das funcionalidades que ainda fazem parte do planejamento.

## 🌐 Acessos

| Ambiente | Endereço |
|---|---|
| Aplicação web | https://ricardokemp.github.io/solosmart/ |
| Repositório | https://github.com/ricardokemp/solosmart |

## ✨ Funcionalidades disponíveis

### Conta, autenticação e empresas
- Cadastro de conta com dados da empresa e do responsável.
- Autenticação por e-mail e senha com Better Auth.
- Gerenciamento de sessão e encerramento de sessão.
- Perfil do usuário e alteração de dados da conta.
- Cadastro e consulta de empresas vinculadas ao usuário.
- Associação de usuários às empresas com papéis de acesso.
- Contexto de empresa utilizado para organizar e restringir os dados operacionais.

### Dashboard
- Visão geral da operação.
- Resumo de empresas, propriedades, talhões, campanhas e pontos de coleta.
- Acesso rápido aos módulos operacionais.

### Propriedades rurais
- Cadastro e consulta de propriedades.
- Informações de identificação e localização, incluindo município e estado.
- Registro da área total em hectares.
- Consulta das propriedades vinculadas à empresa selecionada.

### Talhões
- Cadastro e consulta de talhões associados às propriedades.
- Registro de informações de área e identificação.
- Filtro por propriedade para facilitar a consulta.

### Campanhas de coleta
- Cadastro e consulta de campanhas de amostragem.
- Associação das campanhas à empresa e à propriedade correspondente.
- Filtro por propriedade na listagem de campanhas.

### Amostras e pontos de coleta
- Cadastro e consulta de amostras vinculadas ao processo de coleta.
- Registro de profundidade padronizada e coordenadas geográficas.
- Filtro de amostras por propriedade.
- Organização dos pontos de coleta com latitude e longitude.

### Mapas
- Visualização geográfica dos pontos de amostragem.
- Filtro por propriedade para concentrar a visualização em uma área.
- Exibição e padronização das coordenadas geográficas.

### Relatórios
- Página de relatórios com opções de consulta por categoria.
- Visões relacionadas a amostras, análises, propriedades, talhões, campanhas e indicadores gerais.
- Filtros para delimitar os dados exibidos.

### Empresa, perfil e configurações
- Consulta e edição de informações da empresa.
- Área de gerenciamento do perfil e da conta.
- Preferências de interface e opções relacionadas à sessão.

> A disponibilidade de uma página na interface não significa que todos os recursos avançados daquele domínio estejam implementados. Por exemplo, a aplicação possui telas de relatórios, mas isso não representa um módulo completo de análises laboratoriais ou exportações avançadas.

## 🧭 Situação dos módulos

| Módulo | Situação no código atual |
|---|---|
| Cadastro, login e sessão | Implementado com Better Auth |
| Empresas e vínculos | Cadastro e consulta disponíveis, com associação por papel |
| Dashboard | Visão geral integrada à API |
| Propriedades | Cadastro e consulta integrados à API |
| Talhões | Cadastro e consulta integrados à API |
| Campanhas | Cadastro e consulta integrados à API |
| Pontos de coleta | Cadastro e consulta integrados à API |
| Amostras | Interface e fluxo de cadastro/listagem em evolução |
| Mapas | Visualização com filtro por propriedade |
| Relatórios | Interface de consulta disponível, em evolução |
| Análises laboratoriais | Estruturas de dados previstas, fluxo completo não confirmado |
| Fotografias e anexos | Não apresentar como módulo ativo da navegação atual |
| IoT e sensores | Estruturas previstas no banco, integração operacional não concluída |
| Planos e pagamentos SaaS | Não implementados |

## 🏗️ Arquitetura

A solução separa a interface web, a API, a autenticação e a persistência dos dados.

```text
                         USUÁRIO
                            |
                            v
                 +----------------------+
                 |     GitHub Pages     |
                 |       Frontend       |
                 |    HTML / CSS / JS   |
                 +----------------------+
                            |
                       HTTPS / API
                            |
                            v
                 +----------------------+
                 |  Cloudflare Workers  |
                 |        Backend       |
                 |                      |
                 | - Rotas e APIs       |
                 | - Regras de negócio  |
                 | - Validações         |
                 | - Autorização        |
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
```

### Tecnologias

| Tecnologia | Uso |
|---|---|
| HTML5, CSS3 e JavaScript | Interface web e interações |
| TypeScript | Backend e regras da API |
| Git e GitHub | Versionamento |
| GitHub Pages | Hospedagem do frontend |
| Cloudflare Workers | Execução da API |
| Wrangler | Desenvolvimento e publicação do Worker |
| Better Auth | Autenticação e sessões |
| Turso / libSQL | Banco de dados relacional |
| Drizzle ORM | Integração e schema do banco |
| OpenStreetMap | Base cartográfica utilizada nos recursos de mapa |

### Fluxo de dados

1. O usuário acessa a aplicação publicada no GitHub Pages.
2. O frontend realiza requisições HTTPS para o Cloudflare Worker.
3. O backend valida a sessão do usuário nas operações protegidas.
4. A API verifica o vínculo ativo do usuário com a empresa solicitada.
5. O Worker consulta ou altera os dados no Turso.
6. A resposta da API atualiza a interface.

## 🔌 API

A API está implementada em `backend/src/index.ts`. Entre as rotas disponíveis estão:

| Método | Rota | Finalidade |
|---|---|---|
| GET | `/api/health` | Verifica a disponibilidade do Worker |
| GET | `/api/health/database` | Verifica a conexão com o Turso |
| / | `/api/auth/*` | Rotas de autenticação do Better Auth |
| POST | `/api/profile/bootstrap` | Cria ou sincroniza o perfil de negócio do usuário autenticado |
| POST | `/api/onboarding` | Cadastro inicial do responsável e da empresa |
| GET, POST | `/api/companies` | Lista ou cria empresas vinculadas ao usuário |
| GET | `/api/overview` | Retorna dados consolidados para o dashboard |
| GET, POST | `/api/companies/{companyId}/properties` | Lista ou cadastra propriedades |
| GET, POST | `/api/companies/{companyId}/properties/{propertyId}/fields` | Lista ou cadastra talhões |
| GET, POST | `/api/companies/{companyId}/campaigns` | Lista ou cadastra campanhas |
| GET, POST | `/api/companies/{companyId}/campaigns/{campaignId}/points` | Lista ou cadastra pontos de coleta |

As rotas de negócio exigem sessão válida e verificam a associação ativa do usuário à empresa. Consulte o código do Worker e a documentação em `docs/auth-and-companies.md` para detalhes dos contratos e regras.

## 🗄️ Banco de dados

O banco de desenvolvimento utiliza **Turso, baseado em libSQL**. O schema e as migrations estão versionados no repositório.

Entre os principais grupos de dados estão:

- Autenticação: usuários, contas, sessões e verificações do Better Auth.
- Organização: usuários de negócio, empresas e vínculos de associação.
- Operação rural: propriedades e talhões.
- Amostragem: campanhas, pontos de coleta e amostras.
- Evolução planejada: análises de solo, resultados, dispositivos, leituras de sensores e metadados de arquivos.

A existência de uma tabela ou estrutura no banco não comprova, por si só, que exista uma tela, API ou fluxo operacional concluído para aquele recurso.

### Migrations

As migrations SQL estão distribuídas entre `database/migrations/` e `backend/database/`. Aplique-as na ordem definida pelo projeto antes de utilizar um banco novo. Consulte os arquivos de migration e o README do backend para a sequência vigente.

## 📁 Estrutura do repositório

```text
solosmart/
├── index.html
├── pages/
│   ├── login.html
│   ├── cadastro.html
│   ├── dashboard.html
│   ├── empresa.html
│   ├── propriedades.html
│   ├── talhoes.html
│   ├── campanhas.html
│   ├── amostras.html
│   ├── mapas.html
│   ├── relatorios.html
│   ├── meu-perfil.html
│   ├── configuracoes.html
│   └── auth.js
├── backend/
│   ├── src/
│   │   ├── index.ts
│   │   ├── auth.ts
│   │   └── db/
│   ├── database/
│   ├── scripts/
│   ├── tests/
│   ├── package.json
│   └── wrangler.toml
├── database/
│   └── migrations/
├── docs/
└── README.md
```

## ⚙️ Desenvolvimento local

### Pré-requisitos

- Node.js e npm.
- Git.
- Credenciais de desenvolvimento do Turso.
- Segredos e variáveis necessários ao Better Auth e ao Cloudflare Workers.

### Clonar o projeto

```bash
git clone https://github.com/ricardokemp/solosmart.git
cd solosmart
```

### Instalar dependências

```bash
cd backend
npm install
```

### Configurar variáveis locais

Copie `.dev.vars.example` para `.dev.vars` e preencha os valores do ambiente local. Não versione o arquivo `.dev.vars`.

As variáveis incluem:

- `TURSO_DATABASE_URL`
- `TURSO_AUTH_TOKEN`
- `BETTER_AUTH_SECRET`
- `BETTER_AUTH_URL`
- `APP_ORIGIN`

O segredo do Better Auth deve ser forte e mantido fora do código-fonte.

### Executar localmente

```bash
npm run dev
```

### Validar o backend

```bash
npm run typecheck
npm test
npm run build
```

O teste de integração com a API remota é opcional e depende das variáveis `SOLOSMART_API_URL` e `SOLOSMART_APP_ORIGIN`. Execute-o somente contra um ambiente isolado de desenvolvimento, nunca contra produção.

### Publicar o backend

Depois de configurar e validar os secrets no ambiente Cloudflare:

```bash
npm run deploy
```

O frontend é publicado pelo GitHub Pages. A URL da API configurada no frontend deve corresponder ao ambiente desejado.

## 🔐 Segurança

- Nunca armazene tokens ou segredos no frontend.
- Mantenha credenciais do Turso e do Better Auth em secrets do Worker ou em `.dev.vars` local.
- Não versione arquivos com credenciais.
- Valide a sessão no backend em todas as operações protegidas.
- Verifique o vínculo ativo do usuário com a empresa antes de acessar dados empresariais.
- Não confie em identificadores de empresa enviados pelo navegador sem validação de autorização.
- Utilize HTTPS nas comunicações.
- A verificação de e-mail ainda depende da configuração de um provedor de envio. Esse ponto precisa ser resolvido antes de uma operação em produção.

## 🧪 Integração contínua e testes

O backend possui testes automatizados de schema e configuração, verificação de tipos TypeScript e validação de build do Worker. O projeto também inclui um teste de integração opcional para os principais fluxos de autenticação, onboarding, criação de dados e isolamento entre empresas.

## 🚧 Próximas evoluções

- Consolidar os fluxos de autenticação, verificação de e-mail e recuperação de conta.
- Ampliar a gestão de usuários, equipes e permissões.
- Completar os fluxos operacionais de amostras e pontos de coleta.
- Evoluir os relatórios e recursos de exportação.
- Implementar o fluxo de análises laboratoriais e resultados.
- Desenvolver a integração com dispositivos IoT e sensores.
- Definir planos, limites comerciais e provedor de pagamentos.
- Implementar cobrança recorrente e gestão de assinaturas.
- Reforçar testes integrados, auditoria e controles de segurança antes da produção.

## 📄 Licença

Projeto em desenvolvimento. A licença de distribuição será definida antes de uma eventual publicação comercial.

---

**SoloSmart**  
*Tecnologia e informação para uma gestão mais inteligente do solo.* 🌱
