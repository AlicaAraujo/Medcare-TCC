# MedCare

**Sua rotina, bem cuidada.**

Aplicativo para organização de medicamentos, lembretes e acompanhamento de doses, desenvolvido como Trabalho de Conclusão de Curso por **Alícia Oliveira Araújo**.

## Sobre o projeto

O MedCare reúne em um único lugar os medicamentos cadastrados, os horários de uso e o histórico de doses. A proposta é apoiar a organização dessa rotina por meio de uma interface simples, com informações claras e ações de registro acessíveis.

O projeto contempla o desenvolvimento da interface, a autenticação de usuários, a persistência de dados e a integração com recursos nativos de lembretes. A versão Android é distribuída em formato APK para demonstração acadêmica.

## Funcionalidades

- **Rotina diária:** visualização dos medicamentos do dia e das doses tomadas, pendentes e não tomadas.
- **Medicamentos:** cadastro, busca, edição e remoção da rotina, com quantidade, unidade, dosagem opcional, horário e observações.
- **Lembretes:** alarmes no Android com ações para registrar ou adiar a dose, além de preferências de som, vibração, intervalo e limite de avisos adicionais.
- **Histórico:** consulta por período e correção de registros para doses tomadas fora do horário, preservando as informações originais do medicamento.
- **Conta e perfil:** cadastro, autenticação, confirmação de e-mail, recuperação de senha e edição do nome.
- **Consulta local:** acesso à última cópia dos medicamentos e registros carregados no aparelho quando a conexão está indisponível.

## Tecnologias

| Camada                           | Tecnologias                                           |
| -------------------------------- | ----------------------------------------------------- |
| Aplicação                        | React Native, Expo e TypeScript                       |
| Interface web                    | React Native Web                                      |
| Autenticação e serviços de dados | Supabase                                              |
| Banco de dados remoto            | PostgreSQL, com políticas de acesso por usuário (RLS) |
| Armazenamento local              | SQLite e AsyncStorage                                 |
| Alarmes Android                  | Notifee e AlarmManager                                |
| Notificações iOS                 | Expo Notifications                                    |
| Ícones                           | Lucide React Native                                   |
| Verificações                     | TypeScript, testes de lógica e Playwright             |

## Organização da aplicação

Os dados de cada conta são mantidos no Supabase. No celular, o SQLite armazena uma cópia da última consulta para leitura local; a sessão e o estado dos lembretes utilizam AsyncStorage. Os alarmes são agendados no próprio dispositivo.

O histórico conserva os dados do medicamento no momento do registro, mesmo após alterações no cadastro. As correções de doses tomadas fora do horário registram tanto o horário informado pelo usuário quanto o momento da alteração.

```text
Medcare-TCC/
├── App.tsx       Interface principal e navegação
├── index.js      Inicialização do aplicativo e da tela de alarme
├── src/          Componentes e lógica da aplicação
├── plugins/      Integrações nativas do Android
├── supabase/     Esquema, migrações e políticas do banco
├── scripts/      Configuração e ferramentas de desenvolvimento
├── tests/        Testes automatizados
└── docs/         Documentação complementar
```

## Documentação

- [Orientações de instalação e limitações do APK](docs/INSTALACAO-ANDROID.md)
- [Ambiente de desenvolvimento, compilação e verificações](docs/DESENVOLVIMENTO.md)
- [Esquema do banco de dados](supabase/schema.sql)

## Escopo e estágio de desenvolvimento

O MedCare é um **protótipo acadêmico em desenvolvimento**, sem validação clínica. O projeto ainda não passou por avaliação de Comitê de Ética em Pesquisa. Sua disponibilização tem finalidade demonstrativa, com uso de informações e medicamentos fictícios.

A implementação atual considera um horário diário por medicamento. Cadastros e registros dependem de conexão com o serviço de dados, enquanto o armazenamento local permite consultar informações previamente carregadas. A entrega dos alarmes depende das permissões e das condições do sistema operacional.

A classificação automática de uma dose como “não tomada”, após o encerramento dos avisos adicionais, representa ausência de confirmação no aplicativo. Ela não comprova que o medicamento deixou de ser tomado.

O aplicativo não prescreve tratamentos, não recomenda dosagens e não substitui orientação profissional.

## Autora

**Alícia Oliveira Araújo**

[GitHub](https://github.com/AlicaAraujo)
