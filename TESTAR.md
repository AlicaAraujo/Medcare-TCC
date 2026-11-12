# MedCare: configuracao e roteiro de testes

Use contas de teste e informacoes ficticias inseridas por voce. Nao use dados de
pacientes nesta validacao. O aplicativo nao cria registros de demonstracao.
Os medicamentos abaixo sao apenas exemplos de formulario, nao orientacoes de uso.

## 1. Ativar o servico de contas (uma vez)

O codigo do aplicativo e o projeto hospedado no Supabase sao coisas diferentes.
O assistente local nao cria a conta externa, nao aceita termos por voce e nao
configura o envio de e-mails sem acesso ao seu provedor.

1. Acesse https://supabase.com/dashboard e entre ou crie sua conta.
2. Crie um projeto, guarde a senha do banco em local seguro e espere ficar pronto.
   Nao coloque essa senha no app, no GitHub ou nesta conversa.
3. No SQL Editor, abra uma consulta e execute o conteudo de `supabase/schema.sql`.
4. Execute depois `supabase/migrations/20261020_account_security.sql`. Nao pule
   essa etapa: ela restringe o acesso aos dados de cada pessoa.
5. Em Authentication, habilite Email, novos cadastros e Confirm email. Configure
   senha minima de 8 caracteres.
6. Em Authentication > URL Configuration, use `http://localhost:8081` como Site
   URL e adicione esse mesmo endereco nas Redirect URLs. Inclua a porta realmente
   usada pelo Expo. Adicione `medcare://auth` para testar o aplicativo instalado.
7. Localize a Project URL e a chave Publishable no painel do projeto.
8. No terminal, dentro da pasta medcare-app, execute:

```powershell
corepack pnpm setup
```

O assistente pede somente a URL e a chave `sb_publishable_...`, valida o formato
e cria `.env`. Nao use chave secreta, `service_role`, senha ou credencial SMTP.
Se `.env` ja existir, a substituicao precisa ser confirmada explicitamente.

```powershell
corepack pnpm setup:check
```

Resultado esperado: formato valido, autenticacao acessivel e tabelas/colunas
presentes. O comando nao cria contas, nao envia e-mails e nao baixa registros.
Ele NAO comprova que SMTP, links ou politicas RLS funcionam corretamente.
Sem `.env`, deve informar PENDENTE e terminar com codigo 1, sem simular sucesso.

## 2. Configurar os e-mails

Para um teste inicial, o SMTP padrao do Supabase so envia a enderecos da equipe
do projeto e tem limites baixos. Use o mesmo e-mail vinculado a sua conta da
organizacao. Nao adicione usuarios comuns como administradores para contornar
essa restricao.

Para testar duas contas independentes ou permitir cadastros de outras pessoas:

1. Configure um provedor de envio que ofereca SMTP e verifique seu remetente ou
   dominio conforme as instrucoes desse provedor.
2. Em Authentication > SMTP Settings no Supabase, informe host, porta, usuario,
   senha, endereco remetente e nome MedCare.
3. Essas credenciais ficam SOMENTE no painel do Supabase, nunca no `.env` do app.
4. Em Email Templates, no modelo Confirm signup, use o assunto
   "Confirme seu cadastro no MedCare" e o conteudo de
   `supabase/emails/confirm-signup.html`.
5. No modelo Reset password, use o assunto "Redefina sua senha do MedCare" e o
   conteudo de `supabase/emails/reset-password.html`.
6. Preserve `{{ .ConfirmationURL }}`: o Supabase gera o link de uso unico.
7. Teste a entrega seguindo as proximas secoes. Verifique caixa de entrada, spam
   e logs de Authentication. Evite reenviar repetidamente por causa dos limites.

Referencia: https://supabase.com/docs/guides/auth/auth-smtp

## 3. Abrir no notebook

Pare a execucao anterior com Ctrl+C no terminal correspondente e reinicie apos
alterar `.env`. Se houver outro servidor usando a porta, aceite uma porta livre
e inclua seu endereco nas Redirect URLs.

