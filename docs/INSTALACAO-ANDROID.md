# MedCare — instalação da versão experimental

O MedCare é um protótipo acadêmico para organização de medicamentos e registro de doses, desenvolvido no contexto de um Trabalho de Conclusão de Curso.

**Esta é uma versão em desenvolvimento, sem validação clínica, e o projeto ainda não passou por avaliação de Comitê de Ética em Pesquisa.** A distribuição permite conhecer a implementação; não constitui convite para participar de uma pesquisa ou fornecer dados de saúde. Utilize informações e medicamentos fictícios. Não dependa do aplicativo para acompanhar um tratamento real.

## Requisitos

- Celular Android compatível com o APK. O arquivo não funciona no iPhone.
- Internet para criar uma conta, entrar e salvar alterações.
- Espaço disponível para instalar o aplicativo.

Não é necessário instalar Expo Go nem manter um computador ligado. Apesar de estar em desenvolvimento, esta distribuição contém o aplicativo completo, não um cliente conectado a um servidor de desenvolvimento.

## Instalação e primeiro acesso

1. Baixe o arquivo `.apk` na pasta de distribuição indicada no TCC.
2. Abra o arquivo no Android. Se solicitado, autorize a instalação por esse navegador ou gerenciador de arquivos para instalar o APK recebido da fonte indicada. Não é necessário desativar o Play Protect.
3. Conclua a instalação e abra **MedCare**.
4. Crie uma conta com um e-mail ao qual tenha acesso. Se houver solicitação de confirmação, abra o e-mail no mesmo celular e retorne ao aplicativo. Confira também a pasta de spam.
5. Entre na conta e cadastre um medicamento fictício, com quantidade, unidade e horário. O aplicativo começa sem medicamentos de demonstração.
6. Para conhecer os lembretes, autorize as notificações e consulte as permissões em **Perfil → Configurações**. O Android pode solicitar autorização adicional para alarmes exatos e alertas em tela cheia.

O cadastro e a recuperação de senha dependem do serviço de e-mail disponível. Se o e-mail não chegar ou o serviço estiver indisponível, o primeiro acesso pode não ser concluído.

## Funcionamento e limites

Os botões do alarme permitem registrar a dose como tomada ou não tomada, ou adiar o aviso. Repetições e adiamentos compartilham o limite configurado. Após o último aviso adicional, o aplicativo aguarda mais um intervalo antes de registrar ausência de confirmação como “não tomada”. Esse registro pode ser corrigido no Histórico, informando o momento em que a dose foi tomada.

O comportamento dos alarmes depende do Android, das permissões, do volume e das restrições do aparelho. Não há garantia de entrega em todas as situações. A validação desta versão em diferentes dispositivos é limitada.

Os dados da conta, medicamentos e registros são enviados ao serviço Supabase configurado no aplicativo. Há também uma cópia local para consulta. A demonstração não é anônima nem inteiramente offline; utilize um nome de demonstração e medicamentos fictícios.

O MedCare não recomenda medicamentos ou doses, não substitui orientação profissional e não deve ser utilizado como único recurso de acompanhamento de tratamentos.
