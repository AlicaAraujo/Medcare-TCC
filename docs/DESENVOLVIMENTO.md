# Desenvolvimento do MedCare

## Ambiente

O projeto utiliza Node.js, pnpm e Expo. As versões das dependências estão definidas em [package.json](../package.json) e [pnpm-lock.yaml](../pnpm-lock.yaml). A versão do Node.js deve ser compatível com o SDK Expo utilizado.

A autenticação e a persistência dos dados dependem de um projeto Supabase com o esquema e as políticas de acesso do MedCare.

## Dependências

```powershell
git clone https://github.com/AlicaAraujo/Medcare-TCC.git
cd Medcare-TCC
corepack pnpm install --frozen-lockfile
```

O uso de `--frozen-lockfile` mantém a instalação alinhada às versões registradas no arquivo de dependências.

## Configuração dos serviços

### Variáveis de ambiente

O arquivo `.env` contém a configuração de conexão com o Supabase, conforme o modelo [.env.example](../.env.example):

- `EXPO_PUBLIC_SUPABASE_URL`: endereço do projeto.
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`: chave pública de acesso à API.

O script de configuração local gera esse arquivo:

```powershell
corepack pnpm setup
```

O `.env` é ignorado pelo Git. As variáveis utilizadas no aplicativo são públicas; o acesso aos registros é controlado pela autenticação e pelas políticas RLS. Credenciais administrativas, como a chave `service_role`, não são utilizadas no cliente.

### Banco de dados

A inicialização manual de um banco novo utiliza os seguintes scripts, na ordem apresentada:

1. [Esquema atual](../supabase/schema.sql), incluindo os campos e a função de correção do histórico.
2. [Políticas de segurança](../supabase/migrations/20261020_account_security.sql).
3. [Permissões da API](../supabase/migrations/20261112_api_permissions.sql).
4. [Proteção contra medicamentos duplicados](../supabase/prevent_duplicate_medications.sql).

Em bancos existentes, as atualizações seguem as migrações ainda não aplicadas. O arquivo `schema.sql` reúne a estrutura atual para referência e inicialização.

### Autenticação

Os fluxos de confirmação de cadastro e recuperação de senha utilizam o serviço de e-mail configurado no Supabase. Os endereços de retorno autorizados devem corresponder ao ambiente de execução:

- Aplicativo instalado: `medcare://auth`.
- Aplicação web: origem do servidor utilizado, como `http://localhost:8081` no ambiente local.

## Execução local

```powershell
corepack pnpm start --web
```

Para iniciar o servidor de desenvolvimento do aplicativo nativo:

```powershell
corepack pnpm start
```

O Expo Go permite executar a interface, mas os alarmes Android dependem dos módulos nativos incorporados à compilação do MedCare.

## Compilação Android

```powershell
corepack pnpm dlx eas-cli build --platform android --profile preview
```

O perfil `preview`, definido em [eas.json](../eas.json), gera um APK de distribuição interna, independente do servidor de desenvolvimento. O número da compilação é gerenciado remotamente e incrementado a cada build desse perfil.

A compilação requer autenticação no Expo, vínculo com o projeto EAS e as duas variáveis públicas de conexão configuradas no ambiente `preview`. Para compilações em outra conta Expo, o vínculo do projeto deve corresponder à conta utilizada.

A pasta `android/` é gerada no prebuild. As configurações nativas versionadas estão em [app.json](../app.json) e [plugins/withMedCareAlarms.js](../plugins/withMedCareAlarms.js).

## Verificações

| Comando                      | Finalidade                                   |
| ---------------------------- | -------------------------------------------- |
| `corepack pnpm typecheck`    | Análise de tipos.                            |
| `corepack pnpm test`         | Testes de lógica com dependências simuladas. |
| `corepack pnpm test:browser` | Fluxos da interface em navegador isolado.    |
| `corepack pnpm format:check` | Conferência da formatação.                   |
| `corepack pnpm setup:check`  | Diagnóstico da configuração local.           |

Os testes de lógica e de interface utilizam dependências ou respostas simuladas. A entrega de e-mails, o comportamento dos alarmes e as permissões do sistema exigem verificação no ambiente configurado e em aparelho real.
