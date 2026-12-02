export function authError(error: unknown) {
  const failure = error as { code?: string; message?: string; status?: number } | null;
  const code = failure?.code;
  const message = String(failure?.message ?? '');
  if (code === 'over_email_send_rate_limit' || /email.*rate limit/i.test(message))
    return 'O limite de envio de e-mails foi atingido. Tente novamente mais tarde; o envio não será liberado apenas reiniciando o app.';
  if (code === 'user_not_found')
    return 'Não encontramos uma conta vinculada a esse e-mail. Confira o endereço ou crie uma conta.';
  if (
    code === 'user_already_exists' ||
    code === 'email_exists' ||
    /already registered/i.test(message)
  )
    return 'Este e-mail já possui uma conta. Entre ou use “Esqueci minha senha”.';
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(message))
    return 'Não foi possível entrar com esse e-mail e senha. Confira os dados ou use “Esqueci minha senha”.';
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(message))
    return 'Confirme seu e-mail antes de entrar.';
  if (/expired|otp.*invalid|invalid.*otp/i.test(message))
    return 'Este link expirou ou não é válido. Solicite um novo e-mail.';
  if (/email address not authorized|email.*not allowed|error sending/i.test(message))
    return 'Não foi possível enviar o e-mail. O serviço de envio precisa ser verificado.';
  if (failure?.status === 429 || /rate limit|too many requests|after .*seconds/i.test(message)) {
    const seconds = message.match(/after (\d+) seconds/i)?.[1];
    return seconds
      ? `Aguarde ${seconds} segundos antes de tentar novamente.`
      : 'Há muitas solicitações no momento. Aguarde e tente novamente mais tarde.';
  }
  if (/network|fetch|offline/i.test(message))
    return 'Não foi possível conectar. Verifique sua internet e tente novamente.';
  if (code === 'same_password' || /different from.*old|different from.*current/i.test(message))
    return 'Escolha uma senha diferente da atual.';
  if (/password/i.test(message))
    return 'A senha não atende aos requisitos. Use ao menos 8 caracteres.';
  return 'Não foi possível concluir a solicitação. Tente novamente.';
}

export function isRepeatedSignup(data: {
  session: unknown;
  user: { identities?: unknown[] } | null;
}) {
  // O Auth pode responder sem erro e com identidades vazias para um cadastro já confirmado.
  return !data.session && Array.isArray(data.user?.identities) && data.user.identities.length === 0;
}
