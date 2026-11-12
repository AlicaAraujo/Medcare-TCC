# MedCare

**Aplicativo para organização de medicamentos e acompanhamento da rotina de doses.**

O MedCare é um projeto desenvolvido no contexto de um Trabalho de Conclusão de Curso (TCC). A proposta é reunir, em uma interface simples, os medicamentos cadastrados pelo usuário, seus horários, lembretes e o histórico de doses registradas.

O aplicativo está em desenvolvimento. Este repositório reúne o código-fonte, os scripts do banco de dados, os testes automatizados e a documentação técnica do projeto.

## Objetivo

Apoiar a organização da rotina de medicamentos, permitindo consultar horários e registrar doses tomadas ou não tomadas. O projeto busca oferecer uma experiência clara, com informações vinculadas à conta de cada usuário e confirmação de ações importantes.

## Funcionalidades

| Área | Recursos implementados |
| --- | --- |
| Acesso | Boas-vindas, cadastro, login por e-mail e senha, confirmação de e-mail e recuperação de senha. |
| Medicamentos | Cadastro, edição e remoção da rotina, com nome, dosagem, quantidade por dose, horário e observações. |
| Rotina diária | Consulta dos medicamentos do dia e resumo de doses tomadas, pendentes e não tomadas. |
| Registro de doses | Confirmação de dose tomada ou não tomada, com controle de duplicidade por medicamento e dia. |
| Histórico | Consulta por hoje, últimos 7 dias e últimos 30 dias, preservando registros de medicamentos removidos da rotina. |
| Lembretes | Notificações locais no celular, ativação por medicamento, adiamento de 10 minutos e teste de notificação. |
| Perfil | Consulta do e-mail da conta, edição do nome e encerramento da sessão. |
| Interface | Ícones Lucide, transições curtas, formulários com validação e diálogos de confirmação. |

Cada conta começa sem medicamentos cadastrados. O aplicativo não preenche a rotina com dados de demonstração.

## Tecnologias

| Tecnologia | Uso no projeto |
| --- | --- |
| TypeScript | Tipagem e implementação da lógica do aplicativo. |
| React Native e Expo | Desenvolvimento da interface e integração com recursos do dispositivo. |
| React Native Web | Execução da interface no navegador. |
| Supabase Auth | Autenticação, sessão e fluxos de confirmação e recuperação por e-mail. |
| PostgreSQL e Supabase Data API | Persistência e acesso aos medicamentos e registros de doses. |
| Row Level Security (RLS) | Políticas de acesso aos registros conforme o usuário autenticado. |
| Expo SQLite | Cache da última consulta no aplicativo nativo. |
| AsyncStorage | Persistência da sessão de autenticação. |
| Expo Notifications | Agendamento de notificações locais no celular. |
| Lucide React Native | Ícones da interface. |
| pnpm | Gerenciamento de dependências. |

As versões utilizadas estão definidas no [package.json](package.json) e no [pnpm-lock.yaml](pnpm-lock.yaml).

## Organização dos dados

O Supabase é a fonte principal dos dados. Após a autenticação, o aplicativo consulta os medicamentos e o histórico vinculados à conta e mantém uma cópia local da última consulta: SQLite no celular e `localStorage` no navegador.

- O cache permite consultar os últimos dados carregados quando a conexão com o serviço falha; não oferece edição offline nem carregamento completo do site sem internet.
- Cadastros, alterações e registros de doses exigem conexão.
- As políticas SQL restringem o acesso aos registros por usuário quando aplicadas no banco.
- O histórico preserva os dados do medicamento no momento em que a dose foi registrada.
- Ao sair da conta, o aplicativo remove o cache da conta e cancela os lembretes agendados no aparelho.

## Estrutura do repositório

```text
medcare-app/
|-- App.tsx                 # Entrada, navegação e telas da área autenticada
|-- app.json                # Configuração do Expo e das plataformas
|-- src/                    # Interface, autenticação, dados e notificações
|-- scripts/                # Assistentes de configuração e diagnóstico
|-- supabase/
|   |-- schema.sql          # Estrutura das tabelas
|   |-- migrations/         # Alterações e políticas do banco
|   `-- emails/             # Modelos de e-mails de autenticação
|-- tests/                  # Testes de lógica e fluxos no navegador
|-- .env.example            # Modelo das variáveis de ambiente
|-- package.json            # Dependências e comandos do projeto
|-- TESTAR.md               # Configuração detalhada e roteiro de testes
`-- GITHUB.md               # Orientações de versionamento
```

## Executar localmente

### Pré-requisitos

