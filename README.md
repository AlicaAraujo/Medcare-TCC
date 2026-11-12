# MedCare

Aplicativo React Native, Expo e TypeScript para organizar medicamentos de uso
diario. Icones Lucide, autenticacao Supabase e dados PostgreSQL protegidos por RLS.
No celular, SQLite guarda a ultima consulta para leitura quando estiver offline.
No navegador, esse cache usa localStorage. Alteracoes exigem conexao.

## Preparar o Supabase

Para instrucoes detalhadas e roteiro de validacao de todas as telas, veja
[TESTAR.md](TESTAR.md). A conta externa do Supabase precisa ser criada por voce;
o codigo do app nao cria nem configura essa conta automaticamente.

1. Crie um projeto Supabase e ative o provedor Email em Authentication.
2. Ative **Confirm email** e defina a senha minima com 8 caracteres.
3. No SQL Editor execute `supabase/schema.sql` e depois
   `supabase/migrations/20261020_account_security.sql`.
   Em um banco antigo, a migracao preserva os dados e troca as politicas de acesso.
   Se houver registros antigos vinculados ao usuario errado, ela falha e reverte
   a transacao: corrija esses registros antes de reaplicar.
4. Em Authentication > URL Configuration configure a Site URL e as Redirect URLs:
   - desenvolvimento web: `http://localhost:8081` (inclua a porta real utilizada);
   - build mobile: `medcare://auth`;
   - producao web: a URL HTTPS definitiva.
5. Configure o envio de e-mails do Supabase. Para usuarios externos ao ambiente de
   teste do projeto, configure seu provedor SMTP antes de disponibilizar o app.
6. Crie `.env` a partir de `.env.example` e preencha a URL do projeto e sua chave
   **publishable**, nunca `service_role` ou uma chave secreta.

```powershell
corepack pnpm install
corepack pnpm setup
corepack pnpm setup:check
corepack pnpm start --web
```

Reinicie o Expo apos alterar o `.env`. Sem configuracao valida, o app permanece
nas telas publicas: nao existe login de demonstracao nem conta de exemplo.
O aviso "O servico de acesso ainda nao esta disponivel" nas telas de acesso
indica que a URL ou a chave publica do Supabase nao foi configurada no app.

## Celular

```powershell
corepack pnpm start
```

Use um Expo Go compativel com o SDK do projeto. Para testar integralmente links de
confirmacao/recuperacao com o esquema `medcare://`, use um development build ou
build instalado do aplicativo. O esquema proprio nao representa um link do Expo Go.
No Windows com Android Studio configurado, `corepack pnpm exec expo run:android`
compila e instala uma versao de desenvolvimento (requer Android SDK/JDK).

As notificacoes sao locais no celular. O navegador salva as preferencias mas nao
emite avisos, nem informa que um agendamento ficticio foi realizado.
O sistema operacional pode limitar o horario de entrega. Valide em aparelho fisico.

## Fluxos

- Boas-vindas com Criar conta e Ja tenho conta; sessoes ativas entram direto.
- Cadastro, confirmacao de e-mail, login, sessao persistida e logout.
- Recuperacao por e-mail e formulario de nova senha ao abrir o link.
- Reenvio da confirmacao e aviso para links de acesso invalidos ou vencidos.
- Dados e cache separados por usuario; cache removido ao sair.
- Cadastro, edicao e arquivamento de medicamentos, com confirmacao de exclusao.
- Um horario diario por medicamento. Frequencia fixa: todos os dias.
- Registro tomado/nao tomado, protegido contra duplicacao pelo banco.
- Historico de hoje, 7 e 30 dias, inclusive medicamentos arquivados.
- Snapshot da dose preservado quando o medicamento e editado depois.
- Lembretes e adiamento manual de 10 minutos no celular.
- Teste de notificacao em 10 segundos e acesso as configuracoes de permissao.
- Perfil com nome editavel e e-mail da conta.
- Transicoes curtas com respeito a preferencia de movimento reduzido.

O banco local anterior e o antigo cache de demonstracao nao sao importados nem
apagados automaticamente: nao possuem uma identidade de usuario confiavel.
Cada conta inicia sem medicamentos.

## Verificar

```powershell
corepack pnpm run typecheck
corepack pnpm test
corepack pnpm exec expo export --platform web
```

Os testes verificam horarios, datas locais, isolamento do cache web/SQLite,
filtros por usuario e duplicidade. Para aceitar a integracao, teste em um projeto
Supabase configurado: cadastro com e-mail real, confirmacao, senha errada,
recuperacao, logout e login com duas contas distintas. Testes locais nao
substituem a verificacao das politicas RLS no servidor.

## GitHub

Suba fontes, migracoes, testes, `package.json` e `pnpm-lock.yaml`. Nao envie
`.env`, dependencias, caches nem dados pessoais. Consulte `GITHUB.md`.