```powershell
corepack pnpm start --web
```

Abra o endereco Web exibido, normalmente http://localhost:8081. Mantenha o
terminal aberto. Links de e-mail com localhost devem ser abertos nesse notebook,
na mesma origem/porta. Localhost no celular aponta para o proprio celular.

## 4. Entrada e e-mails

1. Sem sessao, confirme que a primeira tela tem Criar conta e Ja tenho conta.
2. Em Criar conta, tente campos vazios, e-mail invalido, senha curta e confirmacao
   diferente. Deve haver avisos, sem liberar acesso.
3. Cadastre nome, um e-mail seu e uma senha exclusiva de pelo menos 8 caracteres.
4. Deve aparecer Confira seu e-mail. Confirme o link no notebook e entre. A conta
   deve iniciar vazia, sem medicamentos de exemplo.
5. Antes de confirmar outro cadastro de teste, tente entrar. Deve pedir a
   confirmacao. Em Nao recebi a confirmacao, solicite outro link e abra o mais novo.
6. Saia e tente entrar com senha errada. Deve aparecer E-mail ou senha incorretos.
7. Entre corretamente e recarregue a pagina. Deve continuar conectado.
8. Saia, escolha Esqueci minha senha e informe seu e-mail. Abra o link mais novo,
   preencha Nova senha e Confirme a senha, salve e veja Senha atualizada.
9. Saia e confirme: a senha antiga falha e a nova funciona.
10. Tente reutilizar um link ja consumido. O app deve orientar a solicitar outro
    link quando o Supabase retornar erro, sem abrir um formulario funcional de
    alteracao de senha sem sessao valida.

As mensagens de envio nao revelam se um e-mail ja pertence a outra pessoa.
Confira a caixa postal: uma mensagem na tela nao comprova entrega do e-mail.

## 5. Medicamentos e confirmacoes

1. Entre e abra Remedios > Adicionar medicamento.
2. Teste campos vazios e horario 29:00: nao deve salvar.
3. Para teste de interface, preencha "Medicamento de teste A", "10 mg",
   "1 comprimido", "08:00" e observacao "Apenas teste". Salve e confirme.
4. Confira nome, dosagem e horario em Remedios e Inicio. Recarregue e confirme
   que permanecem. A frequencia suportada nesta versao e um horario diario.
5. Abra o medicamento, escolha Editar, altere horario e observacao e salve.
6. Edite novamente, altere um campo e toque Cancelar. Escolha Continuar editando:
   o formulario deve preservar a alteracao. Cancele novamente e escolha Descartar:
   a alteracao nao deve ser salva.
7. Crie um segundo medicamento de teste para testar uma dose nao tomada.

## 6. Doses e historico

1. Em Inicio, abra o medicamento A e toque Tomei esta dose.
2. Volte no dialogo: o status deve continuar pendente.
3. Repita e confirme. Deve aparecer uma unica dose tomada no Historico.
4. Abra a mesma dose: nao deve permitir registrar uma segunda vez naquele dia.
5. Para o medicamento B, confirme Nao tomei esta dose. Deve aparecer Nao tomada.
6. Confira os totais em Inicio e os filtros Hoje, 7 dias e 30 dias no Historico.
7. Altere nome ou dosagem de A: a dose ja registrada deve preservar os valores
   do momento do registro, sem reescrever o passado.
8. Exclua A, primeiro cancelando o dialogo e depois confirmando. Ele deve sair
   da rotina, mas seu registro deve permanecer no Historico.

## 7. Perfil, isolamento e desconexao

1. Em Perfil, altere o nome, salve e confira a saudacao em Inicio. Recarregue.
2. Saia da conta. Deve retornar as boas-vindas. O cache dessa conta e os
   lembretes agendados no aparelho devem ser removidos.
3. Crie uma segunda conta com outro e-mail controlado por voce. Ela deve iniciar
   vazia e nao deve mostrar os medicamentos da primeira conta.
