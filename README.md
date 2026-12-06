# 🌱 SoloSmart

### Plataforma Inteligente de Gestão, Amostragem e Monitoramento do Solo

![Status](https://img.shields.io/badge/status-em%20desenvolvimento-orange)
![Platform](https://img.shields.io/badge/platform-Web-blue)
![Frontend](https://img.shields.io/badge/frontend-GitHub%20Pages-222222)
![Backend](https://img.shields.io/badge/backend-Cloudflare%20Workers-F38020)
![Database](https://img.shields.io/badge/database-Turso%20%2F%20libSQL-4FF8D2)
![Storage](https://img.shields.io/badge/storage-Google%20Drive-34A853)

## 🌐 Acessos

| Ambiente | Endereço |
|---|---|
| Plataforma SoloSmart | https://ricardokemp.github.io/solosmart/ |
| Página administrativa auxiliar | [Acessar administração](https://script.google.com/macros/s/AKfycbwnoexJLhyvX_fMpWRB_iE5PE-bwxNNdjVmhZo0puKjhklXPy3X1QrUA0vyocxtMWvC/exec?pagina=admin) |
| Página de testes auxiliar | [Acessar testes](https://script.google.com/macros/s/AKfycbwnoexJLhyvX_fMpWRB_iE5PE-bwxNNdjVmhZo0puKjhklXPy3X1QrUA0vyocxtMWvC/exec?pagina=teste) |

## 📌 Sobre o projeto

O **SoloSmart** é uma plataforma web para gerenciamento de propriedades rurais, amostragem georreferenciada do solo, integração com dispositivos IoT e armazenamento de informações agrícolas.

O objetivo é oferecer uma solução acessível e escalável para produtores rurais, empresas de agronomia, consultorias agrícolas e profissionais que trabalham com análise e monitoramento do solo.

A plataforma está sendo estruturada no modelo SaaS (*Software as a Service*), com suporte a múltiplas empresas, usuários e níveis de acesso.

## 🎯 Objetivos

- Digitalizar o processo de amostragem do solo.
- Registrar pontos de coleta com coordenadas GPS.
- Armazenar fotografias e documentos.
- Gerenciar propriedades rurais e talhões.
- Integrar sensores e dispositivos IoT.
- Monitorar variáveis físicas e químicas do solo.
- Disponibilizar dashboards e relatórios.
- Centralizar informações históricas.
- Oferecer acesso multiusuário e multiempresa.

## 🚀 Módulos da plataforma

### 1. Gestão de usuários
- Cadastro de empresas e usuários.
- Login e autenticação.
- Controle de permissões e associação de usuários às empresas.
- Administração de contas.
- Estrutura para gestão de assinaturas.

### 2. Gestão de propriedades
- Cadastro de propriedades rurais.
- Cadastro de talhões.
- Identificação geográfica.
- Registro de áreas em hectares.
- Visualização em mapas.

### 3. Amostragem do solo
- Criação de campanhas de amostragem.
- Cadastro de pontos de coleta.
- Registro de coordenadas GPS.
- Identificação de profundidade.
- Registro de data e responsável.
- Inclusão de observações.
- Identificação individual das amostras.
- Histórico de coletas.

### 4. Fotografias e documentos
- Registro fotográfico das coletas.
- Associação de imagens às amostras.
- Armazenamento de documentos.
- Integração com Google Apps Script e Google Drive.
- Registro no banco de dados dos metadados e vínculos dos arquivos.

### 5. Integração IoT
- Cadastro de dispositivos e sensores.
- Recebimento e histórico de medições.
- Monitoramento de umidade, temperatura e condutividade elétrica.
- Geração de alertas.

### 6. Dashboard e relatórios
- Indicadores gerais.
- Visualização geográfica.
- Histórico de amostragens.
- Gráficos de monitoramento.
- Relatórios técnicos.
- Exportação de dados.

## 🏗️ Arquitetura tecnológica

O SoloSmart utiliza serviços especializados para hospedagem da interface, processamento das requisições, persistência de dados e armazenamento de arquivos.

| Tecnologia | Responsabilidade |
|---|---|
| HTML5 | Estrutura das interfaces |
| CSS3 | Estilização |
| JavaScript | Funcionalidades do frontend |
| TypeScript | Implementação do backend |
| Git / GitHub | Versionamento e código-fonte |
| GitHub Pages | Hospedagem do frontend |
| Cloudflare Workers | Backend, APIs e regras de negócio |
| Turso / libSQL | Banco de dados relacional |
| Better Auth | Autenticação e gerenciamento de sessões |
| Google Apps Script | Integração e processamento de fotografias |
| Google Drive | Armazenamento de fotografias e arquivos |
| OpenStreetMap | Mapas e geolocalização |

### Visão geral

```text
                         USUÁRIO
                            |
                            v
                  +--------------------+
                  |    GitHub Pages    |
                  |      Frontend      |
                  +--------------------+
                            |
                         HTTPS / API
                            |
                            v
                  +--------------------+
                  | Cloudflare Workers |
                  |      Backend       |
                  |                    |
                  | - APIs             |
                  | - Autenticação     |
                  | - Regras de negócio|
                  | - Validações       |
                  +--------------------+
                         /       \
                        /         \
                       v           v
             +----------------+  +-------------------+
             | Turso / libSQL |  | Google Apps Script|
             | Banco de dados |  | Integração de     |
             | relacional     |  | fotografias       |
             +----------------+  +-------------------+
                                          |
                                          v
                                  +-------------------+
                                  |    Google Drive   |
                                  | Fotografias e     |
                                  | documentos        |
                                  +-------------------+
```

### Responsabilidades dos serviços

**GitHub Pages**

Publica as páginas da aplicação. O frontend é servido pelo GitHub Pages e realiza chamadas HTTPS para a API do backend.

**Cloudflare Workers**

Executa a camada de backend, disponibilizando APIs, validando requisições, verificando sessões e permissões e aplicando as regras de negócio.

**Turso / libSQL**

É o banco de dados relacional principal da plataforma. Armazena os dados de empresas, usuários, propriedades, campanhas, pontos de amostragem, amostras e metadados dos arquivos.

**Google Apps Script e Google Drive**

São utilizados no fluxo de recebimento e armazenamento de fotografias e documentos. O Google Drive armazena os arquivos, enquanto o Turso mantém os metadados e relacionamentos necessários à aplicação.

## 🗄️ Banco de dados

O banco de dados principal do SoloSmart é o **Turso, baseado em libSQL**. A estrutura é mantida por migrations SQL versionadas no repositório.

Banco de desenvolvimento:

```text
libsql://solosmart-dev-rwkemp.aws-sa-east-1.turso.io
```

O endereço identifica o banco, mas não concede acesso por si só. O token de autenticação deve permanecer em configuração privada e nunca deve ser publicado no repositório.

### Principais entidades

| Entidade | Descrição |
|---|---|
| companies | Empresas cadastradas |
| users | Usuários da plataforma |
| memberships | Vínculo entre usuários e empresas |
| properties | Propriedades rurais |
| sampling_campaigns | Campanhas de amostragem |
| sampling_points | Pontos de coleta |
| soil_samples | Amostras de solo |
| stored_files | Metadados dos arquivos armazenados |
| sample_attachments | Vínculos entre amostras e arquivos |

Outras entidades, incluindo dispositivos, leituras IoT e assinaturas, poderão ser adicionadas conforme a evolução dos módulos. A estrutura efetiva do banco deve ser consultada nas migrations.

## 📂 Estrutura do repositório

Estrutura principal do projeto:

```text
solosmart/
│
├── index.html
│
├── assets/
│   ├── css/
│   ├── js/
│   └── images/
│
├── pages/
│   ├── login.html
│   ├── cadastro.html
│   ├── dashboard.html
│   ├── propriedades.html
│   ├── talhoes.html
│   ├── amostras.html
│   ├── fotografias.html
│   ├── mapas.html
│   └── relatorios.html
│
├── backend/
│   └── src/
│       └── index.ts
│
├── database/
│   └── migrations/
│       └── 0001_initial_schema.sql
│
└── README.md
```

A estrutura pode conter arquivos adicionais de configuração, dependências, testes e migrations conforme a evolução do projeto.

## ⚙️ Configuração e desenvolvimento

### Pré-requisitos

- Node.js e npm.
- Git.
- Conta no GitHub.
- Conta no Cloudflare.
- Banco de dados Turso.
- Google Apps Script e Google Drive configurados para a integração de arquivos.

### 1. Clonar o repositório

```bash
git clone https://github.com/ricardokemp/solosmart.git
cd solosmart
```

### 2. Instalar as dependências do backend

```bash
cd backend
npm install
```

### 3. Configurar credenciais

As credenciais devem ser configuradas no ambiente do backend e nos secrets do Cloudflare Workers, conforme os nomes definidos na configuração e no código do projeto.

Nunca publique no GitHub:

- Token de autenticação do Turso.
- Segredos utilizados pelo Better Auth.
- Tokens e credenciais de serviços externos.
- Chaves privadas de integração.

### 4. Executar o backend localmente

```bash
cd backend
npx wrangler dev
```

Esse comando inicia o Worker em ambiente local para desenvolvimento e testes. Ele não substitui a publicação do backend.

### 5. Publicar o backend

Após validar as alterações:

```bash
cd backend
npx wrangler deploy
```

### 6. Publicar o frontend

O frontend é publicado pelo GitHub Pages, utilizando o repositório:

https://github.com/ricardokemp/solosmart

As páginas publicadas devem utilizar o endereço público do Cloudflare Worker para acessar a API. Endereços como `localhost` devem ser usados somente durante o desenvolvimento local.

## 🔐 Segurança

A segurança é um requisito fundamental da plataforma.

A arquitetura considera:

- Autenticação de usuários com Better Auth.
- Controle de acesso por empresa.
- Separação dos dados entre clientes.
- Validação das requisições no backend.
- Proteção das sessões e credenciais.
- Verificação de permissões nas operações.
- Comunicação por HTTPS.
- Armazenamento de arquivos separado do banco de dados.
- Proteção de tokens e secrets por configurações privadas.

O frontend não deve ser considerado uma camada de segurança. As permissões e validações de acesso devem ser verificadas no backend.

Senhas e tokens não devem ser armazenados em planilhas, arquivos públicos ou diretamente no código-fonte.

## 💰 Modelo de negócio

O SoloSmart está sendo desenvolvido como uma plataforma SaaS.

A proposta comercial prevê:

- Plano gratuito para experimentação.
- Plano profissional para consultorias e produtores.
- Plano empresarial para grandes operações.
- Recursos adicionais conforme o plano contratado.

Os limites e valores dos planos serão definidos durante o desenvolvimento.

## 🛣️ Roadmap

O projeto está em desenvolvimento contínuo. O status de cada módulo deve ser atualizado conforme sua implementação e validação.

- [x] Criação do projeto SoloSmart.
- [x] Publicação inicial do frontend no GitHub Pages.
- [x] Estruturação do backend com Cloudflare Workers.
- [x] Integração do projeto com Turso / libSQL.
- [x] Estrutura inicial de autenticação com Better Auth.
- [x] Estruturação inicial das migrations SQL.
- [x] Integração de fotografias com Google Apps Script e Google Drive.
- [ ] Consolidação dos módulos da plataforma.
- [ ] Finalização da gestão de empresas, usuários e permissões.
- [ ] Aprimoramento do dashboard.
- [ ] Finalização da gestão de propriedades rurais e talhões.
- [ ] Consolidação do módulo de amostragem.
- [ ] Integração completa com GPS e mapas.
- [ ] Finalização do módulo de fotografias e documentos.
- [ ] Desenvolvimento de relatórios técnicos.
- [ ] Integração com dispositivos IoT.
- [ ] Implementação de planos e assinaturas.
- [ ] Testes integrados e publicação da primeira versão estável.

## 🌎 Visão de futuro

Transformar o SoloSmart em uma plataforma completa de gestão inteligente do solo, integrando amostragem, geolocalização, análise de dados, sensoriamento IoT e inteligência artificial.

A visão é conectar informações de campo, análises laboratoriais e monitoramento contínuo em um único ambiente digital.

## 📄 Licença

Projeto em desenvolvimento. A definição da licença de distribuição será realizada antes da publicação comercial.

---

**SoloSmart**

*Tecnologia, dados e inteligência para o monitoramento do solo.* 🌱