- Node.js compatível com as dependências do projeto e Corepack disponível no terminal.
- Git e acesso ao repositório.
- Projeto Supabase com autenticação por e-mail, tabelas, permissões de acesso pela API e políticas RLS configuradas.
- Para testes nativos, dispositivo ou emulador com ambiente compatível com o SDK Expo utilizado.

### 1. Obter o código e instalar dependências

```powershell
git clone https://github.com/AlicaAraujo/Medcare-TCC.git
cd Medcare-TCC
corepack pnpm install
```

Se o projeto já estiver no computador, abra o terminal na pasta existente e execute apenas a instalação das dependências.

### 2. Configurar os serviços

Siga a seção de configuração do [guia de testes](TESTAR.md) para preparar o Supabase, os endereços de retorno da autenticação e o envio de e-mails. Os arquivos de banco devem ser aplicados na ordem indicada: [schema.sql](supabase/schema.sql) e depois a [migração de segurança](supabase/migrations/20261020_account_security.sql).

Além das políticas RLS, as tabelas precisam de permissões explícitas para os papéis que acessam a API quando a exposição automática estiver desativada. A configuração do serviço deve ser validada antes do uso com dados reais.

Para criar o arquivo `.env` com a URL do projeto e a chave pública `publishable`, execute:

```powershell
corepack pnpm setup
corepack pnpm setup:check
```

O formato das variáveis está disponível em [.env.example](.env.example). O assistente configura a conexão local; ele não cria o projeto Supabase nem configura o provedor de e-mails. Reinicie o Expo sempre que alterar essas variáveis.

### 3. Abrir no navegador

```powershell
corepack pnpm start --web
```

Abra o endereço exibido no terminal, normalmente `http://localhost:8081`. Caso outra porta seja utilizada, ajuste também os endereços de retorno permitidos no Supabase.

### 4. Abrir no celular

```powershell
corepack pnpm start
```

Use um Expo Go compatível com o SDK do projeto para os fluxos suportados. Para validar os links de confirmação e recuperação com o esquema `medcare://auth`, utilize um build próprio do aplicativo.

Com Android SDK, JDK e dispositivo configurados, o build Android pode ser gerado com:

```powershell
corepack pnpm exec expo run:android --device
```

## Testes e validação

| Comando | Finalidade |
| --- | --- |
| `corepack pnpm typecheck` | Verificar os tipos TypeScript. |
| `corepack pnpm test` | Executar os testes automatizados de lógica. |
| `corepack pnpm setup:check` | Executar o diagnóstico inicial da configuração do Supabase. |
| `corepack pnpm exec expo export --platform web` | Verificar a geração do pacote web. |

Os testes de lógica abrangem validações de entrada, datas locais, isolamento do cache, filtros por usuário, duplicidade de doses, links de autenticação e agendamento de notificações com dependências simuladas.

Os arquivos `tests/browser-*.cjs` contêm verificações adicionais da interface com Playwright. Os testes de conta e autenticação utilizam respostas simuladas em um ambiente de teste separado.

A entrega real de e-mails, as permissões do banco e as notificações em aparelhos físicos precisam de validação no ambiente configurado. O roteiro completo, com ações e resultados esperados, está em [TESTAR.md](TESTAR.md).

## Escopo e limitações

- A rotina atual utiliza um horário diário por medicamento, com frequência fixa de todos os dias.
- As notificações são locais e estão disponíveis no aplicativo para celular. O navegador permite gerenciar as preferências, mas não emite esses avisos.
- A entrega de notificações depende das permissões e das restrições do sistema operacional.
- Cadastro, confirmação de e-mail e recuperação de senha dependem da configuração do Supabase e do serviço de envio de e-mails.
- A implementação disponível não representa, por si só, uma versão validada para uso em produção.

O MedCare é uma ferramenta de organização pessoal. Não define tratamentos, não recomenda dosagens e não substitui orientações de profissionais de saúde.

## Segurança e versionamento

Não inclua senhas, credenciais SMTP, chaves secretas, arquivos `.env` ou dados pessoais no repositório. O aplicativo utiliza somente a URL do projeto e a chave pública `publishable`; chaves `service_role` não devem ser usadas no cliente.

O [.gitignore](.gitignore) exclui configurações locais, dependências e arquivos temporários. O arquivo `.env.example` permanece versionado para documentar as variáveis necessárias. As orientações para commits e envio de alterações estão em [GITHUB.md](GITHUB.md).

## Autoria

Desenvolvido por **Alícia Oliveira Araújo**, no contexto do seu Trabalho de Conclusão de Curso.