4. Volte para a primeira conta: seus registros devem continuar salvos.
5. Para testar cache no notebook, carregue seus dados conectado. No painel de
   rede das ferramentas do navegador, ative Offline e coloque a aba em segundo
   plano e de volta. A ultima consulta deve continuar visivel, com aviso de
   falta de conexao; alteracoes ficam bloqueadas. Desative Offline e Atualizar
   dados deve recuperar o acesso. Nao recarregue a pagina web totalmente offline:
   ela depende do servidor Expo para carregar o aplicativo.
6. O teste com duas contas na interface e importante, mas nao substitui uma
   verificacao das politicas RLS pela API antes de disponibilizar dados reais.

## 8. Celular e notificacoes

O navegador nao emite os lembretes. Eles sao notificacoes locais no celular;
nao dependem de servidor push, mas exigem permissao e agendamento no aparelho.

1. Para visualizar no Expo Go, use uma versao compativel com o SDK do projeto,
   notebook e celular na mesma rede, execute `corepack pnpm start` e leia o QR.
2. Para testar TODOS os fluxos, inclusive links `medcare://auth`, use um build
   Android do proprio MedCare. No Windows, instale/configure Android Studio,
   Android SDK e JDK; conecte um Android com depuracao USB e autorize o notebook.
   Com outro servidor Expo parado, execute:

```powershell
corepack pnpm exec expo run:android --device
```

3. Confirme que `medcare://auth` esta nas Redirect URLs. Abra os e-mails no
   proprio celular e confira se os links retornam ao MedCare instalado.
4. Entre na conta, abra Lembretes e toque Testar notificacao. Permita o acesso.
   Deve aparecer Teste agendado e, cerca de 10 segundos depois, uma notificacao
   identificada como Teste do MedCare. Isso nao registra uma dose.
5. Repita colocando o app em segundo plano ou bloqueando a tela. Confira o aviso.
6. Desative notificacoes do MedCare nas configuracoes do Android e volte ao app.
   Ele deve mostrar que estao bloqueadas. O teste nao pode indicar sucesso.
7. Use Abrir configuracoes para permitir novamente. Volte e repita o teste.
8. Cadastre um medicamento de teste com horario alguns minutos a frente e
   lembrete ativado. Aguarde o horario com a tela bloqueada e confira o aviso.
9. Para uma dose pendente, toque Lembrar em 10 minutos e aguarde. Depois repita
   o adiamento e registre a dose: o aviso adiado pendente deve ser cancelado.
10. Desative o lembrete ou exclua o medicamento e confirme que novos avisos nao
    sao entregues. Sair da conta tambem cancela os agendamentos locais.

Nao use Forcar parada como equivalente a colocar em segundo plano. Economia de
bateria, Nao perturbe e permissao de alarmes podem afetar entrega/horario. Teste
no aparelho real e nao dependa do prototipo como unico lembrete de tratamento.
No Windows nao e possivel compilar iOS localmente; um build iOS exige ambiente
Apple ou servico de build configurado separadamente.

Referencia: https://docs.expo.dev/versions/latest/sdk/notifications/

## 9. Testes automatizados

```powershell
corepack pnpm typecheck
corepack pnpm test
corepack pnpm exec expo export --platform web
```

Os testes de navegador em `tests/browser-*.cjs` sao testes opcionais de
desenvolvimento com Playwright. Os testes de conta/autenticacao usam um servidor
QA isolado e respostas simuladas apenas no teste, nunca contas ficticias no app.
As instrucoes de execucao estao no cabecalho dos arquivos. Eles nao substituem
recebimento real de e-mails, teste em dispositivo ou verificacao RLS no Supabase.

## 10. Registrar a validacao

Anote data, versao, aparelho/navegador, caso testado, resultado esperado, resultado
observado e captura de tela. Remova e-mails, tokens e dados pessoais das capturas.
Marque cada caso como Passou, Falhou ou Nao testado. Nao marque e-mail, isolamento
no servidor ou notificacao como aprovados com base apenas em testes simulados.
